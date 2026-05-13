# Requirements — pdf-to-docx v2.0 (Visual-Fidelity Rewrite)

**Milestone:** v2.0 — Visual-Fidelity Rewrite
**Last updated:** 2026-05-13
**Status:** Active

Each requirement is atomic, user-centric where applicable, and testable. v2 introduces new categories (GAST, GEXT, FONT, DGEN, LREG, FB, V1A, API2, DIST2, CORP2) because the scope is a clean break from v1.

---

## v2 Requirements

### Geometry AST (GAST)

- [ ] **GAST-01**: A `PageGeometry` type represents a single page as `{ width, height, regions: Region[] }` where each region carries absolute coordinates `(x, y, w, h)` in PDF points and a discriminated union over `TextFrame | ImageRegion | RasterRegion | PageImage`.
- [ ] **GAST-02**: A `TextFrame` region carries an ordered list of `PositionedRun` entries (text, font-ref, size, color, bold/italic, baseline x/y, advance width).
- [ ] **GAST-03**: An `ImageRegion` carries the bytes of an embedded raster image with its placement box.
- [ ] **GAST-04**: A `RasterRegion` carries bytes produced by rasterizing a vector cluster (paths, shapes, charts, backgrounds) with its placement box.
- [ ] **GAST-05**: A `PageImage` region is the full-page fallback — a single PNG covering the whole page when reconstruction failed.
- [ ] **GAST-06**: A single Zod schema is the source of truth; TypeScript types are `z.infer`-derived and the JSON Schema for LLM tool-use is generated from it.
- [ ] **GAST-07**: A `DocumentGeometry` is `{ pages: PageGeometry[], embeddedFonts: FontAsset[], metadata: DocMeta }` — the only contract between extraction and generation.

### V1 Archival (V1A)

- [ ] **V1A-01**: `src/ast/` (flow Block/TextRun/PageContent) is moved to `src/_v1-archive/` and excluded from the public package exports.
- [ ] **V1A-02**: `src/deterministic/`, `src/triage/`, `src/validate/`, `src/llm/map-to-page.ts`, `src/llm/system-prompt.ts`, and v1-specific test fixtures are archived under `src/_v1-archive/`.
- [ ] **V1A-03**: `src/convert.ts` and `src/cli.ts` are reduced to a thin shim that imports the new v2 pipeline; the v1 hybrid routing is removed.
- [ ] **V1A-04**: README and JSDoc references to the v1 semantic pipeline are removed; the v1 archive is documented as "preserved for reference, not exported."

### Geometry Extraction (GEXT)

- [ ] **GEXT-01**: Per-glyph positions and font metrics are extracted from each page using `pdfjs-dist` operator-list + `getTextContent` with `disableCombineTextItems: true`; output preserves baseline (x, y), advance width, and font reference per glyph.
- [ ] **GEXT-02**: Glyphs are clustered into text frames by proximity, baseline alignment, and font/size continuity — producing one `TextFrame` per visible block of running text in the source.
- [ ] **GEXT-03**: Embedded raster images are extracted with their placement transform and decoded to PNG bytes.
- [ ] **GEXT-04**: Vector drawing operator clusters (paths, shapes, charts, backgrounds) are detected by bounding-box overlap; each cluster is rasterized at 200 DPI into a `RasterRegion` placed at its bounding box.
- [ ] **GEXT-05**: Page background color / fill, when present, is captured as a full-page `RasterRegion` placed at z-order 0.
- [ ] **GEXT-06**: Encrypted PDFs surface a typed error (`PdfEncryptedError`), not silent zero pages.
- [ ] **GEXT-07**: A 5-iteration RSS stress test on a 200-page PDF shows memory within 20% across runs (extraction cleanup discipline).

### Font Extraction & Embedding (FONT)

