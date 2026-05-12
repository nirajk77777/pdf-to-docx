---
phase: 05-orchestration
plan: 03
subsystem: convert
tags:
  - orchestration
  - convert
  - integration
  - public-api
requirements:
  - ORCH-01
  - ORCH-02
  - ORCH-03
  - ORCH-04
  - ORCH-06
  - API-01
  - API-02
  - API-03
dependency_graph:
  requires:
    - src/convert/options.ts (parseConvertOptions, ConvertOptions, ParsedOptions) — Plan 05-01
    - src/convert/page-range.ts (parsePageRange, InvalidPageRangeError) — Plan 05-01
    - src/convert/run-context.ts (RunContext, Logger) — Plan 05-01
    - src/llm/provider-anthropic.ts (convertPage now BaseChatModel + AbortSignal) — Plan 05-02
    - src/deterministic/doc-stats.ts (computeDocStatsFromFontSizes) — Plan 05-02
    - src/extract (openPdf, PdfHandle)
    - src/triage (triagePage, TriageOptions, TriageDecision)
    - src/deterministic (buildPage)
    - src/validate (validatePage)
    - src/generate (generateDocx)
    - p-limit@^7
  provides:
    - convert(input, output, options) — public entry
    - RunReport (pagesTotal, pagesDeterministic, pagesLlm, pagesFlagged[], pagesRetried[], totalDurationMs)
    - processLlmPage — per-page LLM unit with retry (internal)
    - Re-exports: ConvertOptions, RunReport, TriageDecision via src/index.ts
  affects:
    - Phase 6 (CLI) will call convert() from src/cli.ts
    - Phase 6+ (provider expansion) will pass user-supplied BaseChatModel via opts.llm.chatModel
