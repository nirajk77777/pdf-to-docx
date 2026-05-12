---
phase: 03-deterministic-backbone-triage
verified: 2026-05-12T21:00:00Z
status: passed
score: 4/4 roadmap SCs verified (plus 14/14 plan must-haves)
overrides_applied: 0
---

# Phase 3: Deterministic Backbone + Triage — Verification Report

**Phase Goal:** Clean-text PDFs convert end-to-end with no LLM call, and every page has a pure, loggable triage decision that decides whether the LLM branch will be needed.
**Verified:** 2026-05-12T21:00:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (ROADMAP Success Criteria — non-negotiable)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC1 | Clean single-column PDF passes through extract → deterministic → generate end-to-end producing a DOCX with headings, paragraphs, ordered/unordered lists, bold/italic, alignments, hyperlinks — with zero LLM calls. | VERIFIED | `src/pipeline/run-deterministic.test.ts` SC1-01..SC1-08 asserts ZIP signature, `w:val="Heading1"`, `w:val="Heading2"`, `<w:b/>`, `<w:i/>`, `w:val="center"`, `w:val="right"`, `<w:numId`, `<w:hyperlink … r:id=`, rels `Target="https://example.com"`. Fixture `tests/fixtures/pdf/deterministic-showcase.pdf` (4256 bytes) is opened via real `openPdf`; pipeline never imports any LLM SDK (no `@anthropic-ai/sdk` / `openai` / `@google/genai` imports under `src/`). |
| SC2 | `computeDocStats(pages)` derives doc-wide median + `headingSizes` ONCE per document; heading levels consistent across pages. | VERIFIED | `src/deterministic/doc-stats.ts` exports `computeDocStats(pages, opts)`. `src/pipeline/run-deterministic.ts` calls `computeDocStats(rawPages, opts)` exactly once before the per-page map. SC1-09 test opens the multi-page showcase fixture, calls `computeDocStats` once, then classifies the same-fontSize section heading on pages 1 and 2 and asserts identical `level`. Test passes. |
| SC3 | `triagePage(rawPage)` is pure and returns `{ strategy, reasons[], signals }`; multi-column / table-drawings / image / rotated / PUA pages route to `"llm"` with human-readable reasons; `alwaysLLM` / `noLLM` overrides effect deterministically. | VERIFIED | `src/triage/triage-page.ts` exports pure `triagePage`; no I/O, no logging, no module-scope mutation. Override-first precedence: `alwaysLLM` → `["override:alwaysLLM"]`; `noLLM` → `["override:noLLM"]` (+ `"warning:forced-deterministic-with-llm-signals"` when signals would route to LLM). `src/triage/triage-fixtures.test.ts` opens six real PDF fixtures (scanned-zero-text, two-column, table-drawing, image-bearing, rotated-text, pua-heavy) and asserts each routes to `strategy="llm"` with the matching reason regex. All 6 cases pass. |
| SC4 | Per-page deterministic confidence starts at 0.95, reduced by unhandled signals, observable in PageContent. | VERIFIED | `src/deterministic/confidence.ts` exports `computeConfidence` starting 0.95, −0.10 each for `hasImages`, `drawingOpCount > 10`, `puaRatio ∈ [0.01, 0.02]`, clamped to 0.5 floor. `buildPage` calls it and sets `pc.confidence`. SC1-08 asserts `pc.confidence ∈ [0.5, 0.95]` on the real fixture. Unit tests in `confidence.test.ts` exercise each decrement branch. |

**Score:** 4/4 ROADMAP SCs verified.

### Plan-Frontmatter Must-Haves (additive detail)

