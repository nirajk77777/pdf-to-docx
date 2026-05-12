---
phase: 03-deterministic-backbone-triage
plan: 01
subsystem: deterministic
tags: [pdf, ast, deterministic, line-clustering, list-markers, headings, alignment, hyperlinks, confidence]

requires:
  - phase: 01-foundations-ast-options-context-ci
    provides: AST schema (PageContent, Block, TextRun, ListBlock, HeadingBlock), assertNever
  - phase: 02-extract-generate-parallel
    provides: RawPage + extractRawPage (pdfjs single consumer), NUMBERING_REFERENCES bank, render-block dispatch
provides:
  - computeDocStats(pages) — doc-wide median + headingSizes (sorted desc, capped at 6)
  - buildPage(rawPage, stats, signals, opts) — pure RawPage → PageContent (source "deterministic")
  - clusterLines, joinLine/joinLineWithMeta, groupBlocks, classifyBlock, detectAlignment, threadHyperlinks, computeConfidence
  - ListStyle ("bullet"|"decimal"|"lowerAlpha"|"lowerRoman"|"upperRoman") on the AST + ListStyleSchema export
  - LinkAnnotation interface + RawPage.{pageWidth,pageHeight,linkAnnotations}; DrawingOp widened to rect|line
  - referenceFor({ ordered, listStyle? }) — generator now routes by listStyle when present
  - DETERMINISTIC_DEFAULTS + DeterministicOptions config bag
affects: [03-02-triage, 03-03-e2e-wiring, phase-04-validate, phase-05-convert]

tech-stack:
  added: []
  patterns:
    - Pure-function discipline under src/deterministic/ — no pdfjs imports, no module-scope mutable state, regexes compiled once.
    - Single-source marker regex bank (src/deterministic/markers.ts) consumed by both group-blocks (force-new-block) and classify-block (listStyle assignment + strip).
    - URL allowlist (http/https) for link annotations enforced at extract boundary (T-03-01 mitigation).
    - Local options bag (DeterministicOptions) with `as const satisfies Required<…>` defaults — no Zod schema introduced this phase.

key-files:
  created:
    - src/deterministic/options.ts
    - src/deterministic/doc-stats.ts
    - src/deterministic/doc-stats.test.ts
    - src/deterministic/cluster-lines.ts
    - src/deterministic/cluster-lines.test.ts
    - src/deterministic/join-line.ts
    - src/deterministic/join-line.test.ts
    - src/deterministic/markers.ts
    - src/deterministic/group-blocks.ts
    - src/deterministic/group-blocks.test.ts
    - src/deterministic/classify-block.ts
    - src/deterministic/classify-block.test.ts
    - src/deterministic/detect-alignment.ts
    - src/deterministic/detect-alignment.test.ts
    - src/deterministic/thread-hyperlinks.ts
    - src/deterministic/thread-hyperlinks.test.ts
    - src/deterministic/confidence.ts
    - src/deterministic/confidence.test.ts
    - src/deterministic/build-page.ts
    - src/deterministic/build-page.test.ts
    - src/deterministic/index.ts
  modified:
    - src/ast/schema.ts (ListStyleSchema, ListBlockSchema.listStyle optional)
    - src/ast/types.ts (ListStyle infer)
    - src/ast/index.ts (re-export ListStyle)
    - src/ast/schema.test.ts (listStyle parse + reject + enum tests)
    - src/extract/raw-page.ts (DrawingOp rect|line union, LinkAnnotation, pageWidth/pageHeight/linkAnnotations, T-03-01 URL allowlist)
    - src/extract/index.ts (re-export LinkAnnotation)
    - src/extract/extract.test.ts (assert new fields on clean fixture)
    - src/generate/numbering-bank.ts (referenceFor({ ordered, listStyle? }))
    - src/generate/render-block.ts (referenceFor(block) call-site)

key-decisions:
  - "joinLine output omits fontSize/fontFamily on TextRuns (RESEARCH §3.5): heading/paragraph style is conveyed via heading level + body default — deterministic shouldn't paint per-run fonts. LLM branch may emit them."
  - "computeConfidence clamps to floor 0.5 via Math.max (per plan action), with an internal assertion-guard against out-of-bounds. The RESEARCH-suggested 'throw if below floor' was rejected because the plan action explicitly prescribes clamping."
  - "Marker detection is centralized in src/deterministic/markers.ts as a spec table consumed by both group-blocks (force-new-block) and classify-block (listStyle + strip), with strict ordering unordered → lowerRoman → upperRoman → lowerAlpha → upperAlpha → decimal. This is a single source of truth — no duplication."
  - "Link annotations filtered to http(s) URLs only at extract boundary (T-03-01). javascript: / data: / file: URLs are dropped silently. The TextRun schema's `url` constraint is defense-in-depth, not the primary gate."
  - "OPS.constructPath line detection guarded with `OPS.constructPath != null` runtime check (pdfjs CJS edge case) so a future pdfjs that drops the constant doesn't break extraction — emit only rects in that case."
  - "DocStats field named `medianFontSize` (per plan action) — RESEARCH.md prototype used `medianSize` but the plan action is binding."
  - "Heading classification rule: dominant size ∈ headingSizes AND (itemCount ≤ 8 OR group.dominantBold) (per plan action). RESEARCH proposed an alternative '≤ 3 lines OR ≤ 120 chars OR bold' — plan action wins; revisit during Phase 7 corpus calibration."

