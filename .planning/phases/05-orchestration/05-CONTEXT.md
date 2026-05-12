# Phase 5 Context — Orchestration

**Phase:** 05 — Orchestration
**Date:** 2026-05-12
**Status:** Context captured; ready for research + planning

---

## Domain

Phase 5 wires the existing modules (extract, triage, deterministic, llm/Anthropic, validate, generate) into the single internal pipeline behind the public `convert(input, output, options) → Promise<RunReport>` entry exported from `src/index.ts`. New responsibilities introduced here:

- `RunContext` threaded through the pipeline (options, logger, abort signal) — no module globals; safe for concurrent `convert()` calls in the same process.
- Bounded LLM concurrency via `p-limit` wrapping the **entire** per-page LLM attempt (call + LangChain's internal 429 retries + the one re-render retry).
- One re-render-at-higher-DPI retry on validation failure.
- `--pages` subset support.
- `ConvertOptions` Zod-validated with deep-merge precedence (programmatic over defaults; config-file + CLI layers deferred to Phase 6).
- Stable public type re-exports from `src/index.ts`.

The existing `src/pipeline/run-deterministic.ts` harness is **absorbed (not wrapped)** by `convert()`; Phase 3 CONTEXT explicitly anticipated this. The LLM placeholder branch in that harness gets replaced by a real call to `src/llm/convertPage` plus the validation + retry loop.

---

## v1 Scope — Functionality First

Per user direction ("we don't need all this reporting in v1, just focus on functionality first"), this phase deliberately keeps the public surface minimal and **defers two ROADMAP-listed features to Phase 7** where their natural consumer (corpus quality measurement) lives:

| Requirement | v1 status | Rationale |
|---|---|---|
| ORCH-02 (bounded concurrency) | **In Phase 5** | Core: without it, any 30+-LLM-page PDF rate-limits or oversubscribes |
| ORCH-03 (one DPI-bump retry on validation fail) | **In Phase 5** | Hard-coded behavior, no user surface needed, improves faithfulness |
| ORCH-06 (`--pages` subset) | **In Phase 5** | Real user-facing functionality; dev workflow accelerator |
| ORCH-04 (`RunContext` threaded; no globals; concurrent-`convert()`-safe) | **In Phase 5** | Required for ORCH-02 to work; non-negotiable |
| ORCH-01 (`convert()` is the single entry) | **In Phase 5** | The whole point of this phase |
| API-01 (`convert` exported from `src/index.ts`) | **In Phase 5** | The whole point of this phase |
| API-02 (stable public type exports) | **In Phase 5** | One-line edits to `src/index.ts` |
| API-03 (Zod-validated `ConvertOptions` + deep merge) | **Partial in Phase 5** | Zod validation + defaults<programmatic merge done; **config-file + CLI layers deferred to Phase 6** |
| **ORCH-05 (`costBudgetUSD` guard)** | **Deferred to Phase 7** | Calibration/measurement feature; no v1 consumer until corpus run |
| **VAL-04 (5% double-pipeline diff sample)** | **Deferred to Phase 7** | Pure triage-calibration feature; no v1 consumer until corpus run |

**Cross-doc updates this triggers** (NOT done in this phase — record for follow-up before plan-phase):
- `.planning/ROADMAP.md` Phase 5: drop "optional cost guard" from the one-liner; trim SC#3 to remove the `costBudgetUSD` clause; trim SC#4 to remove the 5% double-pipeline diff clause; remove `ORCH-05` and `VAL-04` from Phase 5's Requirements list.
- `.planning/ROADMAP.md` Phase 7: add `ORCH-05` and `VAL-04` to Phase 7's Requirements list; add SC line(s) covering both.
- `.planning/REQUIREMENTS.md`: update the per-requirement phase-mapping table — `ORCH-05` → Phase 7, `VAL-04` → Phase 7.
- Recommended enactment: `/gsd-phase` to edit Phase 5/7 in ROADMAP, then a small `/gsd-quick` pass on REQUIREMENTS.md.

---

## Locked Decisions

### `convert()` signature + `RunReport` shape (minimal v1)

```ts
export async function convert(
  input: string,                 // PDF path
  output: string,                // DOCX path
  options?: ConvertOptions,
): Promise<RunReport>;

export type RunReport = {
  pagesTotal: number;
  pagesDeterministic: number;
  pagesLlm: number;
  pagesFlagged: number[];        // page numbers where validation flagged
  pagesRetried: number[];        // page numbers where the DPI-bump retry fired
  totalDurationMs: number;
};
```

- No per-page rich records, no cost field, no diff-sample field, no LLM token counts. These are Phase 7 (corpus quality numbers) or Phase 6 (CLI human report) territory.
- `flag-don't-fail` discipline: validation flags add to `pagesFlagged`; conversion always writes the DOCX. Only unrecoverable errors (file I/O, encrypted PDF, exhausted LLM retries, etc.) throw.
- All deeper observability stays in the existing structural `Logger` interface (Phase 3) — `convert()` accepts `options.logger?: Logger` and logs per-page lines through it. **No `pino` dependency added in this phase.**

### `ConvertOptions` shape

- Zod-validated with **deep merge** of defaults < programmatic options. (Config-file + CLI merge layers are Phase 6.)
- Bag composes the existing local option types and adds the orchestration knobs:
  ```ts
  type ConvertOptions = {
    triage?: TriageOptions;                 // Phase 3
    deterministic?: DeterministicOptions;   // Phase 3
    validate?: ValidateOptions;             // Phase 4
    llm?: {
      chatModel?: BaseChatModel;            // LangChain contract (Phase 4)
      anthropic?: AnthropicOpts;            // factory opts (apiKey, model, maxRetries, timeoutMs)
      dpi?: number;                         // default 200
      retryDpi?: number;                    // default 300 (the one DPI-bump)
      concurrency?: number;                 // default 4 (p-limit)
    };
    pages?: string;                         // "1-10,15,20-22"; undefined = all pages
    logger?: Logger;                        // structural Logger from src/pipeline/
    signal?: AbortSignal;                   // bubbles up from cancelled callers
    alwaysLLM?: boolean;                    // pass-through to triage
    noLLM?: boolean;                        // pass-through to triage
    noValidate?: boolean;                   // skip validatePage entirely
  };
  ```
- Defaults live in one place (`src/options/defaults.ts` or inline `src/convert.ts`) and are exposed for testing.
- Field-nested composition — no flat surface; matches Phase 3's stated direction.
- **`BaseChatModel` is the LLM parameter type** (ROADMAP SC#5 verbatim). If `options.llm.chatModel` is set, use it directly. Else build an Anthropic chat model via `createAnthropicChatModel(options.llm.anthropic)`. No project `LlmProvider` interface (Phase 4 lock).

### Pipeline shape — stream per-page

- For each page n in scope: `handle.getRawPage(n)` → `triagePage(rawPage)` → route → `validatePage` (unless `noValidate`) → push `PageContent` → `rawPage` and any rasterized PNG buffer go out of scope.
- After the page loop completes: `handle.extractDocumentMetadata()` → `generateDocx(ast)` → `writeFile(outPath, buf)` in the top-level `try/finally` (matches the lifecycle discipline already established in `runDeterministic`).
- **Doc-stats sub-problem:** `computeDocStats` needs font-size data from every page to map heading sizes consistently (Phase 3 SC#2 invariant). Researcher must propose ONE of:
  - **(a) Two-pass:** pass 1 calls `getRawPage(n)` per page, extracts only the lightweight font-size / page-width stats needed by `computeDocStats`, releases the page; pass 2 streams the real per-page processing. Two pdfjs page-open cycles per page, but bounded memory.
  - **(b) Stats-projection accumulator:** add a `RawPage.statsProjection()` method (or a free helper) that returns only the data `computeDocStats` consumes; orchestrator accumulates these projections during the single pass. Heading-level mapping happens **after** the loop but **before** any page is converted to a `PageContent` — requires buffering the raw signals + drawing-op data across pages, defeating the streaming goal.
  - **(c) Two-pass via cached projections:** pass 1 collects projections only (cheap), runs `computeDocStats(projections)`, then pass 2 streams real processing using the precomputed stats. **Likely the right answer** — preserves streaming, preserves doc-wide consistency, costs one extra page-open per page.
  - Researcher picks one and lands it in the plan. (a) and (c) are functionally similar; (c) is the cleanest separation.
- This streaming model is what makes Phase 7's 200-page RSS-within-20% stress test (QUAL-03) achievable.

### Bounded LLM concurrency (ORCH-02)

- One `pLimit(options.llm?.concurrency ?? 4)` instance created per `convert()` call (NOT module-level — would break ORCH-04 concurrent-`convert()`-safety).
- The wrapped unit is the **entire per-page LLM attempt**: render PNG → `convertPage` → `validatePage` → if-flagged-retry (re-render at retryDpi → `convertPage` → `validatePage`). Rate-limit retries are already inside `ChatAnthropic.maxRetries` from Phase 4.
- Deterministic pages do NOT go through the limiter — they're CPU-bound and have no rate-limit pressure.
- Page completion order is non-deterministic, but `PageContent[]` is reassembled in page-number order before `generateDocx`. Use a `Promise.all` over the page indices with results held in a sparse array; or `for await ... of` with a small reorder buffer. Researcher picks.

### Retry-on-validation-failure (ORCH-03)

- **Trigger:** only when `validatePage(...).ok === false` (and the page wasn't skipped). LLM errors (auth, schema parse failure, network after LangChain's internal retries) propagate up as exceptions — they are not "this page is hard."
- **Behavior:** re-render the page at `retryDpi` (default 300) and re-run the LLM attempt. **Retry always replaces** the first attempt's `PageContent` — no compare-and-swap logic. If the retry still flags, mark the page in `RunReport.pagesFlagged` and continue. No fallback to deterministic AST. No second retry.
- **Why retry-always-replaces:** simplest implementation, no validation-comparison branch, no "worse result kept" failure mode that surfaces in user-facing report (we don't have one in v1 beyond the flag count). Matches the user's "functionality first" preference.

### `--pages` subset (ORCH-06)

- Accept string syntax: `"1-10,15,20-22"`. Comma-separated tokens; each token is either `N` or `N-M`. 1-indexed, inclusive.
- Validated by Zod — reject overlapping ranges? Out-of-range? Researcher picks: lenient (clamp, dedupe) or strict (throw). Default suggestion: **strict** (throw `InvalidPageRangeError`) because silent clamping hides typos.
- When `pages` is set, the produced DOCX contains ONLY those pages, in the order specified. (Open question for researcher: does `generateDocx` preserve order regardless of `PageContent.pageNumber`? Phase 2 SC#4 says generator never branches on source — but does it depend on input ordering? Confirm.)
- Doc-stats (heading-size mapping) is computed from the **subset only**, not the whole document — accepting that selecting `--pages 5` may give different heading levels than the full doc. This is a known trade-off; documented behavior, not a bug.

### Public exports from `src/index.ts` (API-01, API-02)

Add to the existing barrel (Phase 4 left `src/llm/` and `src/validate/` internal):

```ts
export { convert } from "./convert.js";
export type { ConvertOptions, RunReport } from "./convert.js";
// AST and extract/generate already exported from Phase 2:
// Block, TextRun, PageContent, DocumentAST
// TriageDecision from triage (newly exported):
export type { TriageDecision } from "./triage/index.js";
```

- `LlmProvider` is NOT exported (Phase 4 lock — no project interface; LangChain `BaseChatModel` is the contract).
- `src/llm/` and `src/validate/` remain internal. Users who want to call them directly can keep doing so via deep imports, but that path is unsupported (not in the published `exports` map).

### Test strategy

- **Unit tests** for: page-range parser (lenient + strict edge cases), p-limit wiring (concurrency cap honored under load), retry-on-validation-failure (mock validatePage returning ok:false → assert second LLM call fires with retryDpi), `ConvertOptions` Zod validation + deep merge precedence.
- **Integration test** — real PDF → real DOCX through `convert()` with `noLLM: true` (deterministic-only path): proves SC#1 end-to-end without an API key. Reuses Phase 3's single-column fixture.
- **Integration test with mocked `ChatAnthropic`** (via `vi.mock('@langchain/anthropic')` per Phase 4 pattern): mixed-page PDF where triage routes some pages to LLM; mock returns canned tool calls; assert RunReport totals, flagged page list, and that retry fires exactly once on a forced validation failure.
- **Opt-in live test** (skipped without `ANTHROPIC_API_KEY`): one 2–3 page PDF end-to-end through `convert()` with real Anthropic. Asserts the run completes and the DOCX opens. Existence proof, not a quality measure.
- **No multi-`convert()` concurrency stress test** in this phase — that's QUAL-03 in Phase 7. Phase 5 only proves *correctness* of concurrent-safety by structural arguments (no globals, per-call p-limit, RunContext threading).

### Plan decomposition — researcher to confirm

Tentative shape (researcher confirms or restructures based on Wave dependencies):

- **Wave 1 (parallel where possible):**
  - `05-01-convert-PLAN.md` — `src/convert.ts`: `convert()`, `RunContext`, options Zod schema + defaults + deep merge, page-range parser, p-limit wiring, retry-on-validation-failure, doc-stats two-pass, `src/index.ts` updates, type re-exports. Single plan because all these surfaces live in `src/convert.ts` + small helpers and would create file-collision risk if split.
- **Wave 2:** none, unless the researcher identifies extractable sub-modules (e.g., `src/convert/page-range.ts` + `src/convert/run-context.ts` as a Wave-1 sibling).

Researcher may legitimately split into 2 plans (`05-01-options-and-context` + `05-02-pipeline`) if the dependency analysis shows clean separability.

---

## Code Context (from prior phases)

- `src/extract/` — `openPdf(path) → PdfHandle` with `numPages`, `getRawPage(n)`, `extractDocumentMetadata()`, `close()` lifecycle. `RawPage` has `pageNumber`, `pageWidth`, `rasterize(dpi) → Promise<Buffer>` (PNG), `rawText` getter, font/draw-op surface. Typed errors (`EncryptedPdfError`, etc.).
- `src/generate/` — `generateDocx(ast: DocumentAST) → Promise<Buffer>`. Pure; does not branch on `PageContent.source`.
- `src/triage/` — `triagePage(rawPage, options?: TriageOptions) → TriageDecision`. Pure. Honors `alwaysLLM`/`noLLM` overrides.
- `src/deterministic/` — `computeDocStats(rawPages, opts) → DocStats`; `buildPage(rawPage, stats, sideband, opts) → PageContent` with `source: "deterministic"` and confidence in `[0.5, 0.95]`.
- `src/llm/` — `createAnthropicChatModel(opts) → ChatAnthropic`; `convertPage({ pngBuffer, pageNumber }) → Promise<PageContent>` with `source: "llm"` and `confidence: 0.85`. **Both internal.** Phase 5 imports them but does not re-export.
- `src/validate/` — `validatePage(rawText, pageContent, options?: ValidateOptions) → ValidationResult`. Pure, immutable, never throws, never fails the conversion.
- `src/pipeline/run-deterministic.ts` — internal Phase 3 harness; absorbed (or deleted) by Phase 5's `convert()`. Researcher decides whether to delete it or leave it as `convert()`'s internal `--noLLM` path.
- Structural `Logger` interface in `src/pipeline/` — reuse; do NOT introduce pino as a dep.
- Lifecycle discipline (Phase 2/3): `openPdf` always in a `try/finally` with `handle.close()`. `rasterize` results scoped tightly to a single page slot (canvas disposed when buffer leaves scope).
- Typed-error pattern (Phase 2): if new error classes are needed (`InvalidPageRangeError`, `CostBudgetExceededError` — wait, cost guard is deferred), follow the existing pattern in `src/extract/errors.ts`.
- License: MIT. **No AI co-author trailers in commits.**

---

## Canonical References (MANDATORY reading for downstream agents)

- `.planning/ROADMAP.md` — Phase 5 boundary, requirements, success criteria (note: SC#3 + SC#4 wording will be trimmed to remove cost-guard + double-pipeline-diff clauses per the cross-doc-updates list above; downstream agents should treat this CONTEXT.md as the authoritative scope until ROADMAP.md is updated).
- `.planning/REQUIREMENTS.md` — `ORCH-01..04`, `ORCH-06`, `API-01..03` (full text). `ORCH-05` and `VAL-04` are deferred — do not implement them in Phase 5.
- `.planning/PROJECT.md` — core value (faithfulness), no-agent / no-framework principle.
- `plan.md` (project root) — original technical plan; especially the orchestration / retry-on-validation-failure / cost guard / double-pipeline-diff sections (note: cost guard + diff are now Phase 7).
- `CLAUDE.md` (project root) — LangChain.js boundary, `BaseChatModel` + `.bindTools()` contract, faithfulness thresholds, "What NOT to Use" list.
- `.planning/phases/03-deterministic-backbone-triage/03-CONTEXT.md` — heading-level mapping invariant, confidence model, triage signals, `Logger` interface.
- `.planning/phases/04-llm-branch-anthropic-validate-parallel/04-CONTEXT.md` — LCD schema, `convertPage` shape, `validatePage` surface + `ValidationResult` shape, `flag-don't-fail` discipline, the Gemini-dropped scope change (informs future-phase mentions in this doc).
- `src/ast/schema.ts` — `PageContent`, `Block`, `TextRun`, `DocumentAST` shapes (the contract `convert()`'s output flows through).
- `src/pipeline/run-deterministic.ts` — the existing harness whose body informs `convert()`'s shape.
- `src/llm/provider-anthropic.ts` — `convertPage(input) → Promise<PageContent>` signature.
- `src/validate/validate-page.ts` — `validatePage(rawText, pageContent, options?) → ValidationResult` signature.

External docs the researcher should pull in:
- `p-limit` v7 API — exact construction (`pLimit(n)`), `.activeCount`, `.pendingCount`, and the wrapping pattern (await `limit(() => task())`).
- LangChain.js `ChatAnthropic` token-usage surface (for the Phase 7 cost-guard future) — not needed in Phase 5, but worth a one-paragraph note so the researcher can confirm we're not painting ourselves into a corner.
- Web platform `AbortSignal` semantics in Node 22 — confirm idiomatic propagation through `Promise.all` and `p-limit` (e.g., `signal.throwIfAborted()` calls placed at page boundaries).
- pdfjs-dist `getDocument` rasterization memory profile — to inform whether two-pass page-open (open + dispose + open) is meaningfully cheaper than holding all RawPages.
- Zod 4 `.deepPartial()` + deep-merge patterns — what's the idiomatic way to merge `{ defaults: ConvertOptionsStrict, user: ConvertOptionsLoose }` without losing nested types.

---

## Deferred Ideas (out of scope for Phase 5)

- **`costBudgetUSD` guard (ORCH-05)** — Phase 7 (corpus + quality numbers); needs real cost data from a corpus run.
- **5% double-pipeline diff sample (VAL-04)** — Phase 7; pure triage-calibration feature, no v1 consumer.
- **Config-file loader + path resolution + format (`pdf-to-docx.config.json` or `.config.js`)** — Phase 6 (CLI) — that's the layer that consumes file-based config.
- **CLI surface (`--pages`, `--provider`, `--model`, `--dpi`, `--concurrency`, `--always-llm`, `--no-llm`, `--no-validate`, `--verbose`, `--json`)** — Phase 6. Phase 5 only ships the library entry; the CLI binary translates flags into `ConvertOptions` next phase.
- **OpenAI / Google providers** — Phase 6 (Google was dropped from v1; OpenAI lands then).
- **Rich per-page run report** — Phase 6 (when the CLI needs to print one) or Phase 7 (when the corpus run measures it). The minimal v1 RunReport intentionally doesn't ship token counts, cost, per-page durations, or LLM provider/model annotation.
- **`pino` structured logger dependency** — Phase 6 (when the CLI's `--verbose` and `--json` modes need it). Phase 5 stays on the structural `Logger` interface.
- **Multi-`convert()` concurrency stress test** — Phase 7 (QUAL-03's 200-page RSS-within-20% gate).
- **Per-page parallelism across deterministic pages** — not needed; deterministic is fast and CPU-bound, p-limit gates LLM only.
- **Re-rendering the deterministic path** — only LLM-routed pages get the DPI-bump retry. Deterministic-routed pages that get flagged stay flagged (no LLM upgrade in v1; could be Phase 7's calibration loop).

---

## Cross-Doc Updates Triggered (NOT this phase)

These follow from the "defer ORCH-05 + VAL-04 to Phase 7" decision and should land **before** Phase 5 plan-phase so the planner sees the trimmed scope:

1. `/gsd-phase` to edit Phase 5 in ROADMAP.md — drop "optional cost guard" from the one-liner; trim SC#3 to remove `costBudgetUSD` clause; trim SC#4 to remove the 5% double-pipeline diff clause; remove `ORCH-05` and `VAL-04` from Phase 5's Requirements list.
2. `/gsd-phase` to edit Phase 7 in ROADMAP.md — add `ORCH-05` + `VAL-04` to Phase 7's Requirements list; add a Success-Criteria line covering both (cost guard exercised in corpus run; double-pipeline diff sample produces calibration disagreement counts logged into the corpus report).
3. `/gsd-quick` on `.planning/REQUIREMENTS.md` — update the per-requirement phase-mapping table: `ORCH-05` → Phase 7, `VAL-04` → Phase 7.

---

## Open Questions for the Researcher

1. **Doc-stats streaming strategy.** Confirm option (c) — two-pass with cached lightweight projections — is the right call, or propose an alternative. Quantify the cost of one extra `getRawPage` cycle per page (does pdfjs cache anything internally? memory churn?). Land the chosen shape in the plan.
2. **Page-ordering after concurrent LLM completion.** Recommend the simplest reorder pattern: sparse-array-fill via `Promise.all` over `pages.map((n, i) => limit(() => processPage(n)).then(pc => out[i] = pc))`, or a reorder buffer. Just pick one and cite it.
3. **`AbortSignal` propagation through `p-limit`.** Confirm idiomatic placement: `signal.throwIfAborted()` at the top of each `processPage`, plus a `signal.addEventListener('abort', () => limit.clearQueue())` to drop pending pages. Verify against `p-limit@^7` docs.
4. **`generateDocx` ordering invariant under `--pages`.** Does `generateDocx` use `PageContent.pageNumber` to order, or take input array order as-is? Confirm via `src/generate/` source or a quick test before plan-phase.
5. **Zod deep-merge for `ConvertOptions`.** Idiomatic Zod 4 pattern for `defaults < programmatic` deep merge — is there a built-in, or do we hand-roll a small deep-merge with proper type inference? Land the helper shape.
6. **`run-deterministic.ts` disposition.** Delete it once `convert()` exists, or keep it as `convert()`'s internal no-LLM path? Recommendation likely: delete and have `convert()` short-circuit when `noLLM: true` — no reason to maintain two pipelines.
7. **Page-range parser strict-vs-lenient.** Validate the user's edge-case preferences via 2–3 examples in the plan: overlapping `1-5,3-7`, out-of-range `1-9999`, descending `10-5`, duplicate `3,3`. Recommendation: **strict throw** on all of these except dedup of exact duplicates.
8. **`ChatAnthropic` chat-model lifecycle.** Is `new ChatAnthropic(...)` safe to share across all per-page calls in one `convert()`, or is there a hidden per-instance state? Confirm thread-safety.

---

## Success Criteria (verbatim from ROADMAP.md, with deferred items struck through)

1. A user calls `convert(input, output, options)` from a Node program and receives a `RunReport` listing per-page strategy, triage reasons, validation flags, and total duration — without setting any global state and safely runnable concurrently in the same process. **(Note: Phase 5 minimal RunReport ships totals + `pagesFlagged[]` + `pagesRetried[]` + `totalDurationMs`. Per-page strategy/triage-reasons go via the `Logger`, not the RunReport, in v1. The "concurrent in the same process" property is structural — no globals, per-call `p-limit` — not stress-tested here.)**
2. Bounded LLM concurrency wraps the **entire** per-page LLM attempt (call + rate-limit retries + validation re-render retry), not just the API call — so a 100-page document with 30 LLM-bound pages never exceeds the configured in-flight limit (default 4).
3. When a page fails validation, exactly one re-render-at-higher-DPI retry fires (e.g., 200 → 300 DPI); no further retry loops; ~~an optional `costBudgetUSD` aborts the run cleanly when exceeded~~ **(deferred to Phase 7)**.
4. A `--pages 1-10,15,20-22` subset converts only those pages; ~~the 5% double-pipeline diff sample runs both pipelines on a small random fraction of deterministic-eligible pages and records structural disagreement for ongoing triage calibration~~ **(deferred to Phase 7)**.
5. `ConvertOptions` is Zod-validated with deep-merged precedence (defaults < ~~config file~~ < programmatic options ~~< CLI flags~~) **(config-file + CLI layers deferred to Phase 6)** and the public type exports (`Block`, `TextRun`, `PageContent`, `DocumentAST`, `ConvertOptions`, `RunReport`, `TriageDecision`) are stable from `src/index.ts`. The LLM chat-model parameter is typed as LangChain's `BaseChatModel`.