| # | Truth | Status |
|---|-------|--------|
| 03-01-T1 | `computeDocStats` is pure and returns `{ medianFontSize, headingSizes }`, runs once. | VERIFIED — single call in `run-deterministic.ts`; unit tests in `doc-stats.test.ts`. |
| 03-01-T2 | Heading levels doc-wide consistent. | VERIFIED — SC1-09. |
| 03-01-T3 | Clean pages → PageContent with headings/paragraphs/lists (markers stripped)/bold-italic/alignment/hyperlinks. | VERIFIED — SC1-01..06. |
| 03-01-T4 | No pdfjs import outside `src/extract/`. | VERIFIED — `grep -rE "from ['\"]pdfjs-dist" src/ | grep -v src/extract/pdfjs-loader.ts` returns empty. |
| 03-01-T5 | Confidence 0.95 → 0.5 floor with coarse decay. | VERIFIED — `confidence.ts` + tests. |
| 03-01-T6 | `ListBlock.listStyle` optional + generator routes by it. | VERIFIED — `ListStyleSchema` + `referenceFor(block)` call-site in `render-block.ts`. |
| 03-02-T1 | `triagePage` is pure. | VERIFIED — no console.\* in module; idempotency test in `triage-page.test.ts`. |
| 03-02-T2 | `TriageDecision` shape. | VERIFIED — exported interface; consumed by pipeline. |
| 03-02-T3 | All 6 signal classes route to "llm" with reasons. | VERIFIED — `triage-fixtures.test.ts` covers all 6 with real PDFs. |
| 03-02-T4 | `alwaysLLM` / `noLLM` overrides + warning. | VERIFIED — grep matches `override:alwaysLLM`, `override:noLLM`, `warning:forced-deterministic-with-llm-signals` in `triage-page.ts`; unit tests in `triage-page.test.ts`. |
| 03-02-T5 | No pdfjs import in triage. | VERIFIED — `grep -rE "from ['\"]pdfjs-dist" src/triage/` empty. |
| 03-03-T1 | SC#1 end-to-end on clean PDF, zero LLM calls. | VERIFIED — SC1-01..08 pass against real fixture; no LLM SDK imports in `src/pipeline/`. |
| 03-03-T2 | PdfHandle lifecycle: openPdf → try / finally → handle.close(). | VERIFIED — `run-deterministic.ts` body wrapped in `try { … } finally { await handle.close(); }`. |
| 03-03-T3 | `runDeterministic` NOT exported from `src/index.ts`. | VERIFIED — `grep -c runDeterministic src/index.ts` returns 0 (only a forward-looking comment mentions "deterministic"). |

### Required Artifacts

| Artifact | Status | Details |
|---|---|---|
| `src/deterministic/doc-stats.ts` | VERIFIED | `export function computeDocStats(pages, opts)` present; co-located test passes. |
| `src/deterministic/build-page.ts` | VERIFIED | `export function buildPage(...)` returns PageContent with `source: "deterministic"`. |
| `src/deterministic/{cluster-lines,join-line,group-blocks,classify-block,detect-alignment,thread-hyperlinks,confidence}.ts` | VERIFIED | All present with co-located tests; barrel `index.ts` re-exports `computeDocStats`, `buildPage`, `DETERMINISTIC_DEFAULTS`. |
| `src/deterministic/markers.ts` | VERIFIED | Centralized marker regex bank (consumed by group-blocks + classify-block). Added beyond plan; documented in summary. |
| `src/extract/raw-page.ts` (extended) | VERIFIED | `pageWidth`, `pageHeight`, `linkAnnotations` fields; `DrawingOp` widened to `rect \| line`; `LinkAnnotation` exported. URL filter to http/https present (T-03-01 mitigation). |
| `src/ast/schema.ts` (ListStyle) | VERIFIED | `ListStyleSchema` + optional `listStyle` on ListBlock; back-compat preserved (golden tests still pass). |
| `src/generate/numbering-bank.ts` | VERIFIED | `referenceFor(input: { ordered, listStyle? })` routes by listStyle; render-block.ts call-site updated. |
| `src/triage/*.ts` (8 files) | VERIFIED | `options.ts`, `columns.ts`, `pua.ts`, `table-drawings.ts`, `rotation.ts`, `signals.ts`, `triage-page.ts`, `index.ts` all exist with co-located tests. |
| `src/pipeline/run-deterministic.ts` | VERIFIED | Async function wiring openPdf → computeDocStats → triagePage → buildPage → generateDocx with try/finally cleanup. |
| `tests/fixtures/pdf/deterministic-showcase.pdf` | VERIFIED | 4256 bytes, multi-page (numPages ≥ 2 by SC1-09 design), generated by `make-deterministic-showcase.ts`. |
| `tests/fixtures/pdf/triage/{6 PDFs}.pdf` | VERIFIED | All 6 fixtures present (1234–2574 bytes each); generators committed. |
| `tests/fixtures/pdf/MANIFEST.md` | VERIFIED | Updated with provenance rows per plan. |