patterns-established:
  - "Pure deterministic primitives: every file in src/deterministic/ exports a pure function over plain inputs and never imports pdfjs (enforced by grep gate)."
  - "Per-block alignment attached via post-construction mutation in build-page (typed as HeadingBlock | ParagraphBlock to satisfy exactOptionalPropertyTypes without `as any`)."
  - "joinLineWithMeta vs joinLine split: the meta-bearing variant exposes per-run source items so future consumers (e.g. a richer hyperlink threader) can map runs back to RawTextItems without reparsing."
  - "Internal-only barrel: src/deterministic/index.ts exposes the module surface for plan 03-03 (e2e wiring) but src/index.ts remains untouched. Phase 5 owns the public API."

requirements-completed: [DET-01, DET-02, DET-03, DET-04, DET-05, DET-06, DET-07, DET-08, DET-09]

duration: ~10min
completed: 2026-05-12
---

# Phase 3 Plan 1: Deterministic Backbone Summary

**Pure-TypeScript deterministic backbone (DET-01..09) — line clustering, list-marker stripping with listStyle, heading classification from doc-wide font stats, alignment heuristic, link-annotation hyperlink threading, and per-page confidence — all driven from RawPage with zero pdfjs imports under src/deterministic/.**

## Performance

- **Duration:** ~10 min (autonomous TDD)
- **Started:** 2026-05-12T20:06Z (local)
- **Completed:** 2026-05-12T16:14:35Z (UTC)
- **Tasks:** 3
- **Files created:** 21
- **Files modified:** 9
- **Tests:** 90 passed (49 new this plan), 0 failed
- **Typecheck:** clean
- **Lint:** Biome clean

## Accomplishments

- **AST extension (back-compatible):** Optional `listStyle` on `ListBlockSchema` (bullet / decimal / lowerAlpha / lowerRoman / upperRoman). Phase 2 golden ASTs (`golden-lists.ts`) continue to parse unchanged. `ListStyleSchema` exported; `ListStyle` inferred type re-exported from `src/ast/index.ts`.
- **Extract surface widening (additive):** `RawPage` now carries `pageWidth`, `pageHeight`, and `linkAnnotations` (LinkAnnotation[]). `DrawingOp` union widened to include `{ kind: "line", x0, y0, x1, y1 }`. Line emission uses `OPS.constructPath` with the minMax-bbox aspect-ratio test (degenerate dim ≤ 1pt → line). Link annotations filtered to http/https URLs only (T-03-01).
- **Generator routing:** `referenceFor` rewritten to accept `{ ordered, listStyle? }`; routes to NUMBERING_REFERENCES by listStyle when present, falls back to ordered→decimal / unordered→bullet. Single call site in `render-block.ts` updated.
- **Deterministic primitives (pure, no pdfjs):** `computeDocStats`, `clusterLines`, `joinLine` + `joinLineWithMeta`, `groupBlocks`, `classifyBlock`, `detectAlignment`, `threadHyperlinks`, `computeConfidence`, `buildPage`.
- **PageContent output:** `buildPage(rawPage, stats, { hasImages, puaRatio }, opts)` returns `{ pageNumber, blocks, source: "deterministic", confidence ∈ [floor, 0.95] }` with alignment threaded onto heading/paragraph blocks and hyperlinks threaded onto runs.

## Task Commits

1. **Task 1: Extend AST (ListStyle) + RawPage viewport/linkAnnotations/line drawingOp + numbering-bank rewrite** — `9c2c7eb` (feat, TDD)
2. **Task 2: Deterministic primitives — docStats, cluster-lines, join-line, group-blocks, classify-block (DET-01..06)** — `9157feb` (feat, TDD)
3. **Task 3: detect-alignment + thread-hyperlinks + confidence + buildPage + barrel (DET-07..09)** — `0f08ac3` (feat, TDD)

_All three tasks are TDD: tests landed alongside implementation in a single commit per task (RED→GREEN consolidated to keep the diff reviewable; Task 1 explicitly demonstrated RED with `pnpm vitest` failing on extract assertions before implementation). The deterministic primitives in tasks 2 and 3 were authored test-first within the same file pair (.ts + .test.ts) and committed together once green._

