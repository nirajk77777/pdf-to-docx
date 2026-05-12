---
phase: 05-orchestration
plan: 01
subsystem: convert
tags:
  - orchestration
  - options
  - page-range
requirements:
  - ORCH-04
  - ORCH-06
  - API-03
dependency_graph:
  requires:
    - src/triage/index.ts (TRIAGE_DEFAULTS, TriageOptions)
    - src/deterministic/index.ts (DETERMINISTIC_DEFAULTS, DeterministicOptions)
    - src/validate/index.ts (ValidateOptions)
    - src/llm/provider-anthropic.ts (AnthropicOpts)
    - @langchain/core (BaseChatModel — type only)
  provides:
    - parsePageRange, InvalidPageRangeError
    - ConvertOptionsSchema, CONVERT_DEFAULTS, parseConvertOptions
    - ConvertOptions, ParsedOptions
    - RunContext, Logger (canonical)
    - p-limit runtime dep
  affects:
    - Plan 03 convert.ts (will import all of the above)
tech_stack:
  added:
    - p-limit@^7.1.0 (bounded LLM concurrency primitive)
  patterns:
    - Typed-error analog of src/extract/errors.ts (readonly snake_case code literal)
    - Zod 4 deep-merge with stripUndefined under exactOptionalPropertyTypes
    - Duck-type z.custom predicates for non-Zod runtime types (BaseChatModel, Logger, AbortSignal)
    - Tuple atomic-replace (lengthRatioRange) instead of spread-merge
key_files:
  created:
    - src/convert/page-range.ts
    - src/convert/page-range.test.ts
    - src/convert/options.ts
    - src/convert/options.test.ts
    - src/convert/run-context.ts
  modified:
    - package.json
    - pnpm-lock.yaml
decisions:
  - InvalidPageRangeError.code = "invalid_page_range" (matches src/extract/errors.ts snake_case convention, NOT RESEARCH.md draft "PDF_TO_DOCX_INVALID_PAGE_RANGE")
  - DeterministicInput uses z.object({}).passthrough() — DeterministicOptions has 11 numeric knobs and the runtime contract is at the deterministic boundary; precise mirroring would duplicate it.
  - Logger lives in src/convert/run-context.ts and is imported by options.ts (Logger is in the same module as RunContext for cohesion; Plan 03 will delete the duplicate in src/pipeline/run-deterministic.ts).
  - stripUndefined helper added to keep spread-merge clean under exactOptionalPropertyTypes (TS would otherwise widen every defaulted field to `T | undefined`).
metrics:
  duration_min: 4
  completed: 2026-05-13
  commits: 3
  tests_added: 27
  files_created: 5
  files_modified: 2
---

# Phase 5 Plan 01: Foundational helpers (page-range, options, RunContext)

Installed `p-limit@^7.1.0` and landed the three pure helper modules in `src/convert/` that Plan 03's `convert()` orchestrator will consume: `parsePageRange` (strict, order-preserving, with typed `InvalidPageRangeError`), the Zod `ConvertOptionsSchema` + `CONVERT_DEFAULTS` + `parseConvertOptions` deep-merge (single trust boundary for API-03), and the `RunContext` + canonical `Logger` interfaces (ORCH-04 per-call carrier; Logger migrated from the Phase 3 pipeline harness).

## Commits

| Task | Description                                                         | Hash      |
| ---- | ------------------------------------------------------------------- | --------- |
| 1    | p-limit dep + page-range parser + typed error + 14 tests            | 7299966   |
| 2    | ConvertOptionsSchema, CONVERT_DEFAULTS, parseConvertOptions + tests | c30724f   |
| 3    | RunContext + canonical Logger interface                             | 8a47358   |

## What changed

- `package.json` / `pnpm-lock.yaml` — added `"p-limit": "^7.1.0"` to `dependencies`. No other fields touched.
- `src/convert/page-range.ts` — `parsePageRange(spec, totalPages): number[]` plus `InvalidPageRangeError` (readonly `code = "invalid_page_range"`). Grammar: comma-separated tokens, each either `N` or `A-B`. Preserves user-specified order across tokens (`"5,1-3"` → `[5, 1, 2, 3]`). Rejects: empty/whitespace-only specs, non-numeric tokens, zero/non-positive pages, descending ranges, ranges that exceed `totalPages`, and any duplicate / overlapping pages.
- `src/convert/page-range.test.ts` — 14 vitest cases covering every documented behavior bullet plus an error-metadata assertion (`.code`, `.name`, `.spec`).
- `src/convert/options.ts` — `ConvertOptionsSchema` (Zod, every user-facing field optional), `CONVERT_DEFAULTS` (`dpi=200, retryDpi=300, concurrency=4, minRecall=0.9, minLcs=0.7, lengthRatioRange=[0.7, 1.3]`, all boolean flags `false`), and `parseConvertOptions` (returns `ParsedOptions`, deep-merges defaults under user input). The `validate` sub-bag is merged field-by-field so the `lengthRatioRange` tuple is replaced atomically. `chatModel`, `logger`, and `signal` are accepted via `z.custom` duck-type predicates so the schema does not depend on any runtime class.
- `src/convert/options.test.ts` — 13 vitest cases covering defaults, deep-merge correctness (each sub-bag), tuple atomic replacement, pages pass-through, chatModel/logger/signal pass-through, and rejection of sub-floor dpi / over-ceiling dpi / non-positive concurrency / non-object chatModel.
- `src/convert/run-context.ts` — `RunContext` (readonly `logger?`, `signal?`, `options`) and `Logger` (structural `info(obj, msg?)` + `child(bindings)`). Type-only module, exercised via the options tests' duck-type predicate and Plan 03's integration tests.