### Key Link Verification

| From | To | Status | Details |
|---|---|---|---|
| `src/pipeline/run-deterministic.ts` | extract / triage / deterministic / generate barrels | WIRED | Imports `openPdf` from `../extract/index.js`, `triagePage` from `../triage/index.js`, `buildPage, computeDocStats` from `../deterministic/index.js`, `generateDocx` from `../generate/index.js`. All composed in the body. |
| `run-deterministic.ts` | `PdfHandle.close()` | WIRED | Top-level `try { … } finally { await handle.close(); }`. |
| `src/generate/numbering-bank.ts referenceFor` | `ListBlock.listStyle` | WIRED | `NUMBERING_REFERENCES[input.listStyle]` lookup; `render-block.ts` passes the block. |
| `src/extract/raw-page.ts` | pdfjs `getAnnotations` / `getViewport` | WIRED | Extract module is the sole pdfjs consumer; new calls land inside it. |
| `src/triage/triage-page.ts` | `src/triage/signals.ts` | WIRED | `computeSignals(rawPage, merged)` invoked. |

### Data-Flow Trace (Level 4)

| Artifact | Data Source | Produces Real Data | Status |
|---|---|---|---|
| `runDeterministic` produced DOCX | Real PDF on disk → `openPdf` → live `getRawPage(n)` per page → `buildPage` → `generateDocx` | Yes — SC1-01 asserts non-empty buffer with ZIP signature; SC1-02..06 assert specific OOXML content threading back to the source PDF (heading text, alignment, hyperlink URL). | FLOWING |
| `triagePage` decisions on fixtures | Real triage fixture PDFs → `openPdf` → `triagePage` | Yes — `triage-fixtures.test.ts` asserts each of 6 reasons matches the regex derived from the signal that fixture is built to trip; not hardcoded. | FLOWING |
| SC#2 cross-page consistency | `computeDocStats(rawPages)` over both real pages → `classifyBlock` on each | Yes — SC1-09 reads page 1 and page 2 separately and compares the resulting H-levels for the 16pt heading; would fail if computeDocStats were called per-page. | FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|---|---|---|---|
| Full test suite passes | `pnpm vitest run --reporter=dot` | 22 files / 150 tests passed in 721ms | PASS |
| Typecheck clean | `pnpm tsc --noEmit` | exit 0 | PASS |
| Biome lint clean | `pnpm exec biome check src/` | "Checked 60 files in 33ms. No fixes applied." | PASS |
| pdfjs single-consumer invariant | `grep -rE "from ['\"]pdfjs-dist" src/ \| grep -v src/extract/pdfjs-loader.ts` | empty | PASS |
| Internal-only invariant | `grep "runDeterministic" src/index.ts` | no match (only forward-looking comment mentions "deterministic") | PASS |
| Triage signal coverage | `grep -E "name:" src/triage/triage-fixtures.test.ts` | 6 entries: scanned-zero-text, two-column, table-drawing, image-bearing, rotated-text, pua-heavy | PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|---|---|---|---|---|
| DET-01 | 03-01 | `computeDocStats(pages)` median + headingSizes | SATISFIED | `doc-stats.ts` + tests; called once in pipeline. |
| DET-02 | 03-01 | Line clustering by y-band | SATISFIED | `cluster-lines.ts` + tests. |
| DET-03 | 03-01 | Space insertion at 0.3× avg char width | SATISFIED | `join-line.ts` + tests. |
| DET-04 | 03-01 | Block grouping with marker-forced break | SATISFIED | `group-blocks.ts` + tests; markers in `markers.ts`. |
| DET-05 | 03-01 | Block classification (list/heading/paragraph) | SATISFIED | `classify-block.ts` + tests; SC1-02, SC1-05. |
| DET-06 | 03-01 | Bold/italic run merging | SATISFIED | `join-line.ts` merge-by-style; SC1-03 confirms `<w:b/>` + `<w:i/>` end-to-end. |
| DET-07 | 03-01 | Per-block alignment detection | SATISFIED | `detect-alignment.ts` + tests; SC1-04 confirms center+right end-to-end. |
| DET-08 | 03-01 | Hyperlink threading from link annotations | SATISFIED | `thread-hyperlinks.ts` + tests; SC1-06 confirms `<w:hyperlink>` + rels target end-to-end. |
| DET-09 | 03-01 | Per-page confidence with decay | SATISFIED | `confidence.ts` + tests; SC1-08 asserts range. |
| TRI-01 | 03-02 | Pure triagePage returning TriageDecision | SATISFIED | `triage-page.ts` + tests; purity assertion present. |
| TRI-02 | 03-02 | Six signals computed | SATISFIED | `columns.ts`, `pua.ts`, `table-drawings.ts`, `rotation.ts`, `signals.ts` + `hasImages` from extract; 6 fixture integration tests pass. |
| TRI-03 | 03-02 | Default thresholds match plan + configurable | SATISFIED | `TRIAGE_DEFAULTS` in `options.ts` (5 items, 2 cols, 0.10 gap, 0.02 PUA, 3H/2V); thresholds plumbed through `merged` options. |
| TRI-04 | 03-02 | `alwaysLLM` override | SATISFIED | `override:alwaysLLM` short-circuit in `triage-page.ts`; unit test. |
| TRI-05 | 03-02 | `noLLM` override + warning when signals disagree | SATISFIED | `override:noLLM` + `warning:forced-deterministic-with-llm-signals`; unit test. |