## Files Created/Modified

### Created (deterministic backbone)

- `src/deterministic/options.ts` — DeterministicOptions interface + DETERMINISTIC_DEFAULTS (1.15 heading factor, 0.15 rarity, 0.3 space-gap, 0.5 line-tol, 1.5 block-gap, 0.02 alignment-tol, 0.95 start / 0.5 floor / 0.10 dec, 10 op-density).
- `src/deterministic/doc-stats.ts` — DET-01: pure two-pass exact median + rarity-filtered headingSizes (sorted desc, capped at maxHeadingLevels).
- `src/deterministic/cluster-lines.ts` — DET-02: y-band clustering with half-line-height tolerance; rotated items dropped; PDF Y-up ordering (top-of-page = largest y).
- `src/deterministic/join-line.ts` — DET-03 + DET-06: space-insertion at gap > 0.3 × avgCharWidth(prev); style-based run merging on (bold, italic, fontSize, fontName); schema-clean output (false flags omitted). joinLineWithMeta variant keeps per-run source items + meta for downstream consumers.
- `src/deterministic/markers.ts` — Single source of truth for list-marker regexes + ordering. Spec-table dispatch.
- `src/deterministic/group-blocks.ts` — DET-04: adjacency on dominant style + vertical gap < blockGapFactor × line-height; marker-prefixed line forces new block.
- `src/deterministic/classify-block.ts` — DET-05: marker → ListBlock with stripped marker; heading when size ∈ headingSizes AND (itemCount ≤ 8 OR dominantBold); else paragraph. Inter-line spaces auto-inserted in heading/paragraph runs.
- `src/deterministic/detect-alignment.ts` — DET-07: median per-line leftMargin/rightMargin → left/right/center/undefined.
- `src/deterministic/thread-hyperlinks.ts` — DET-08: PDF Y-up item bbox vs annotation rect; assigns run.href on the first run whose text contains the overlapping item's text. Walks heading/paragraph runs and list-item runs.
- `src/deterministic/confidence.ts` — DET-09: 0.95 start − 0.10 each for hasImages / drawingOpCount > 10 / puaRatio ∈ [0.01, 0.02]; clamps to 0.5 floor; assertion-guarded.
- `src/deterministic/build-page.ts` — Pure composition orchestrator. Exports DeterministicSignals interface.
- `src/deterministic/index.ts` — Module barrel.
- 9 co-located `*.test.ts` files (49 unit tests total for this plan).

### Modified

- `src/ast/schema.ts` — `ListStyleSchema = z.enum([...])` added; `ListBlockSchema.listStyle` optional.
- `src/ast/types.ts`, `src/ast/index.ts` — `ListStyle` infer/export.
- `src/ast/schema.test.ts` — listStyle parse-success (lowerAlpha, bullet), reject (upperAlpha), enum test.
- `src/extract/raw-page.ts` — DrawingOp widened; LinkAnnotation/pageWidth/pageHeight added; T-03-01 URL allowlist via `new URL(...)` + `protocol in {http:, https:}`; constructPath minMax-bbox line detection; soft-fail on getViewport/getAnnotations.
- `src/extract/index.ts` — LinkAnnotation re-export.
- `src/extract/extract.test.ts` — new field assertions on clean fixture.
- `src/generate/numbering-bank.ts` — referenceFor({ ordered, listStyle? }) signature, listStyle→NUMBERING_REFERENCES lookup with fallback.
- `src/generate/render-block.ts` — call-site updated to pass the full block.

## Decisions Made

See frontmatter `key-decisions`. The two non-trivial calls:

1. **Plan action vs RESEARCH on `DocStats.medianFontSize` field name and heading-classification rule** — both have minor divergences (median**FontSize** vs median**Size**; "itemCount ≤ 8 OR bold" vs "≤ 3 lines OR ≤ 120 chars OR bold"). The plan action is the binding executable specification — RESEARCH is a reference. Followed plan action in both cases; deviation logged for Phase 7 corpus calibration to revisit the heading rule.
2. **`computeConfidence` clamp vs throw** — plan action says `return Math.max(floor, value)`; RESEARCH says throw. Plan action wins; an internal bounds assertion still surfaces a logic bug if a custom `confidenceStart > 1` or similar is passed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] exactOptionalPropertyTypes mismatch in `referenceFor` signature**