- [ ] **FONT-01**: For each font referenced on any page, the embedded font program is extracted from the PDF (CFF, TrueType, OpenType) into a buffer suitable for DOCX embedding.
- [ ] **FONT-02**: The font's `fsType` flag (or equivalent for CFF/Type1) is read; if the flag forbids embedding, the font is **not** embedded — a substitution decision is recorded instead.
- [ ] **FONT-03**: Embeddable fonts are written into the DOCX as `word/fonts/*.ttf` parts and registered in `word/fontTable.xml` so Word renders the document with those exact fonts.
- [ ] **FONT-04**: When a font cannot be embedded, the best local match is selected (by family, weight, italic, monospace flag) and the substitution is recorded in the run report.
- [ ] **FONT-05**: Font subsetting reduces embedded font size to only glyphs actually used in the document.
- [ ] **FONT-06**: The run report lists every embedded font, every substituted font, and the reason for substitution.

### DOCX Generation v2 (DGEN)

- [ ] **DGEN-01**: A spike in Phase 1 determines whether `docx` (dolanmiu) can emit absolute-positioned text frames with the required fidelity; if not, the project switches to raw OOXML emission via a hand-rolled emitter + `jszip`. The decision is recorded in `.planning/decisions/` and Constraints in PROJECT.md updated accordingly.
- [ ] **DGEN-02**: `generateDocx(documentGeometry, outputPath)` writes a valid DOCX where each `TextFrame` is rendered as a Word text-frame anchored to a paragraph with absolute positioning (`<w:framePr>` or `<wp:anchor>`) at the source coordinates.
- [ ] **DGEN-03**: Each `ImageRegion` and `RasterRegion` is embedded as a Word picture (`<w:drawing>` / `<wp:anchor>`) at its absolute position; image bytes are stored once in `word/media/` and deduplicated when reused.
- [ ] **DGEN-04**: A `PageImage` fallback region produces a full-page anchored picture with no text frames on that page.
- [ ] **DGEN-05**: Document page geometry (page width/height, margins) matches the source PDF's exactly so frames land where intended.
- [ ] **DGEN-06**: The generated DOCX opens correctly in Microsoft Word (desktop) and Word Online — verified manually on a fixture corpus.
- [ ] **DGEN-07**: The generator never branches on which region producer (deterministic vs LLM-OCR) produced a region — identical `DocumentGeometry` inputs produce byte-equal DOCX outputs.

### LLM Region Pipeline (LREG)

- [ ] **LREG-01**: Per-page, a deterministic triage decides which regions (if any) need LLM intervention: scanned page (no text layer), region with unparseable encoding, region with ambiguous clustering (overlapping text frames, PUA-glyph runs).
- [ ] **LREG-02**: For scanned pages, the page PNG is sent to a vision LLM with a tool-use schema that returns per-line `(text, x, y, w, h, font-hint, size-hint)` and these become `TextFrame` regions.
- [ ] **LREG-03**: For ambiguous clusters, the affected region image is sent with a narrower prompt asking the LLM to confirm the text content and re-emit positioned runs; geometry coordinates come from deterministic extraction, not from the LLM.
- [ ] **LREG-04**: LLM output is Zod-validated against the geometry-AST schema before being merged into `DocumentGeometry`; invalid output triggers the full-page-image fallback for that page.
- [ ] **LREG-05**: Two providers ship day-1: Anthropic (`@langchain/anthropic`) and OpenAI (`@langchain/openai`). Both use `.bindTools()` for forced structured output.
- [ ] **LREG-06**: LLM calls run under bounded concurrency via `p-limit` (configurable, default 4).
- [ ] **LREG-07**: The run report records per-page LLM invocation count, total tokens (when surfaced by LangChain), and the reason each LLM call was triggered.

### Fallback Path (FB)

- [ ] **FB-01**: When per-region extraction can't reconstruct a page (LLM-OCR also failed, or geometry is too degenerate), the full page is rasterized at 200 DPI and emitted as a single `PageImage` region.
- [ ] **FB-02**: A page that falls back is flagged in the run report as `fallback: 'page-image'` with the reason.
- [ ] **FB-03**: The fallback path never fails the whole conversion — it always produces a usable (visually-faithful, non-editable) page.

### Public API (API2)