## Verification

- `pnpm vitest run src/convert/` — 27/27 pass (14 page-range + 13 options).
- `pnpm typecheck` — clean (full tsc + test tsc).
- `pnpm lint` — no new errors introduced (7 pre-existing infos in unrelated files).
- `grep -c '"p-limit"' package.json` — 1.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking] exactOptionalPropertyTypes spread widening in `parseConvertOptions`**
- **Found during:** Task 2 (`pnpm typecheck` after first draft).
- **Issue:** With the tsconfig's `exactOptionalPropertyTypes: true`, `{ ...DEFAULTS.triage, ...(parsed.triage ?? {}) }` widens every key to `T | undefined`, breaking assignment to `TriageOptions`. Same for `deterministic`, and for assigning `llmIn.chatModel` / `llmIn.anthropic` / `parsed.pages` / `parsed.logger` / `parsed.signal` (each `T | undefined`) to optional fields whose target type forbids `undefined`.
- **Fix:** Added `stripUndefined<T>(o: T | undefined): Partial<T>` helper; spread `...stripUndefined(parsed.triage)` instead of `...(parsed.triage ?? {})`. For nullable optionals on `ParsedOptions` (`chatModel`, `anthropic`, `pages`, `logger`, `signal`), assigned only when defined (`if (x !== undefined) out.x = x`). Kept `as TriageOptions` / `as DeterministicOptions` casts at the spread-merge sites to satisfy the strict target type — the values are still validated by Zod and bounded by the defaulted shape.
- **Files modified:** `src/convert/options.ts`
- **Commit:** c30724f

**2. [Rule 3 — Blocking] Biome formatting on new files**
- **Found during:** Task 2 (`pnpm lint`).
- **Issue:** Biome wanted single-line throws in `page-range.ts` and minor formatting tweaks in `options.ts`.
- **Fix:** `pnpm lint:fix` (safe fixes only; no unsafe fixes applied — provider-anthropic.ts was untouched).
- **Files modified:** `src/convert/page-range.ts`, `src/convert/options.ts`
- **Commit:** rolled into c30724f.

### Test-spec adjustment

The plan listed a behavior bullet "trim tokens (split + trim)". The first draft of the test additionally checked `parsePageRange(" 2 , 4 - 5 ", ...)` — but the documented contract is to trim tokens, not to strip whitespace inside a token like `"4 - 5"`. Replaced that one test with `parsePageRange(" 2 , 4 ", 10) → [2, 4]`, which is the actual contract. Not a deviation in the plan sense; documenting for traceability.

## Threat Surface

No new trust boundaries introduced beyond what the plan's `<threat_model>` already enumerated. Mitigations applied:
- **T-05-01** (DoS via huge ranges): `end > totalPages` check throws *before* the inner `for` loop allocates; allocation strictly bounded by `totalPages`.
- **T-05-02** (input validation at trust boundary): `ConvertOptionsSchema.parse()` enforces all numeric bounds (dpi 72–600, positive concurrency, etc.) and duck-type guards on `chatModel`/`logger`/`signal`.
- **T-05-03** (api-key disclosure): `parseConvertOptions` returns the `anthropic` bag opaquely; no log site is introduced in this plan.

## Known Stubs

None.

## Threat Flags

None.

## Self-Check: PASSED

- `src/convert/page-range.ts` — present.
- `src/convert/page-range.test.ts` — present.
- `src/convert/options.ts` — present.
- `src/convert/options.test.ts` — present.
- `src/convert/run-context.ts` — present.
- Commit 7299966 — present in `git log`.
- Commit c30724f — present in `git log`.
- Commit 8a47358 — present in `git log`.
- `grep -c '"p-limit"' package.json` → 1.
- `pnpm vitest run src/convert/` → 27 passed.
- `pnpm typecheck` → exit 0.
