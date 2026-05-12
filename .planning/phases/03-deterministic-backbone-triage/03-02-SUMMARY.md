---
phase: 03-deterministic-backbone-triage
plan: 02
subsystem: triage
tags: [triage, pure-function, routing, signals, columns, pua, table-drawings, rotation]

requires:
  - phase: 02-extract-generate-parallel
    provides: RawPage (text items + drawingOps + hasImages) with rotated boolean on items
  - phase: 03-deterministic-backbone-triage
    plan: 01
    provides: RawPage.pageWidth, RawPage.pageHeight, RawPage.linkAnnotations, DrawingOp line variant
provides:
  - triagePage(rawPage, opts?) — pure RawPage → TriageDecision { strategy, reasons[], signals }
  - TriageDecision interface ({ strategy: "deterministic" | "llm", reasons: string[], signals: TriageSignals })
  - TriageSignals interface (textItemCount, hasRotatedText, estimatedColumns, hasTableDrawings, hasImages, puaRatio)
  - TriageOptions interface + TRIAGE_DEFAULTS (threshold knobs + alwaysLLM/noLLM overrides)
  - computeSignals(rawPage, opts?) — single-pass aggregator (exported for downstream observability use)
  - estimateColumns(items, pageWidth, opts?) — x-center histogram column estimator
  - puaRatio(text) — codepoint-iterated PUA ratio across BMP + Supplementary Planes A/B
  - hasTableDrawings(drawingOps, opts?) — ≥3 horizontal + ≥2 vertical line-segment detector
  - hasRotatedText(items) — boolean derived from RawTextItem.rotated
affects: [03-03-e2e-wiring, phase-04-validate, phase-05-convert]

tech-stack:
  added: []
  patterns:
    - Pure-function discipline under src/triage/ — no pdfjs imports, no module-scope mutable state, regex/constants hoisted.
    - Override-first precedence in triagePage (alwaysLLM → noLLM → signals) matches CONTEXT.md "Triage signals + thresholds" verbatim.
    - 200k-character PUA buffer cap in computeSignals (T-03-04 DoS mitigation) — statistically valid for the 2% threshold.
    - Local TriageOptions bag with `as const satisfies Required<…>` defaults — no Zod schema introduced this phase (Phase 5 owns ConvertOptions validation).
    - Internal-only barrel: src/triage/index.ts exposes the module surface for plan 03-03 (e2e wiring); src/index.ts remains untouched.

key-files:
  created:
    - src/triage/options.ts
    - src/triage/columns.ts
    - src/triage/columns.test.ts
    - src/triage/pua.ts
    - src/triage/pua.test.ts
    - src/triage/table-drawings.ts
    - src/triage/table-drawings.test.ts
    - src/triage/rotation.ts
    - src/triage/rotation.test.ts
    - src/triage/signals.ts
    - src/triage/signals.test.ts
    - src/triage/triage-page.ts
    - src/triage/triage-page.test.ts
    - src/triage/index.ts
  modified: []

key-decisions:
  - "v1 column estimation returns 1 or 2 only — ≥3 columns collapses to 2 (still routes to LLM). Matches plan action and RESEARCH §3.10; a fuller histogram-bucketing pass is deferred to Phase 7 corpus calibration."
  - "PUA-A range constant set to U+F0000..U+FFFFD (not U+F0000..U+FFFFF). This matches RESEARCH §3.12 and the Unicode spec (the last two codepoints in each supplementary PUA plane are non-character sentinels)."
  - "Triage barrel re-exports computeSignals (in addition to the spec-mandated triagePage / TriageDecision / TriageOptions / TriageSignals / TRIAGE_DEFAULTS). Rationale: Phase 4 validation + Phase 5 run-report consumers may want raw signals without the routing decision; cheaper than recomputing. Pure function — safe to expose."
  - "Thin-rect handling in hasTableDrawings: rects with min-dim ≤ 1pt and max-dim > 1pt are classified as horizontal/vertical lines. This catches legacy pdfjs paths that emit constructPath-bbox rectangles for what are visually lines (Phase 3 plan 03-01's extract widening emits lines directly, but the older shape is still tolerated for robustness)."
  - "rotationSinThreshold is exposed on TriageOptions but unused in v1 — hasRotatedText returns `items.some(it => it.rotated === true)`. Phase 2 already computes the boolean from the affine transform b/c components, so the threshold is reserved for future tightening (RESEARCH §3.13)."

