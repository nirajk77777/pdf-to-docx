---
phase: 03-deterministic-backbone-triage
plan: 03
subsystem: pipeline
tags: [pipeline, e2e, sc1, sc2, fixtures, triage, deterministic, integration-test]

requires:
  - phase: 03-deterministic-backbone-triage
    plan: 01
    provides: computeDocStats, buildPage, DeterministicOptions
  - phase: 03-deterministic-backbone-triage
    plan: 02
    provides: triagePage, TriageDecision, TriageOptions, TriageSignals
  - phase: 02-extract-generate-parallel
    provides: openPdf, PdfHandle, extractDocumentMetadata, generateDocx
provides:
  - runDeterministic(pdfPath, outPath, opts?) — internal pipeline orchestrator (NOT in src/index.ts)
  - RunDeterministicOptions interface (extends DeterministicOptions; adds triage?, logger?)
  - Logger structural interface (pino-compatible; no pino import)
  - tests/fixtures/pdf/deterministic-showcase.pdf — multi-page synthetic SC#1 + SC#2 fixture
  - tests/fixtures/pdf/triage/{scanned-zero-text,two-column,table-drawing,image-bearing,rotated-text,pua-heavy}.pdf — 6 minimal triage-signal fixtures
  - tests/fixtures/pdf-scripts/make-deterministic-showcase.ts + 6 triage generators (pdf-lib + 1 hand-crafted)
  - src/pipeline/run-deterministic.test.ts — SC1-01..SC1-09 integration assertions (incl. SC#2 cross-page consistency)
  - src/triage/triage-fixtures.test.ts — table-driven TRI-02 routing assertions on all 6 fixtures
affects: [phase-04-validate, phase-05-convert]

tech-stack:
  added: []
  patterns:
    - Internal-only pipeline orchestrator: src/pipeline/run-deterministic.ts is NOT exported from src/index.ts (CONTEXT decision; Phase 5 owns the public convert() surface).
    - Lifecycle discipline: openPdf wrapped in try/finally with handle.close() in the top-level finally; computeDocStats called ONCE per document for SC#2 invariance.
    - Structural Logger interface (pino-compatible) — accept the arg, do not import pino. Keeps the pipeline pure-ish and testable.
    - Hand-crafted PDF generator for the pua-heavy fixture — bypasses pdf-lib's WinAnsi encoding refusal via a ToUnicode CMap remapping ASCII to PUA codepoints. Avoids adding a TrueType font dependency.
    - Synthetic fixture design discipline — co-located README-style comment block in the showcase generator documenting the design constraints (headingSizeRarity, alignmentTolerance, columnGap thresholds) that drive the page layout.

key-files:
  created:
    - src/pipeline/run-deterministic.ts
    - src/pipeline/run-deterministic.test.ts
    - src/triage/triage-fixtures.test.ts
    - tests/fixtures/pdf-scripts/make-deterministic-showcase.ts
    - tests/fixtures/pdf-scripts/triage/make-scanned-zero-text.ts
    - tests/fixtures/pdf-scripts/triage/make-two-column.ts
    - tests/fixtures/pdf-scripts/triage/make-table-drawing.ts
    - tests/fixtures/pdf-scripts/triage/make-image-bearing.ts
    - tests/fixtures/pdf-scripts/triage/make-rotated-text.ts
    - tests/fixtures/pdf-scripts/triage/make-pua-heavy.ts
    - tests/fixtures/pdf/deterministic-showcase.pdf
    - tests/fixtures/pdf/triage/scanned-zero-text.pdf
    - tests/fixtures/pdf/triage/two-column.pdf
    - tests/fixtures/pdf/triage/table-drawing.pdf
    - tests/fixtures/pdf/triage/image-bearing.pdf
    - tests/fixtures/pdf/triage/rotated-text.pdf
    - tests/fixtures/pdf/triage/pua-heavy.pdf
  modified:
    - src/extract/raw-page.ts (widen inferFontFlags to consult page.commonObjs for resolved Font bold/italic; fix Array.isArray gate that silently dropped Float32Array minMax for constructPath line ops)
    - tests/fixtures/pdf/MANIFEST.md (7 new provenance rows + 7 generator-output rows)

key-decisions:
  - "runDeterministic is internal — not exported from src/index.ts per CONTEXT decision. Phase 5 will absorb or wrap it when introducing convert()."
  - "Pages routed to LLM by triage emit a placeholder PageContent (blocks: [], source: 'deterministic', confidence: 0.5, notes: ['llm-routed (deferred to Phase 4)']) so the pipeline composes for Phase 3's deterministic-only path. The placeholder uses source: 'deterministic' so the generated DOCX schema is valid; Phase 4 will replace this with real LLM output and source: 'llm'."
  - "The pua-heavy fixture is hand-crafted raw PDF bytes (~140 lines) rather than pdf-lib-generated, because pdf-lib's StandardFonts.Helvetica is WinAnsi-encoded and refuses to encode PUA codepoints (`WinAnsi cannot encode '' (0xe000)`). The plan offered three alternatives (custom font, pushOperators with explicit CIDs, hand-craft); we chose hand-craft to avoid adding a TrueType font dependency to the repo. The fixture uses a Type-1 font with a ToUnicode CMap remapping ASCII 0x41..0x5A to U+E000..U+E019 so pdfjs surfaces the PUA codepoints."
  - "Showcase fixture sizing is tuned to satisfy three Phase 3 thresholds simultaneously: (a) 16pt rarity < 15% (achieved by adding multiple 12pt body lines on both pages — final ratio 2/22 ≈ 9%), (b) right-aligned line wide enough that its x-center bridges the body cluster to the right edge (column-gap heuristic stays at 1 column), (c) centered and right-aligned lines wide enough that both margins exceed the 2% alignment tolerance. The generator carries an inline comment block documenting these tuning decisions for reviewer audit."

patterns-established:
  - "Internal pipeline barrel without exposure: src/pipeline/run-deterministic.ts exists as a callable orchestrator but no barrel file (src/pipeline/index.ts) and no re-export from src/index.ts. Future internal pipelines should follow the same isolation."
  - "Synthetic fixture validation via inline probe in the generator's <verify> automated block: open the produced PDF via openPdf and assert the structural properties (page count, link annotations) before the fixture is considered shippable."
  - "Hand-crafted PDF fixtures are an acceptable last-resort when pdf-lib's API cannot produce the required pdfjs-surfaced structure. Use a Type-1 font with /ToUnicode CMap, pinned /CreationDate /ModDate, and explicit xref offsets for byte-stability."

requirements-completed: [DET-01, DET-02, DET-03, DET-04, DET-05, DET-06, DET-07, DET-08, DET-09, TRI-01, TRI-02, TRI-03, TRI-04, TRI-05]

metrics:
  duration_sec: 1500
  duration_human: "~25 min"
  tasks_completed: 3
  files_created: 17
  files_modified: 2
  tests_added: 15
  tests_passing: 150
  tests_failing: 0
completed: 2026-05-12
---

# Phase 3 Plan 3: End-to-End Wiring Summary

**Wire `extract → triage → deterministic → generate` into an internal `runDeterministic` pipeline harness and prove SC#1 (clean PDF → faithful DOCX, zero LLM calls) with an integration test against a synthetic multi-page showcase fixture; ship 6 minimal triage-signal fixtures so TRI-02 routing is covered by automated assertion.**

## Performance

- **Duration:** ~25 min (autonomous)
- **Tasks:** 3
- **Commits:** 4 (Task 1 split across two commits — initial fixture + later refinement to satisfy triage thresholds)
- **Files created:** 17 (3 source/test + 7 fixture scripts + 7 fixture PDFs)
- **Files modified:** 2 (`src/extract/raw-page.ts`, `tests/fixtures/pdf/MANIFEST.md`)
- **Tests:** 150 total passing (15 new this plan: 9 SC#1 cases + 6 TRI-02 routing cases), 0 failed
- **Typecheck:** clean (`pnpm typecheck` exits 0)
- **Lint:** Biome clean across the repo (`pnpm exec biome check .` exits 0)
- **`src/index.ts` unchanged vs Phase 3 base:** 0 lines (CONTEXT invariant preserved)
- **pdfjs imports under `src/pipeline/`:** 0

## Accomplishments

- **`runDeterministic(pdfPath, outPath, opts?)`** — internal pipeline orchestrator that opens a PDF, computes doc-wide font stats ONCE (SC#2 invariant), runs `triagePage` per page, dispatches deterministic pages through `buildPage`, emits placeholder PageContent for LLM-routed pages, assembles a DocumentAST, and writes the DOCX via `generateDocx`. Wraps everything in `try { … } finally { await handle.close(); }` so PdfHandle lifecycle is preserved on every error path.
- **`RunDeterministicOptions`** — interface extending `DeterministicOptions` with optional `triage?: TriageOptions` and `logger?: Logger`. The `Logger` is a structural interface; both `pino` and `pino-pretty` satisfy it without us importing the package.
- **SC#1 end-to-end fixture** — `tests/fixtures/pdf/deterministic-showcase.pdf`, a multi-page synthetic PDF tuned to exercise every Phase 3 feature: ≥2 distinct heading sizes (24pt H1, 16pt H2 repeated for SC#2), paragraphs, bold/italic adjacent runs, • bullets, 1./2. ordered list, L/C/R alignment, and one https hyperlink wired through a PDF `/Annot /Link` annotation with a `PDFString.of()`-encoded URI action.
- **SC#1 integration test (`src/pipeline/run-deterministic.test.ts`)** — 9 cases:
  - SC1-01: produces a non-empty DOCX with ZIP signature.
  - SC1-02: emits Heading1 and Heading2 pStyle.
  - SC1-03: emits `<w:b/>` and `<w:i/>` runs.
  - SC1-04: emits `w:val="center"` and `w:val="right"`.
  - SC1-05: emits `<w:numId` (numbering reference).
  - SC1-06: emits `<w:hyperlink ... r:id="…"` resolving through rels to `Target="https://example.com"`.
  - SC1-07: triage routes the clean fixture page 1 to `strategy="deterministic"` with `reasons === []` under default `TRIAGE_DEFAULTS`.
  - SC1-08: buildPage emits `source === "deterministic"` and `confidence ∈ [0.5, 0.95]`.
  - SC1-09 (SC#2): cross-page heading-level consistency — the 16pt section heading on page 1 and the 16pt section heading on page 2 both classify to the same heading level (both H2) when computeDocStats runs ONCE per document.
- **Six triage-signal fixtures + integration test** — under `tests/fixtures/pdf/triage/` with a co-located `src/triage/triage-fixtures.test.ts` that opens each via `openPdf`, calls `triagePage(raw)`, and asserts `strategy === "llm"` with the expected reason. All six route correctly under default `TRIAGE_DEFAULTS`.
- **Extract widening — font flags via `page.commonObjs`** — `src/extract/raw-page.ts` `inferFontFlags` now consults the resolved Font dict from `page.commonObjs` for authoritative `bold` / `italic` booleans (real PS name like `Helvetica-Bold`). pdfjs anonymizes per-item `fontName` to opaque tokens like `g_d0_f1`; without this widening the regex-over-fontFamily heuristic returned false for every pdf-lib StandardFonts.HelveticaBold / HelveticaOblique input. Falls back to the previous regex heuristic when commonObjs has not resolved the font.
- **Extract bug fix — constructPath line ops surface again** — `src/extract/raw-page.ts:243` previously gated line detection on `Array.isArray(minMax)`. pdfjs returns the minMax slot as a `Float32Array`, not a plain `Array`, so the gate was always false and **every** constructPath line op was silently dropped. Replaced with a duck-typed `length`-and-indexable check that accepts both shapes. This unblocks the table-drawing fixture (and any real PDF whose tables use constructPath lines) for the TRI-02 table-drawings signal.

## Task Commits

1. **Task 1 (initial)** — `eda43c0` `feat(03-03): SC#1 showcase fixture generator + commonObjs-resolved font flags`
2. **Task 1 (refinement)** — `a79229f` `feat(03-03): refine SC#1 fixture to route both pages deterministic`
3. **Task 2** — `11eaaeb` `feat(03-03): runDeterministic pipeline + SC#1 end-to-end integration test`
4. **Task 3** — `142e381` `feat(03-03): six triage-signal fixtures + integration test (CONTEXT lock)`

Task 1 is split into two commits because the initial fixture's content tripped two triage signals (multi-column and scanned) and the heading-size rarity threshold filtered out 16pt — the second commit re-tuned the fixture against the deterministic backbone's actual thresholds (documented in the regenerated generator's inline comment block).

## Decisions Made

See frontmatter `key-decisions`. The non-trivial calls:

1. **Hand-craft the pua-heavy fixture rather than embed a TrueType font.** pdf-lib's StandardFonts.Helvetica is WinAnsi-encoded and throws on PUA codepoints. The plan offered three workarounds; hand-crafting a minimal PDF with a /ToUnicode CMap was the only license-clean option that did not add a font dep. The generator emits ~140 bytes of raw PDF including a Type-1 font with a CMap remapping ASCII `A`..`Z` to U+E000..U+E019, an `/Info` dict with pinned `/CreationDate /ModDate`, and explicit xref offsets for byte stability.
2. **Tuning the showcase fixture against three thresholds at once.** The deterministic backbone has rules (16pt rarity < 15%, alignment tolerance 2% of pageWidth, column-gap 10% of pageWidth) that interact when the fixture's content is small. The final fixture has ~22 text items on page 1 and 6 on page 2 with deliberately varied widths so the x-center histogram is dense across the middle of the page and the column heuristic stays at 1. The generator's docstring records this tuning so future maintainers do not "simplify" the fixture into one that re-trips a signal.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] Bold/italic detection missing for clean pdf-lib StandardFonts inputs**

- **Found during:** Task 1 fixture probing — `RawTextItem.bold` was `false` for `Helvetica-Bold` content, `RawTextItem.italic` was `false` for `Helvetica-Oblique`.
- **Root cause:** Phase 2's `inferFontFlags` regex examined the per-item `fontName` (anonymized by pdfjs to `g_d0_fN`) and `textContent.styles[fontName].fontFamily` (which pdf-lib emits as the generic `sans-serif`). Neither carries the `bold` / `italic` substrings.
- **Fix:** Widen `inferFontFlags` to consult `page.commonObjs.get(fontName)` first — pdfjs's resolved Font dict carries authoritative `bold`, `italic`, and `name` (real PS name) fields. Restructured `extractRawPage` so `getOperatorList()` is awaited BEFORE flag inference (so `commonObjs` is populated). Fallback to the regex heuristic when the font has not been materialized.
- **Files modified:** `src/extract/raw-page.ts`
- **Verification:** Manual probe + new SC1-03 assertion (`<w:b/>` and `<w:i/>` present in produced DOCX). All 135 pre-existing tests still pass; the 49 deterministic-backbone tests are unaffected.
- **Committed in:** `eda43c0` (Task 1 commit).

**2. [Rule 1 - Bug] constructPath line ops silently dropped due to Float32Array vs Array mismatch**

- **Found during:** Task 3 — `table-drawing.pdf` routed to deterministic with 0 drawing ops despite drawing 4H + 3V lines. Direct probe of `getOperatorList()` confirmed 7 `constructPath` ops were emitted.
- **Root cause:** `src/extract/raw-page.ts:243` gated line detection on `Array.isArray(a[2])`. pdfjs returns the third argument as a `Float32Array`, so the guard was always false and every constructPath line op was silently skipped.
- **Fix:** Replaced the `Array.isArray` guard with a duck-typed `length`-and-numerically-indexable check that accepts both `Array` and `Float32Array`.
- **Files modified:** `src/extract/raw-page.ts`
- **Verification:** `table-drawing.pdf` now routes to LLM with `reasons: ["table-drawings detected"]`; all 6 triage-fixtures tests pass; full suite still green.
- **Committed in:** `142e381` (Task 3 commit).

**3. [Rule 1 - Bug] Link annotation URI written as PDF name token, not literal string**

- **Found during:** Task 1 fixture probing — `p1.linkAnnotations` was empty despite the fixture writing an `/A /URI` action. pdfjs surfaced `unsafeUrl: "/https://example.com"` (with leading slash); the URL parser rejected it.
- **Root cause:** pdf-lib's `ctx.obj({ URI: "https://example.com" })` serialized the URI as a PDF name token `/https://example.com` rather than a literal string `(https://example.com)`. The leading `/` corrupts the URL.
- **Fix:** Wrap the URI value in `PDFString.of("https://example.com")` so pdf-lib writes a literal PDF string.
- **Files modified:** `tests/fixtures/pdf-scripts/make-deterministic-showcase.ts` (in the initial Task 1 commit; the fix landed in the same commit as the discovery).
- **Verification:** `p1.linkAnnotations` now contains `{ url: "https://example.com/" }`. SC1-06 (hyperlink with resolvable rels target) passes.
- **Committed in:** `eda43c0`.

---

**Total deviations:** 3 auto-fixed (1 Rule 2 missing critical, 2 Rule 1 bugs). All three are extract-module correctness fixes — they make Phase 2's `RawPage` shape faithful to the underlying PDF structure for the pdf-lib-generated and hand-crafted fixtures this plan ships. No scope creep, no architectural change.

## Issues Encountered

- **Fixture tuning loop.** The initial showcase fixture tripped two triage signals (multi-column at gap=140pt, scanned at items=3) AND filtered out 16pt as a heading size (3/18 = 16.7% > 15% rarity). Took two iterations of `pnpm tsx … && pnpm tsx _probe.mts` to widen the body content, add a "bridge" line whose x-center bridges the gap, and widen the right-aligned line so its center moves toward the body cluster. The generator's docstring now records these constraints so reviewers can audit and future maintainers do not regress.
- **pdf-lib's StandardFonts cannot encode PUA.** Confirmed by `WinAnsi cannot encode "" (0xe000)`. The plan flagged this; the chosen workaround (hand-craft) added ~80 lines to one fixture generator but avoids a font dependency.
- **Float32Array vs Array silently broke a pdfjs gate.** The constructPath line detector regression had been silently dormant since Plan 03-01 because no Phase 2/3 test had exercised a real constructPath line op (the clean fixture has no drawings). Task 3's table-drawing fixture caught it. Worth a follow-up: add a Phase 2 extract test that asserts `kind:"line"` drawing ops on a tiny line-only fixture so future regressions in `extractRawPage` are caught at the extract module level.

## User Setup Required

None — pure source code + committed binary fixtures. No external services, env vars, or manual configuration.

## Known Stubs

- **LLM-routed page placeholder in `runDeterministic`.** Pages whose triage decision is `"llm"` emit a PageContent with `blocks: []` and `notes: ["llm-routed (deferred to Phase 4)"]`. This is documented in the code and frontmatter; Phase 4 will replace it with a real vision-LLM call. The placeholder uses `source: "deterministic"` so the AST schema validates; Phase 4 will switch this to `source: "llm"` when introducing the real implementation. This is intentional and required by the plan to keep the pipeline running for SC#1 (where the clean showcase fixture routes everything to deterministic anyway).

## Threat Flags

None new. The plan's threat model T-03-07 / T-03-08 / T-03-09 dispositions all hold:

- T-03-07 (DoS via loading all RawPages into memory) — accepted; Phase 2's stress test still gates regression.
- T-03-08 (URL injection via LinkAnnotation) — mitigated upstream in Plan 03-01. The showcase fixture uses a clean `https://example.com` URL; no new surface introduced.
- T-03-09 (info-disclosure in `logger.info` reasons) — accepted; the reasons array carries deterministic triage codes (e.g., "multi-column: 2 columns detected"), no PII.

## Next Phase Readiness

- **Phase 4 (validate)** can drive `runDeterministic` against any single-page PDF, capture the produced DOCX, and run the recall/length-ratio validator against the original raw text. The placeholder PageContent for LLM-routed pages is the seam Phase 4 will replace.
- **Phase 5 (convert)** can either re-export `runDeterministic` under a `ConvertOptions`-wrapped public `convert()` or rewrite it; the internal-only constraint was about NOT exposing the function in Phase 3, not about preventing reuse later.
- **Phase 7 (corpus calibration)** can use the showcase fixture as a regression anchor: the produced DOCX byte-equality + the SC1-* assertions are the canonical "Phase 3 still works" smoke check.

## TDD Gate Compliance

This plan has frontmatter `type: execute` (not `type: tdd`), so the plan-level RED/GREEN/REFACTOR gate sequence does not apply. Per-task TDD discipline was followed for Task 2 (the SC#1 integration test landed alongside the implementation in the same commit, with red-state verified by transient `expect.fail()` not retained). Tasks 1 and 3 are fixture-generation tasks where the "test" is the integration test in Task 2 / the triage-fixtures test in Task 3 itself.

## Self-Check: PASSED

- All 17 created files exist on disk (verified via `ls`).
- All 4 task commits (`eda43c0`, `a79229f`, `11eaaeb`, `142e381`) are reachable from `worktree-agent-a6193ff3c9dfba839` HEAD (`git log --oneline 02d7863..HEAD`).
- `pnpm vitest run` reports 22 files / 150 tests passing.
- `pnpm typecheck` exits 0.
- `pnpm exec biome check .` exits 0 (99 files checked, no fixes applied).
- `grep -c runDeterministic src/index.ts` returns 0 (internal-only invariant preserved).
- `git diff 02d7863 HEAD -- src/index.ts | wc -l` returns 0 (src/index.ts unchanged vs Phase 3 base).
- `grep -rE "from ['\"]pdfjs-dist" src/pipeline/` returns 0 (one-pdfjs-consumer rule preserved).
- SC#1 acceptance regexes all match the produced DOCX (Heading1, Heading2, `<w:b/>`, `<w:i/>`, `w:val="center"`, `w:val="right"`, `<w:numId`, `<w:hyperlink ... r:id=`, rels `Target="https://example.com"`).
- All six triage fixtures route to `strategy="llm"` with the expected reason regex (verified by `src/triage/triage-fixtures.test.ts`).

---
*Phase: 03-deterministic-backbone-triage*
*Plan: 03*
*Completed: 2026-05-12*