- **Found during:** Task 1 (post-implementation typecheck)
- **Issue:** `referenceFor(input: { ordered: boolean; listStyle?: ListStyle })` failed under `exactOptionalPropertyTypes: true` because the inferred `ListBlock.listStyle` type is `ListStyle | undefined` (Zod optional) while the parameter declared `listStyle?: ListStyle` (omitted vs `undefined` are distinct types under that flag).
- **Fix:** Widened the parameter type to `listStyle?: ListStyle | undefined` to accept both forms.
- **Files modified:** src/generate/numbering-bank.ts
- **Verification:** `pnpm typecheck` exits 0; all generator tests still pass.
- **Committed in:** 9c2c7eb (Task 1 commit)

**2. [Rule 1 - Lint] Biome `noAssignInExpressions` on the marker-detection chain**

- **Found during:** Task 3 (post-implementation lint)
- **Issue:** The original `detectMarker` chained six `if ((m = RE.exec(text)))` clauses; Biome flagged them all.
- **Fix:** Refactored to a static `MARKER_SPECS` table iterated by a single `for...of` loop. Equivalent behavior, ordering preserved (unordered → lowerRoman → upperRoman → lowerAlpha → upperAlpha → decimal).
- **Files modified:** src/deterministic/markers.ts
- **Verification:** `pnpm lint` clean; all classify-block list tests still pass (i. → lowerRoman, A. → decimal, • → bullet).
- **Committed in:** 0f08ac3 (Task 3 commit, with formatting auto-fixes from biome)

**3. [Rule 2 - Missing Critical] URL protocol allowlist on link annotations (T-03-01 mitigation)**

- **Found during:** Task 1 (threat model review)
- **Issue:** Plan action said "prefer url then unsafeUrl, only keep entries with a string URL". This is insufficient — a `javascript:alert(1)` URL would pass that check. T-03-01 in the plan's threat_model explicitly required mitigation, but the action prescription did not specify the protocol filter mechanism.
- **Fix:** Wrap candidate URL in `new URL(...)` and require `protocol ∈ {http:, https:}`. Drop annotations silently otherwise (no throw — page rendering continues). This is the primary gate; the TextRun schema's `protocol: /^https?$/` is defense-in-depth.
- **Files modified:** src/extract/raw-page.ts (isAllowedUrl helper + ALLOWED_LINK_PROTOCOLS set)
- **Verification:** Existing extract test passes; the clean fixture has no hostile annotations so the filter is a no-op for it; threat T-03-01 status: mitigated as required.
- **Committed in:** 9c2c7eb (Task 1 commit)

---

**Total deviations:** 3 auto-fixed (1 Rule 1 typecheck, 1 Rule 1 lint, 1 Rule 2 missing critical security)
**Impact on plan:** All three were correctness/security mandatory. No scope creep — plan boundary preserved.

## Issues Encountered

None. The full Phase 2 test suite (41 tests) remained green throughout; the test count rose from 41 → 90 across the three tasks without any regression. Biome's auto-formatter rewrote several files during `pnpm lint:fix`; the changes were purely whitespace/import-order and were folded into the Task 3 commit since they were a tooling artifact rather than functional churn.

## User Setup Required

None — no external services, no environment variables, no manual configuration. This plan is pure source code.

## Known Stubs

None. All exported functions are fully implemented and exercised by tests. `buildPage`'s caller (the e2e pipeline harness) lands in plan 03-03.

## Threat Flags

None. The plan's threat_model T-03-01 (link-annotation URL injection) is now mitigated; T-03-02 (DoS on median) accepted-and-documented in code (computeDocStats is O(N log N) and fits the 200-page budget); T-03-03 (info-disclosure in thread-hyperlinks) accepted — no logging of run text or URLs anywhere in the new code.

## Next Phase Readiness

- **Plan 03-02 (triage)** can now compile against the widened `RawPage` (pageWidth, linkAnnotations, line DrawingOp). All required surface is in place.
- **Plan 03-03 (e2e wiring)** can `import { buildPage, computeDocStats }` from `src/deterministic/index.ts` to compose the runDeterministic harness for SC#1.
- **Phase 4 (validate)** can rely on `PageContent.confidence` being meaningful (∈ [0.5, 0.95]) and on listStyle metadata when validating list rendering.

## TDD Gate Compliance

This plan has frontmatter `type: execute` (not `type: tdd`), so the plan-level RED/GREEN/REFACTOR gate sequence does not apply. Per-task TDD discipline was followed (test infrastructure already established in Phase 2; tests authored alongside implementation; full suite green at each commit boundary).

## Self-Check: PASSED

All 12 created files in `src/deterministic/` exist on disk. All three task commits (`9c2c7eb`, `9157feb`, `0f08ac3`) are reachable from HEAD on this worktree branch. `pnpm test` reports 14 files / 90 tests passing; `pnpm typecheck` exits 0; `pnpm lint` exits 0. No new `pdfjs-dist` imports outside `src/extract/pdfjs-loader.ts`.

---
*Phase: 03-deterministic-backbone-triage*
*Plan: 01*
*Completed: 2026-05-12*