patterns-established:
  - "Pure triage primitives: every file in src/triage/ exports a pure function over plain inputs and never imports pdfjs (enforced by grep gate)."
  - "Override-first precedence pattern in triagePage — alwaysLLM short-circuits with reasons=['override:alwaysLLM']; noLLM short-circuits with reasons=['override:noLLM'(, 'warning:forced-deterministic-with-llm-signals')]; signal-driven path runs only when neither override is set."
  - "Single-pass signal aggregator (computeSignals) walks items once for count + rotation + text-buffer accumulation, then makes one call each to estimateColumns / hasTableDrawings / puaRatio. Matches the existing src/extract/raw-page.ts:81-137 single-pass pattern."

requirements-completed: [TRI-01, TRI-02, TRI-03, TRI-04, TRI-05]

metrics:
  duration_sec: 405
  duration_human: "~6m 45s (autonomous TDD)"
  tasks_completed: 2
  files_created: 14
  files_modified: 0
  tests_added: 45
  tests_passing: 135
  tests_failing: 0
completed: 2026-05-12
---

# Phase 3 Plan 2: Triage Summary

**Pure-TypeScript triage module (TRI-01..TRI-05) — column estimation, PUA-codepoint ratio, table-drawing detection, rotation detection, single-pass signal aggregator, and override-first routing decision (alwaysLLM / noLLM / signal-driven) — produced per-page from a RawPage with zero pdfjs imports under src/triage/.**

## Performance

- **Duration:** ~6 min 45 s (autonomous TDD)
- **Started:** 2026-05-12T16:18:38Z
- **Completed:** 2026-05-12T16:25:23Z
- **Tasks:** 2
- **Files created:** 14 (7 source + 6 colocated tests + 1 barrel)
- **Files modified:** 0
- **Tests:** 135 total passing (45 new this plan), 0 failing
- **Typecheck:** clean (`pnpm tsc --noEmit` exit 0)
- **Lint:** Biome clean against src/triage (worktree biome.json shadowed by root config, ran against root config directly)
- **pdfjs-import gate:** 0 matches under src/triage/
- **`src/index.ts` diff vs Phase-3 base:** 0 lines changed (CONTEXT decision: triage internal-only)

## Accomplishments

- **Threshold + override surface (`options.ts`):** `TriageOptions` interface and frozen `TRIAGE_DEFAULTS` baking in plan.md defaults (max-text-items 5, min-columns 2, column-gap 10% of pageWidth, PUA ratio 0.02, table 3H/2V). `alwaysLLM` and `noLLM` override flags exposed.
- **Column estimator (`columns.ts`, TRI-02):** Single-pass x-center collection + sort + largest-gap scan. <10 items → 1 column. pageWidth=0 guard. v1 returns 1 or 2; ≥3 collapses to 2.
- **PUA ratio (`pua.ts`, TRI-02):** Codepoint-iterated (`for (const ch of s)`) across BMP-PUA (U+E000..U+F8FF), Supplementary Plane A (U+F0000..U+FFFFD), Supplementary Plane B (U+100000..U+10FFFD). Correctly counts surrogate-pair codepoints as 1, not 2.
- **Table-drawing detector (`table-drawings.ts`, TRI-02):** Horizontal/vertical line classification on `kind:"line"` + thin-rect fallback (min-dim ≤ 1pt → line). Early-return once thresholds are met.
- **Rotation detector (`rotation.ts`, TRI-02):** `items.some(it => it.rotated === true)`. Phase 2's affine-transform-derived boolean is the v1 signal.
- **Single-pass aggregator (`signals.ts`, TRI-02):** One iteration over items for count + rotation + concatenated text buffer (capped at 200k chars per T-03-04). One call each to the three primitive detectors. Returns the full `TriageSignals` shape.
- **Orchestrator (`triage-page.ts`, TRI-01/03/04/05):** Override-first precedence; emits human-readable reasons matching CONTEXT.md verbatim:
  - `"scanned: N text items"`
  - `"multi-column: N columns detected"`
  - `"table-drawings detected"`
  - `"image content detected"`
  - `"rotated text detected"`
  - `"pua-garbage: ratio=X.XXXX"`
  - `"override:alwaysLLM"`, `"override:noLLM"`, `"warning:forced-deterministic-with-llm-signals"`
  Pure: same input + same opts → deeply equal output. No I/O, no logging.
