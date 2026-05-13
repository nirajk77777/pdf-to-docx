# Phase 3 Context — Deterministic Backbone + Triage

**Phase:** 03 — Deterministic Backbone + Triage
**Date:** 2026-05-12
**Status:** Context captured; ready for research + planning

---

## Domain

Phase 3 delivers two independent modules and the internal harness that proves the first one works end-to-end:

- **`src/deterministic/`** — document-level font stats (`computeDocStats`) + per-page block builder (line clustering → block grouping → classification → run merging → alignment → hyperlinks → confidence). Produces `PageContent` matching `src/ast/` exactly. Consumes only `RawPage` (no LLM).
- **`src/triage/`** — pure `triagePage(rawPage, options?) → TriageDecision { strategy, reasons[], signals }`. Computes text-count, rotation, column estimate, table-drawing density, image presence, PUA-character ratio. Honors `alwaysLLM` / `noLLM` overrides deterministically.
- **`src/pipeline/runDeterministic.ts`** — internal harness composing `extract → docStats → deterministic(per-page) → generate` end-to-end so SC#1 is provable now. **Not exported from `src/index.ts`.** Phase 5's `convert()` reuses or replaces it.

This phase produces the *first* end-to-end PDF → DOCX path through the package — but with zero LLM calls, and only for pages triage classifies as `"deterministic"`.

---

## Locked Decisions

### Plan decomposition (3 plans, 2 waves)

- **Wave 1 (parallel — no inter-dependency):**
  - `03-01-deterministic-PLAN.md` — `src/deterministic/`: `computeDocStats`, line/block grouping, classification, run merging, alignment, hyperlinks, confidence. Local `DeterministicOptions` bag.
  - `03-02-triage-PLAN.md` — `src/triage/`: pure `triagePage` with signal computation + overrides. Local `TriageOptions` bag.
- **Wave 2:**
  - `03-03-e2e-wiring-PLAN.md` (`depends_on: ["03-01", "03-02"]`) — `src/pipeline/runDeterministic.ts` (internal, not in `src/index.ts`), integration test against a clean single-column PDF fixture proving SC#1, OOXML XPath assertions on the produced DOCX. Updates `src/index.ts` is **not** part of this phase.

Plans 03-01 and 03-02 do not share source files and can land in any order in Wave 1.

**Revision note (2026-05-12):** 03-02 was reassigned to Wave 2 (`depends_on: ["03-01"]`). Triage column estimation consumes `rawPage.pageWidth`, which 03-01 adds to `RawPage` (Task 1, extract surface widening). This is a real type-shape dependency: 03-02 cannot compile against the current `RawPage` shape. The plan's `wave: 2` is correct as-is; this note records the rationale.

### End-to-end wiring scope

- `runDeterministic(pdfPath, outPath, options?)` is **internal**, lives in `src/pipeline/`, and is **not exported** from `src/index.ts` in this phase.
- Phase 5 either (a) wraps it inside `convert()` or (b) inlines its body when adding the LLM branch, triage routing, and validation feedback loop. The harness exists to prove SC#1, not to lock a public API.
- SC#1 is proven by an integration test that calls `runDeterministic` on a clean single-column license-clean fixture PDF and asserts the resulting DOCX's `word/document.xml` contains the expected headings, paragraphs, ordered/unordered lists, runs, alignments, and hyperlinks — using the same OOXML XPath / structural-assertion discipline from Phase 2.

### Heading-level mapping

- **Mapping:** sort `headingSizes` descending; map largest → H1, second → H2, …, sixth → H6. Cap at H6 (AST and generator both already support H1–H6 — verified in `src/ast/schema.ts:20` and `src/generate/render-block.ts:36-41`). Heading sizes beyond the 6th bucket collapse into H6.
- **Consistency invariant:** **strict doc-wide.** `computeDocStats(pages)` runs **once per document**; every block with the same size receives the same H-level on every page. A "Section X" heading on page 2 and a "Section Y" heading on page 50 of identical size are always the same H-level. Matches SC#2 verbatim.
- **Heading-size membership rule** (per `plan.md` / REQUIREMENTS DET-01): a size belongs to `headingSizes` when it is > 1.15× document median size **and** appears in < 15% of text items.

### Confidence model (DET-09)