tech-stack:
  added: []
  patterns:
    - Per-call pLimit(...) construction inside convert() — zero module-level mutable state (ORCH-04)
    - Closure passed to limit(...) wraps full per-page attempt (render + LLM + validate + retry) — concurrency caps attempts, not API calls (ORCH-02)
    - Two-pass streaming: Pass 1 projects RawPage.items to fontSize[] for doc-stats; Pass 2 re-fetches RawPage for triage + processing — bounded memory, ~2× pdfjs work
    - Sparse-array-fill (`pageContents[i] = pc`) preserves user-specified --pages order (e.g. "5,1-3" → DOCX pages [5,1,2,3])
    - AbortSignal wiring: addEventListener('abort', limit.clearQueue) drops queued tasks; processLlmPage's throwIfAborted handles in-flight cancellation
    - Lazy LLM model resolution: createAnthropicChatModel() only invoked when needsLlm is true (avoids missing-API-key error in pure noLLM runs)
    - Top-level alwaysLLM/noLLM forwarded into triage sub-bag (ergonomics — caller doesn't need `{ triage: { noLLM: true } }`)
key-files:
  created:
    - src/convert.ts
    - src/convert/pipeline.ts
    - src/convert/pipeline.test.ts
    - src/convert/convert.test.ts
    - src/convert/convert.mocked-llm.test.ts
    - src/convert/convert.live.test.ts
  modified:
    - src/index.ts (barrel: convert, ConvertOptions, RunReport, TriageDecision)
  deleted:
    - src/pipeline/run-deterministic.ts (absorbed by convert({ noLLM: true }))
    - src/pipeline/run-deterministic.test.ts (replaced by src/convert/convert.test.ts)
decisions:
  - "Top-level alwaysLLM/noLLM forwarded into triage sub-bag in convert(). The Zod schema accepts both as top-level booleans (Plan 01) and ParsedOptions exposes them at the top, but triage only honors triageOpts.alwaysLLM / triageOpts.noLLM. convert() does the forwarding so the must_have `convert(pdf, docx, { noLLM: true })` works without requiring the caller to nest under `triage:`."
  - "Mocked-LLM concurrency test uses concurrency:1 instead of concurrency:2 because the showcase fixture is 2 pages — with 2 pages, asserting maxInflight ≤ 2 is trivially true. concurrency:1 forces strict serialization, which is the meaningful cap-at-limiter assertion the fixture can support."
  - "Removed `lint:fix` cosmetic reformat of src/llm/provider-anthropic.ts that biome auto-applied. Scope boundary (Rule 5): pre-existing file outside this plan's surface; reverted to avoid touching out-of-scope code in the orchestration plan."
metrics:
  duration_min: 6
  completed: 2026-05-13
  commits: 2
  tests_added: 13
  files_created: 6
  files_modified: 1
  files_deleted: 2
---

# Phase 5 Plan 03: convert() orchestrator (Wave 2 — wires everything together) Summary

Shipped the public `convert(input, output, options)` orchestrator that composes every prior phase into one async function: extract → triage → deterministic | LLM → validate → generate. Bounded LLM concurrency wraps the full per-page attempt (so the cap applies to in-flight retries too), one-shot DPI-bump retry on validation failure, `--pages` subset support, `RunContext`-threaded state, and `AbortSignal` honored end-to-end. The Phase 3 internal harness `src/pipeline/run-deterministic.{ts,test.ts}` is deleted — `convert({ noLLM: true })` is the canonical replacement. Phase 5 ships.

## Commits

| Task | Description                                                                       | Hash    |
| ---- | --------------------------------------------------------------------------------- | ------- |
| 1    | processLlmPage helper with one DPI-bump retry + 6 vitest cases                    | 33c62e7 |
| 2    | convert() orchestrator + barrel + 3 integration test files + Phase 3 harness gone | 53a1f78 |

## What changed

- **`src/convert/pipeline.ts` (new)** — `processLlmPage(ctx, handle, n, model)`: per-page unit composed of render → convertPage → validate → retry-render → retry-convert → retry-validate. Retry trigger is `validatePage(...).ok === false` on attempt 1 (LLM errors propagate, no retry on those). Retry always REPLACES attempt 1's PageContent. If retry's validation also fails, returns `{ flagged: true, retried: true }` with the second attempt's PageContent (no fallback to deterministic, no second retry). Honors `opts.noValidate` (skip validation + retry entirely). `signal.throwIfAborted()` at entry, before each `convertPage`, and before the retry render.
- **`src/convert/pipeline.test.ts` (new)** — 6 vitest cases covering: success-first-try, retry-then-success, retry-then-still-fails (flag), noValidate-skip, abort-before-call, convertPage-error-propagates. Uses `vi.mock` on `../llm/provider-anthropic.js` (`convertPage`) and `../validate/index.js` (`validatePage`); minimal `PdfHandle` stand-in with `renderPage` + `getRawText` as `vi.fn()`.
- **`src/convert.ts` (new, ~180 lines)** — full orchestrator. Resolves options via `parseConvertOptions`, builds per-call `RunContext`. Forwards top-level `alwaysLLM/noLLM` into the `triage` sub-bag. Resolves `pageIndices` from `--pages` (or 1..numPages). Two-pass approach: Pass 1 streams font-size projections per page into `computeDocStatsFromFontSizes`; Pass 2 re-fetches RawPage, runs triage, and dispatches per-page (deterministic pages bypass `pLimit`; LLM pages go through `limit(() => processLlmPage(...))`). LLM chat model resolved lazily only when at least one page routes to LLM (so pure-noLLM runs never touch `ANTHROPIC_API_KEY`). `pageContents` populated by index to preserve user-specified `--pages` order. `AbortSignal` wired with `limit.clearQueue()` listener that's cleaned up in a `finally`. DOCX written via `writeFile(output, await generateDocx(ast))`. Returns `RunReport`.
- **`src/index.ts` (modified)** — appended barrel exports: `convert`, type `ConvertOptions`, type `RunReport`, type `TriageDecision`. Per Phase 4 lock + CONTEXT.md line 85, `triage`/`llm`/`validate` modules are NOT re-exported via `export *` — only the named `TriageDecision` type is exposed.
- **`src/convert/convert.test.ts` (new)** — noLLM end-to-end integration (replaces the SC#1-coverage portion of the deleted `run-deterministic.test.ts`): converts `tests/fixtures/pdf/deterministic-showcase.pdf` with `{ noLLM: true }`, asserts `pagesLlm===0` and DOCX is non-empty; `--pages "1-2"` subset; out-of-range page spec throws via `parsePageRange`.
- **`src/convert/convert.mocked-llm.test.ts` (new)** — 4 integration tests using `vi.mock("@langchain/anthropic")` + `vi.mock("../validate/index.js")` (preserving the other validate exports): alwaysLLM totals match `pagesTotal`; retry-once on validation failure; retry-also-fails flags page with exactly 2 invokes (no third); concurrency:1 strict-serialization assertion (`maxInflight ≤ 1`).
- **`src/convert/convert.live.test.ts` (new)** — opt-in live Anthropic integration. `describe.skipIf(!RUN_LIVE)` skips cleanly when `ANTHROPIC_API_KEY` is absent. Pattern lifted from `src/llm/provider-anthropic.live.test.ts`.
- **`src/pipeline/run-deterministic.ts` + `.test.ts` (deleted)** — absorbed by `convert({ noLLM: true })`. The Phase 3 single-pipeline-source invariant is restored at the public API boundary.

## Verification

| Check                                              | Result                                  |
| -------------------------------------------------- | --------------------------------------- |
| `pnpm exec vitest run src/convert/pipeline.test.ts`| 6/6 pass                                |
| `pnpm exec vitest run src/convert/`                | 40 pass + 1 skipped (live)              |
| `pnpm test` (full)                                 | **253 passed, 2 skipped, 0 failed**     |
| `pnpm typecheck`                                   | clean                                   |
| `pnpm build` (tsdown ESM + CJS + .d.ts + .d.cts)   | clean                                   |
| `pnpm publint`                                     | All good                                |
| `pnpm attw --pack`                                 | node10 / node16 CJS / node16 ESM / bundler all green |
| `grep -c '^const limit = pLimit' src/convert.ts`   | 0 (per-call only — ORCH-04 invariant)   |
| `grep -c 'pLimit(opts.llm.concurrency)' src/convert.ts` | 1                                  |
| `grep -c 'export async function convert' src/convert.ts` | 1                                |
| `grep -c 'export interface RunReport' src/convert.ts` | 1                                   |
| `grep -c 'processLlmPage' src/convert.ts`          | 1                                       |
| `grep -c 'limit.clearQueue' src/convert.ts`        | 1                                       |
| `grep -c 'export { convert }' src/index.ts`        | 1                                       |
| `grep -c 'export type { ConvertOptions, RunReport }' src/index.ts` | 1                       |
| `grep -c 'export type { TriageDecision }' src/index.ts` | 1                                  |
| `grep -c 'export \\* from "./triage' src/index.ts` | 0 (triage stays internal)               |
| `grep -c 'export \\* from "./llm' src/index.ts`    | 0 (llm stays internal)                  |
| `grep -c 'export \\* from "./validate' src/index.ts`| 0 (validate stays internal)            |
| `test ! -f src/pipeline/run-deterministic.ts`      | true (deleted)                          |
| `test ! -d src/pipeline`                           | true (directory removed)                |

## Success Criteria

- **ORCH-01:** `convert(input, output, options)` is the single internal pipeline entry; reads a PDF, writes a DOCX. Verified by `convert.test.ts` end-to-end (`pagesDeterministic === pagesTotal`, DOCX non-empty).
- **ORCH-02:** Bounded LLM concurrency wraps the full per-page attempt — `limit(() => processLlmPage(...))` includes render+convert+validate+retry-render+retry-convert+retry-validate inside the closure. Verified by `convert.mocked-llm.test.ts` "bounded concurrency" assertion (`maxInflight ≤ 1` with `concurrency: 1`).
- **ORCH-03:** Exactly one DPI-bump retry on `validatePage(...).ok === false`. No second retry. Retry replaces unconditionally. Verified by "retries exactly once" (`pagesRetried === [1]`, 2 invokes) and "flags when retry also fails" (`pagesFlagged === [1]`, exactly 2 invokes — a third would surface as test failure).
- **ORCH-04:** `RunContext` threaded; zero module-level mutable state; per-call `pLimit`. Verified by grep on `^const limit = pLimit` (0 at module scope) and `pLimit(opts.llm.concurrency)` (1 inside the function body).
- **ORCH-06:** `--pages` subset honored end-to-end; bad ranges throw `InvalidPageRangeError`. Verified by `convert.test.ts` "respects --pages subset (1-2)" (`pagesTotal === 2`) + "rejects out-of-range page spec" (throws matching `/99999/`).
- **API-01:** `import { convert } from "pdf-to-docx"` resolves. Verified by `pnpm publint` + `pnpm attw --pack` (all conditions green).
- **API-02:** `ConvertOptions`, `RunReport`, `TriageDecision` exported as types from `src/index.ts`. Verified by grep + attw (no "BadExports").
- **API-03:** `ConvertOptions` Zod-validated; defaults < user input deep-merge. Plan 01 covered the schema; this plan's `convert.ts` routes every entry through `parseConvertOptions(options)` as its single trust boundary. Verified by all `src/convert/` integration tests passing (each constructs options through the real `parseConvertOptions` path).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 — Bug] Plan's test code used `kind:` for block discriminator; AST uses `type:`**
- **Found during:** Task 2 mock test design
- **Issue:** Plan's example mock returned `args: { blocks: [{ kind: "paragraph", runs: [...] }] }`. The actual `LlmBlock` Zod discriminated union uses `type` (verified in `src/llm/schema.ts`).
- **Fix:** Used `{ type: "paragraph", runs: [...] }` in `queueLlmResponse()` helper in `convert.mocked-llm.test.ts`. Same correction applied to `makePc()` in `pipeline.test.ts`.
- **Files affected:** `src/convert/convert.mocked-llm.test.ts`, `src/convert/pipeline.test.ts`
- **Commit:** rolled into 53a1f78 / 33c62e7.

**2. [Rule 2 — Correctness] Forward top-level `alwaysLLM`/`noLLM` into triage sub-bag**
- **Found during:** Task 2 implementation review against must_have ("convert(pdf, docx, { noLLM: true }) runs end-to-end without any LangChain calls")
- **Issue:** `ParsedOptions` exposes `alwaysLLM` / `noLLM` at the top level (Plan 01 design), but only `TriageOptions.alwaysLLM` / `.noLLM` are honored by `triagePage`. Without forwarding, the must_have would require callers to write `{ triage: { noLLM: true } }`.
- **Fix:** convert() builds a `triageOpts` that spreads `opts.triage` then overlays the top-level flags. Top-level wins on conflict. Documented as a decision above.
- **Files affected:** `src/convert.ts`
- **Commit:** 53a1f78

**3. [Rule 1 — Bug] Plan's test reference `flags`; ValidationResult exposes `reasons`**
- **Found during:** Task 1 implementation
- **Issue:** Plan's example logger call referenced `v.flags`. `ValidationResult` defines `reasons: string[]` (verified `src/validate/validate-page.ts:56`). Mocked-test specs in the plan also used `flags`.
- **Fix:** Used `reasons: v.reasons` in pipeline.ts logger; used `reasons: [...]` in test mock return shapes.
- **Files affected:** `src/convert/pipeline.ts`, `src/convert/pipeline.test.ts`, `src/convert/convert.mocked-llm.test.ts`
- **Commit:** rolled into 33c62e7 / 53a1f78.

### Plan adjustments (not deviations)

- **Concurrency test cap:** Plan suggested `{ concurrency: 2 }` with 6 pages. The fixture has 2 pages, so `maxInflight ≤ 2` is trivially true. Used `{ concurrency: 1 }` for a meaningful serialization assertion (`maxInflight ≤ 1`). Documented under decisions.
- **Out-of-scope formatter:** Biome's `lint:fix` auto-reformatted `src/llm/provider-anthropic.ts` (a multi-line throw). Reverted — Scope Boundary (rule): only fix issues caused by this task's changes. Pre-existing lint issues (`useLiteralKeys` in test files, the multi-line throw) remain — not in this plan's surface.

## Threat Surface

No new trust boundaries introduced beyond the plan's `<threat_model>`. Mitigations applied at this plan's surface:
- **T-05-06** (API key disclosure): All `ctx.logger?.info(...)` calls in `src/convert.ts` and `src/convert/pipeline.ts` log only opaque field names (`page`, `strategy`, `reasons`, `signals`, `dpi`, `confidence`, `ok`, `retry`). No log site receives `opts`, `opts.llm`, or `opts.llm.anthropic`. Grep verifies: no `logger?.info({ options` / `logger?.info(opts` patterns in either file.
- **T-05-07** (malformed PDF DoS): `openPdf` is wrapped in top-level `try/finally` with `handle.close()`. Typed errors from Phase 2 (`PdfOpenError`, `PdfEncryptedError`) propagate.
- **T-05-08** (out-of-range `--pages` DoS): `parsePageRange` is called before any pdfjs work for the iteration; throws `InvalidPageRangeError` first. Verified by `convert.test.ts` "rejects out-of-range page spec".
- **T-05-09** (cross-call state leak): `pLimit` constructed per-call inside `convert()`; `RunContext` is a per-call literal. `grep -c '^const limit = pLimit' src/convert.ts` == 0 confirms no module-level limiter.
- **T-05-10** (orphaned in-flight invocations on abort): accepted as v1 behavior per CONTEXT.md / RESEARCH §Pitfall 3. AbortSignal is forwarded into `convertPage`'s `RunnableConfig`; `limit.clearQueue()` drops not-yet-started tasks.

## Known Stubs

None. `convert()` is the canonical replacement for `runDeterministic`; the Phase 3 placeholder PageContent for LLM-routed pages (`blocks: []`, `notes: ["llm-routed (deferred to Phase 4)"]`) is gone — LLM-routed pages now go through `processLlmPage` → `convertPage` (real or mocked).

## Threat Flags

None. No new network endpoints, no new file-access patterns at trust boundaries; the public `convert()` surface and its options were already enumerated in the plan threat register.

## Phase 5 closure

Phase 5 is now feature-complete. Plan summaries:
- `05-01-SUMMARY.md` — page-range parser, ConvertOptionsSchema + parseConvertOptions, RunContext + Logger, `p-limit` dep.
- `05-02-SUMMARY.md` — `convertPage` widened to `BaseChatModel` + threaded `AbortSignal`; `computeDocStatsFromFontSizes` extracted as a streaming-friendly sibling.
- `05-03-SUMMARY.md` — this file: `convert()` orchestrator + `processLlmPage` helper + barrel exports + integration tests + Phase 3 harness deletion.

In-scope requirements satisfied: **ORCH-01, ORCH-02, ORCH-03, ORCH-04, ORCH-06, API-01, API-02, API-03** (8/8). Out-of-scope per CONTEXT.md: ORCH-05 (cost-aware routing — deferred to Phase 7), VAL-04 (richer validation diagnostics — deferred to Phase 7).

## Self-Check: PASSED

Files:
- `src/convert.ts` — present.
- `src/convert/pipeline.ts` — present.
- `src/convert/pipeline.test.ts` — present.
- `src/convert/convert.test.ts` — present.
- `src/convert/convert.mocked-llm.test.ts` — present.
- `src/convert/convert.live.test.ts` — present.
- `src/index.ts` — modified (convert, ConvertOptions, RunReport, TriageDecision exported).
- `src/pipeline/run-deterministic.ts` — deleted.
- `src/pipeline/run-deterministic.test.ts` — deleted.
- `src/pipeline/` — directory removed.

Commits on `worktree-agent-a95a7c1e8bbf5bd8c`:
- 33c62e7 — FOUND (Task 1: processLlmPage + tests).
- 53a1f78 — FOUND (Task 2: convert() + integration tests + harness deletion).

Acceptance gates:
- `pnpm test` → 253 passed, 2 skipped (live tests), 0 failed.
- `pnpm typecheck` → exit 0.
- `pnpm build` → ESM + CJS + .d.ts emitted; no warnings on the new surface.
- `pnpm publint` → All good.
- `pnpm attw --pack` → green across node10, node16 CJS, node16 ESM, bundler.