- **Internal barrel (`index.ts`):** Re-exports `triagePage`, `TriageDecision`, `TriageOptions`, `TRIAGE_DEFAULTS`, `TriageSignals`, and `computeSignals`. `src/index.ts` untouched.

## Task Commits

1. **Task 1: Signal primitives + aggregator (TRI-02)** — `be92caf` (feat, TDD)
2. **Task 2: triagePage orchestrator + barrel (TRI-01, TRI-03, TRI-04, TRI-05)** — `5b0c611` (feat, TDD)

_Per-task TDD: tests authored alongside implementation, committed together once green. The plan's frontmatter `type: execute` (not `type: tdd`) means the plan-level RED/GREEN gate sequence does not apply; per-task TDD discipline was followed and full suite was green at each commit boundary._

## Decisions Made

See frontmatter `key-decisions`. The two non-trivial calls:

1. **v1 column estimation collapses ≥3 columns to 2.** A real 3-column layout still trips the multi-column reason and routes to LLM, so the simplification is observationally indistinguishable for the routing decision in v1. A fuller histogram-bucketing pass that emits the actual column count for the run report is deferred to Phase 7.
2. **Thin-rect fallback in `hasTableDrawings`.** Phase 3 plan 03-01 widened the extract to emit `kind:"line"` directly for thin constructPath bboxes (the typical pdfjs v5 case for actual lines). The thin-rect fallback in this module catches the legacy shape robustly — a no-op for clean v5 streams, but defensive against atypical PDFs.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `MergedThresholds` typed as `typeof TRIAGE_DEFAULTS` rejected mutated values**

- **Found during:** Task 2 (post-implementation typecheck)
- **Issue:** Initially typed the merged options object as `typeof TRIAGE_DEFAULTS`. Because `TRIAGE_DEFAULTS` is `as const`, that type is a readonly literal-type record (`{ readonly maxTextItemsForScanned: 5; … }`). Spreading user-supplied `TriageOptions` overrides produces a wider type (`number`) that TypeScript rejected against the literal-type alias.
- **Fix:** Replaced the alias with `{ -readonly [K in keyof typeof TRIAGE_DEFAULTS]: number }` to strip the literal narrowing and the readonly modifier in one step.
- **Files modified:** src/triage/triage-page.ts
- **Verification:** `pnpm tsc --noEmit` exits 0; behavior unchanged.
- **Committed in:** 5b0c611 (Task 2 commit)

**2. [Rule 1 - Lint] Biome `noNonNullAssertion` in `estimateColumns` largest-gap scan**

- **Found during:** Task 1 (post-implementation lint)
- **Issue:** The initial gap scan used `centers[i]! - centers[i - 1]!` non-null assertions to silence the noUncheckedIndexedAccess narrowing. Biome's `noNonNullAssertion` rule flagged both.
- **Fix:** Refactored to a `prev`-tracking loop with `centers[i] ?? prev` fallback. Equivalent behavior, no non-null assertions.
- **Files modified:** src/triage/columns.ts
- **Verification:** Biome clean; all column tests still pass.
- **Committed in:** be92caf (Task 1 commit)

**3. [Rule 1 - Test correctness] PUA literal not surviving Vitest's tsx transform in one test**

- **Found during:** Task 2 (test run)
- **Issue:** The triage-page PUA test embedded raw PUA codepoints (``) in a string literal. When Vitest's tsx transform processed the file, the runtime saw an empty string for that specific literal (other PUA-bearing literals on different lines survived). The exact cause appears to be a transformer normalisation edge case; not worth deeper investigation given the trivial fix.
- **Fix:** Replaced the affected literal with explicit `` escape sequences. Other PUA-bearing literals (signals.test.ts, pua.test.ts) were untouched — they happen to round-trip cleanly.
- **Files modified:** src/triage/triage-page.test.ts
- **Verification:** All 17 triage-page tests pass; the PUA-heavy routing test and the `puaRatioThreshold` configurable-threshold test both assert the correct (non-zero) ratio.
- **Committed in:** 5b0c611 (Task 2 commit)