- [ ] **API2-01**: A single `convert(input, output, options)` function is exported from the package root; signature: `convert(pdfPath: string | Buffer, docxPath: string, options?: ConvertOptions): Promise<RunReport>`.
- [ ] **API2-02**: `ConvertOptions` accepts at minimum: LLM provider selection, model name, API key, concurrency, fallback policy, and a `signal` for cancellation. v1's `mode: 'semantic' | 'visual'` is **not** part of the API — only visual is supported.
- [ ] **API2-03**: Typed geometry-AST types (`PageGeometry`, `Region`, etc.) are exported for downstream consumers who want to inspect the intermediate representation.
- [ ] **API2-04**: A `pdf-to-docx` CLI binary accepts `pdf-to-docx input.pdf output.docx [--provider …] [--model …] [--concurrency N] [--no-fallback]` and produces the same `RunReport` to stdout as JSON.

### Distribution (DIST2)

- [ ] **DIST2-01**: Package is published to npm as `pdf-to-docx` at v2.0.0 — a **breaking** major release; CHANGELOG documents the v1→v2 break.
- [ ] **DIST2-02**: Dual ESM + CJS publish via tsdown; `publint` and `@arethetypeswrong/cli` gate the release.
- [ ] **DIST2-03**: CI matrix (Linux + macOS + Windows × Node 22 + Node 24) runs build + unit tests on every PR. No visual validation in CI (manual only).
- [ ] **DIST2-04**: README is rewritten for v2 — opening example shows a side-by-side screenshot of source PDF and resulting DOCX as the value pitch.

### Test Corpus (CORP2)

- [ ] **CORP2-01**: A license-clean test corpus of at least 10 PDFs covers: clean digital-native single column, multi-column academic paper, branded report with vector logo + colored callout box, scanned image-only document, dense-table page, page with charts/figures, page with embedded raster photos, page with custom embedded fonts, page with no-embed-flagged fonts, page with overlapping text frames.
- [ ] **CORP2-02**: Each fixture has a `notes.md` describing what visual challenges it exercises, so manual validation has a checklist per fixture.
- [ ] **CORP2-03**: The corpus is committed to the repo and is the canonical set the maintainer uses for screenshot-diff validation before releases.

---

## Future Requirements (deferred)

- **Native Word table rendering** — currently tables are positioned text frames; converting to `<w:tbl>` would help table-editing UX in Word but is large scope.
- **Editable DrawingML for simple shapes** — keep rasterization for v2; revisit if users complain about non-editable charts.
- **OMML equation rendering** — same rationale as v1; defer.
- **Automated visual validation** — only revisit if a contributor offers a clean LibreOffice-based or Word-based validator that doesn't fight the runtime-zero-binaries constraint.
- **Google / Gemini LLM provider** — defer to post-v2.
- **HTTP service mode** — out of scope for the library; downstream concern.

---

## Out of Scope (explicit exclusions, v2)

- **v1 semantic / flow-AST pipeline** — replaced wholesale; no mode flag preserves it.
- **Automated visual validation in CI** — manual validation only.
- **Text reflow on edit** — text frames are absolutely positioned by design.
- **Native `<w:tbl>` tables** — text frames carry table content.
- **Tesseract / dedicated OCR** — vision LLM is the OCR path.
- **DrawingML translation of vectors** — rasterize instead.
- **Multi-page LLM calls** — one page (or one region) per call.
- **Hosted service / SaaS** — open-source library/CLI only.

---

## Traceability

| REQ-ID | Phase |
|---|---|
| GAST-01..07 | Phase 8 |
| V1A-01..04 | Phase 8 |
| GEXT-01..07 | Phase 9 |
| FONT-01..06 | Phase 10 |
| DGEN-01 (spike) | Phase 8 |
| DGEN-02..07 | Phase 11 |
| LREG-01..07 | Phase 12 |
| FB-01..03 | Phase 13 |
| API2-01..04 | Phase 13 |
| DIST2-01..04 | Phase 14 |
| CORP2-01..03 | Phase 14 |