**Coverage:** 14/14 requirements satisfied. No orphans. (REQUIREMENTS.md maps exactly DET-01..09 + TRI-01..05 to Phase 3 — all claimed by 03-01 / 03-02 / 03-03.)

### Anti-Patterns Found

| File | Pattern | Severity | Impact |
|---|---|---|---|
| `src/pipeline/run-deterministic.ts` (LLM-routed branch) | Placeholder PageContent `{ blocks: [], source: "deterministic", confidence: 0.5, notes: ["llm-routed (deferred to Phase 4)"] }` | INFO | Documented "Known Stub" in 03-03 summary. The clean showcase fixture routes everything to deterministic, so this branch is not exercised in SC#1. Phase 4 owns replacement (real LLM call + `source: "llm"`). Not a Phase 3 blocker — explicitly out of scope per ROADMAP Phase 4 boundary. |

No TODO/FIXME comments found in Phase 3 source. No empty implementations. No hardcoded empty data flowing to user-visible output (the LLM-routed placeholder is intentional and the showcase fixture does not exercise it).

### Human Verification Required

None. All four ROADMAP Success Criteria are automated:
- SC#1 is fully proven by `run-deterministic.test.ts` SC1-01..SC1-08 (real PDF → real DOCX with OOXML assertions).
- SC#2 cross-page consistency proven by SC1-09 (assert two same-size headings on different pages get the same H-level).
- SC#3 triage routing proven by `triage-fixtures.test.ts` (six real PDF fixtures → asserted routing reasons).
- SC#4 confidence range asserted by SC1-08 on real fixture output.

The phase ships internal-only code (no public API surface) — Phase 5 owns the external `convert()` UAT moment.

### Gaps Summary

None.

---

_Verified: 2026-05-12T21:00:00Z_
_Verifier: Claude (gsd-verifier)_