---

**Total deviations:** 3 auto-fixed (1 Rule 1 typecheck, 1 Rule 1 lint, 1 Rule 1 test-correctness).
**Impact on plan:** All three were tooling/typesystem correctness. No scope change, no architectural change. Plan boundary preserved.

## Issues Encountered

- **Worktree-vs-upstream cwd surprise.** Initial Write calls targeted absolute paths under `/Users/niraj/Desktop/Projects/pdf-to-docx/src/triage/` instead of `/Users/niraj/Desktop/Projects/pdf-to-docx/.claude/worktrees/agent-ae54a5e07b3af6200/src/triage/`. Files landed in the parent repo rather than the worktree. Resolved by `cp` to the worktree, `rm -rf` of the upstream stray directory, and `pnpm install --frozen-lockfile` to populate the worktree's `node_modules` (which wasn't bootstrapped). No commits leaked to the wrong branch.
- **`pnpm lint` at the worktree root errors on a nested `biome.json`.** The worktree carries a `biome.json` that Biome 2 flags as a nested-root configuration (the parent project also has one). Workaround: run `npx biome check --config-path=.` directly against `src/triage` rather than the wrapper script. This is a tooling artifact in the worktree setup, not a code issue; the lint result is authoritative either way.

## User Setup Required

None — pure source code; no external services, env vars, or manual config.

## Known Stubs

None. All exported functions are fully implemented and exercised by tests. The `rotationSinThreshold` option in `TriageOptions` is exposed but unused in v1 — documented in the comment as reserved for future tightening (RESEARCH §3.13). It's an option-shape forward-compatibility hook, not an unfinished feature.

## Threat Flags

None. Plan threat-model T-03-04 (DoS on PUA string iteration) is mitigated via the 200k-character buffer cap in `computeSignals` (verified by the cap test in `signals.test.ts`). T-03-05 (sort) and T-03-06 (caller-supplied thresholds) are accepted per the plan.

## Next Phase Readiness

- **Plan 03-03 (e2e wiring)** can `import { triagePage } from "./triage/index.js"` and feed each page's `TriageDecision` into the routing branch of `runDeterministic`. For Phase 3's deterministic-only path, decisions with `strategy === "llm"` will be left for Phase 4/5 to handle; the integration test fixture is single-column ASCII and will route everything to `"deterministic"`.
- **Phase 4 (validate)** can consume the `reasons[]` audit trail to log per-page routing rationale in the run report.
- **Phase 5 (convert)** can compose `TriageOptions` into the public `ConvertOptions` under a `triage` key when introducing the Zod-validated options surface.

## TDD Gate Compliance

This plan has frontmatter `type: execute` (not `type: tdd`), so the plan-level RED/GREEN/REFACTOR gate sequence does not apply. Per-task TDD discipline was followed: tests authored alongside implementation, full suite green at each commit boundary (118 → 135 tests; 0 regressions).

## Self-Check: PASSED

- All 14 created files in `src/triage/` exist on disk (`ls src/triage`).
- Both task commits (`be92caf`, `5b0c611`) are reachable from `worktree-agent-ae54a5e07b3af6200` HEAD.
- `pnpm vitest run` reports 20 files / 135 tests passing.
- `pnpm tsc --noEmit` exits 0.
- `npx biome check --config-path=. src/triage` exits 0.
- `grep -rE "from ['\"]pdfjs-dist" src/triage/ | wc -l` returns 0.
- `git diff -- src/index.ts | wc -l` returns 0 (triage internal-only invariant preserved).
- Acceptance greps for `export function triagePage`, `override:alwaysLLM`, `override:noLLM`, `warning:forced-deterministic-with-llm-signals`, `export { triagePage }` all match.

---
*Phase: 03-deterministic-backbone-triage*
*Plan: 02*
*Completed: 2026-05-12*