- Start at **0.95** for every deterministic-classified page.
- **Decrements (coarse 3-bucket — calibrate later):**
  - `-0.10` if `signals.hasImages === true`
  - `-0.10` if drawing-operator density > 10 ops/page
  - `-0.10` if PUA character ratio is in `[1%, 2%]` (note: > 2% routes to LLM via triage; these decrements catch borderline deterministic pages that slipped through)
- **Floor:** **0.5**. The deterministic pipeline must never emit a `PageContent.confidence` below 0.5 — if signals would push it lower, triage should have routed the page to LLM. Surfaced as an assertion in deterministic-side tests.
- **Observability:** confidence lives on `PageContent.confidence` (already in `src/ast/schema.ts:150`). Logged per-page via a pino child logger (`logger.child({ page: n })`) so a deterministic run prints a line per page with `{ page, confidence, signals, reasons[] }`.

### List handling (DET-05)

- **Markers stripped** from the run text. Detected markers are removed and the block emits a `ListBlock` with the appropriate `listStyle`.
- **Unordered markers:** `• ● – * -` (Unicode + ASCII).
- **Ordered markers:** `1.` `1)` `(1)` `a.` `a)` `(a)` `A.` `A)` `i.` `i)` `(i)` `I.` `I)` `(I)`.
- **`listStyle` mapping** onto Phase 2's shared 5-style abstract numbering bank:
  - bullet markers → `bullet`
  - `1.` / `1)` / `(1)` → `decimal`
  - `a.` / `a)` / `(a)` → `lower-alpha`
  - `i.` / `i)` / `(i)` → `lower-roman`
  - `I.` / `I)` / `(I)` → `upper-roman`
  - Upper-alpha (`A.` etc.) collapses to `decimal` in v1 (no upper-alpha abstract definition in the numbering bank; revisit later if real corpora demand it).
- **Flat lists only.** No nested/indented list detection in v1. Pages with visibly nested lists are expected to route to LLM via triage (multi-column / dense / complex layouts). Each detected list item becomes its own `ListBlock` at level 0.
- **Bullet/numbered markers force their own block group** (per DET-04) — already locked.

### Triage signals + thresholds (TRI-01..05)

- **`TriageDecision` shape:** `{ strategy: "deterministic" | "llm", reasons: string[], signals: { textItemCount, hasRotatedText, estimatedColumns, hasTableDrawings, hasImages, puaRatio } }`. Pure function, no I/O.
- **Default thresholds (from plan.md):** `textItemCount < 5` → LLM (scanned); `estimatedColumns >= 2` → LLM; `hasTableDrawings === true` → LLM (≥3 horizontal + ≥2 vertical line segments in a region); `hasImages === true` → LLM; `hasRotatedText === true` → LLM; `puaRatio > 0.02` → LLM.
- **Reasons[]** are human-readable strings logged in the run report (e.g., `"scanned: 3 text items"`, `"multi-column: 2 columns detected"`).
- **Overrides:** `alwaysLLM: true` forces every page to `"llm"` (reasons: `["override:alwaysLLM"]`); `noLLM: true` forces every page to `"deterministic"` (reasons include `"override:noLLM"`; emits a warning when computed signals would otherwise have routed the page to LLM — the warning surfaces in the run report at Phase 5, but the deterministic-side log line records it now).

### Config surface (Phase-3 local option bags)

- `triagePage(rawPage, options?: TriageOptions)` and `runDeterministic(pdfPath, outPath, options?: DeterministicOptions & { triage?: TriageOptions })` accept local option bags with plan.md defaults baked in. Bags include only:
  - `TriageOptions`: threshold knobs (`maxTextItemsForScanned`, `minColumnsForLLM`, `puaRatioThreshold`, etc.), plus `alwaysLLM?: boolean`, `noLLM?: boolean`.
  - `DeterministicOptions`: heading-size factor (default 1.15), heading-size rarity (default 0.15), confidence floor (default 0.5), per-signal decrement (default 0.10) — exposed so Phase 7 corpus measurement can recalibrate.
- Phase 5 composes these into `ConvertOptions` via field nesting (`{ triage: TriageOptions, deterministic: DeterministicOptions, ... }`). **No options-module surface is introduced in this phase** — bags are plain TypeScript types defined alongside their consumers.
- Honors TRI-03 ("thresholds exposed as configurable options") this phase.

### PUA handling note (cross-phase)

- Triage's `puaRatio` signal (TRI-02/03) routes >2% PUA to LLM. The *validation* layer's "skip pages with PUA > 2%" rule is Phase 4. Phase 3 only computes and surfaces the ratio; it does not skip anything.

### Test fixtures

- **New fixture this phase:** at least one license-clean single-column text PDF in `tests/fixtures/pdf/` (US-gov public-domain or arXiv CC-BY, recorded in `MANIFEST.md`) that exercises:
  headings (≥2 distinct sizes), paragraphs, ordered list, unordered list, bold/italic runs, left/right/center alignment, and at least one hyperlink. This is the SC#1 fixture.
- **Triage-only fixtures:** synthetic or harvested examples for each signal (scanned-zero-text, 2-column, table-drawing, image-bearing, rotated-text, PUA-heavy) committed to `tests/fixtures/pdf/triage/` with one-line manifest entries describing which signal each is meant to trip.
- Reuse Phase 2 fixtures where applicable; do not duplicate.

---

## Code Context (from Phase 1 + 2)

- `src/ast/schema.ts` — `PageContent.confidence` (line 150), `HeadingBlock.level` accepts 1–6 (line 20), `ListBlock.listStyle` covers bullet/decimal/lower-alpha/lower-roman/upper-roman.
- `src/generate/render-block.ts:36-41` — `HEADING_BY_LEVEL` already maps levels 1–6 to `HeadingLevel.HEADING_1..6`. No generator changes needed for Phase 3.
- `src/extract/raw-page.ts` — `RawPage` exposes text items (position, font, style, transform, width), drawing operators, `hasImages`, raw text. **This is the only input Phase 3 deterministic + triage consume.**
- `src/extract/index.ts` — `openPdf` returns a handle whose `page(n)` yields `RawPage`. The Phase 2 lifecycle discipline (`page.cleanup()`, `pdfDocument.destroy()`) must be honored by `runDeterministic`.
- `src/generate/index.ts` — `generateDocx(ast, outPath)` is source-blind. `runDeterministic` constructs a `DocumentAST` from per-page `PageContent[]` and calls `generateDocx` once.
- `src/index.ts` — currently exports AST + `openPdf` + `generateDocx` + error classes. **Phase 3 does not modify it.** Deterministic, triage, and the pipeline harness stay internal.
- Typed-error pattern (Phase 2) — if deterministic surfaces any new errors (unlikely, since it's a pure function over `RawPage`), use the same `code` literal pattern. Triage is pure — no errors thrown.
- License: MIT. No AI co-author trailers in commits.
- Test fixtures under `tests/fixtures/pdf/` with `MANIFEST.md` — extend, don't duplicate.

---

## Canonical References (MANDATORY reading for downstream agents)

- `.planning/ROADMAP.md` — Phase 3 boundary, requirements, success criteria
- `.planning/REQUIREMENTS.md` — `DET-01..09`, `TRI-01..05` verbatim
- `.planning/PROJECT.md` — core value (faithfulness), no-agent / no-framework principle
- `plan.md` (project root) — original technical plan; **especially** the triage thresholds, line-clustering tolerances (≈ half line height), 0.3× average char width gap rule, and 1.15× / 15% heading-size criteria
- `CLAUDE.md` (project root) — pdfjs-dist v5 patterns, `docx` numbering bank, faithfulness threshold context, "What NOT to Use" list (no `pdf-parse`, no agent frameworks)
- `src/ast/schema.ts` — exact `PageContent`, `Block`, `TextRun`, `HeadingBlock`, `ListBlock` shapes (the contract deterministic must produce and triage must respect)
- `src/extract/raw-page.ts` — exact `RawPage` shape (the only input)
- `.planning/phases/02-extract-generate-parallel/02-CONTEXT.md` — numbering-bank discipline + source-blindness invariant the generator depends on
- `.planning/phases/02-extract-generate-parallel/02-VERIFICATION.md` (if present) — Phase 2 must-haves confirmation

External docs the researcher should pull in:
- pdfjs-dist v5 — drawing-operator OPS codes (for table-drawing line detection), `TextItem` shape (font name → bold/italic flags), link annotation shape (`PDFPageProxy.getAnnotations()`)
- Unicode PUA block ranges (U+E000–U+F8FF, U+F0000–U+FFFFD, U+100000–U+10FFFD) for `puaRatio` computation
- OOXML reference for the SC#1 XPath assertions (already enumerated in 02-CONTEXT.md canonical refs)

---

## Deferred Ideas (out of scope for Phase 3)

- **Nested / multi-level list detection** — flat lists in v1; nested-layout pages route to LLM via triage. Revisit when corpus measurement shows it matters.
- **Upper-alpha (`A. B. C.`) numbering bank entry** — collapses to decimal in v1; add a 6th abstract numbering definition when real corpora demand it.
- **Public `runDeterministic` export** — internal only this phase; Phase 5 decides whether `convert()` wraps it or inlines it.
- **`src/options/` module with Zod-schema'd `ConvertOptions`** — Phase 5 territory. Phase 3 uses plain TypeScript local option bags.
- **Deterministic table extraction** — explicit project-wide v1 non-goal; tables always route to LLM.
- **Validation layer's PUA-skip rule** — Phase 4 (validator owns it). Phase 3 only computes and surfaces the ratio.
- **Promoting confidence decrements to per-signal weighted model** — coarse 3-bucket now; recalibrate from corpus data in Phase 7.
- **Bidirectional / RTL reading order** — explicit Phase 7 corpus category; not Phase 3 backbone scope.

---

## Open Questions for the Researcher

1. **pdfjs `TextItem` → bold/italic detection.** What's the most reliable way to extract bold/italic flags? Font-name suffix parsing (`-Bold`, `-Italic`, `-BoldItalic`)? pdfjs's `commonObjs` font dictionaries? Spell out the exact field path and a fallback chain.
2. **Drawing-operator codes for table-drawing detection.** Which pdfjs `OPS` constants correspond to horizontal/vertical line draws? How to cluster operator stream segments into "≥3 horizontal + ≥2 vertical line segments in a region" cheaply?
3. **Hyperlink annotation overlap mapping (DET-08).** `PDFPageProxy.getAnnotations()` returns link annotations with `rect` (PDF-space coords). How to intersect those with `TextItem` bounding boxes (which are also in PDF space but Y-flipped)? Provide a minimal working example.
4. **Column-count estimation via x-axis projection.** Confirm a cheap heuristic: project all text-item x-centers, find the largest gap in the histogram, declare 2 columns if the gap exceeds N% of page width. What's a sensible N? (plan.md is silent.)
5. **Average-char-width per line** for the 0.3× space-insertion rule (DET-03). Is `TextItem.width / text.length` reliable, or does pdfjs's `width` not include glyph kerning? Recommend the canonical formula.
6. **Median + heading-size bucketing** efficiency on 200-page docs. Streaming median (P² estimator) or two-pass exact median? Memory/perf trade-off given the existing 5-iteration RSS stress discipline.
7. **PUA ratio computation** — confirm Unicode PUA ranges and how to scan strings cheaply (Array.from + codepoint check vs. regex). Edge: surrogate pair handling.
8. **Rotated-text detection.** `TextItem.transform[1]` and `transform[2]` carry rotation in the affine matrix — what threshold (|sin θ| > ?) reliably flags rotation without false-positives on slightly-tilted glyphs?

---

## Success Criteria (verbatim from ROADMAP.md)

1. A clean single-column text PDF passes through `extract → deterministic → generate` end-to-end and produces a DOCX whose headings, paragraphs, ordered/unordered lists, bold/italic runs, alignments, and hyperlinks faithfully match the source — with zero LLM calls.
2. `computeDocStats(pages)` derives document-wide median font size and a sorted `headingSizes` bucket once per document, and heading levels assigned to blocks are consistent across pages (a "Section X" heading on page 2 is the same H-level as "Section Y" on page 50).
3. `triagePage(rawPage)` is pure and returns `{ strategy, reasons[], signals }` for every page; multi-column, table-drawing, image-bearing, rotated-text, and PUA-garbage pages route to `"llm"` with a human-readable reason recorded; `alwaysLLM: true` and `noLLM: true` overrides take effect deterministically.
4. Per-page deterministic confidence starts at 0.95 and is reduced by unhandled signals; the value is observable in the (pre-orchestration) `PageContent` it emits.
