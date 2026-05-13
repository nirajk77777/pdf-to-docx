# Roadmap — pdf-to-docx v2.0 (Visual-Fidelity Rewrite)

**Granularity:** standard (7 phases)
**Mode:** yolo
**Last updated:** 2026-05-13

This roadmap supersedes the v1 roadmap entirely. v1 phases 1–6 shipped; phase 7 (npm publish) was not completed before the v2 pivot. v1 phase numbers (1–7) are retained for history; v2 starts at **Phase 8** so the timeline is continuous.

**Dependency shape:** geometry-AST + v1 archival + OOXML spike (Phase 8) must land before extraction (9), font embedding (10), or DOCX gen (11). LLM region pipeline (12) layers on top of extraction. Fallback + public API (13) ties everything together. Corpus + release (14) is last because release notes require a stable pipeline.

## Phases

- [ ] **Phase 8: Geometry-AST Foundation + V1 Archival + OOXML Spike** — Freeze the geometry-AST as the shared contract, archive the v1 semantic pipeline, and spike whether dolanmiu/docx can emit absolute-positioned text frames at the required fidelity (otherwise switch to raw OOXML emission).
- [ ] **Phase 9: Geometry Extraction** — Per-glyph positions, font metrics, glyph clustering into text frames, embedded raster image extraction, vector-region rasterization. Deterministic, pdfjs-only.
- [ ] **Phase 10: Font Extraction & Embedding** — Extract embedded font programs from the PDF, honor `fsType` no-embed flags, subset, embed into `word/fonts/` + `fontTable.xml`. Substitute when forbidden and report the substitution.
- [ ] **Phase 11: DOCX Generation v2** — AST-only generator that walks `DocumentGeometry` and emits text frames, anchored images/rasters, page-image fallback. Page geometry matches source exactly. Either via dolanmiu/docx or raw OOXML — decision from Phase 8.
- [ ] **Phase 12: LLM Region Pipeline (Anthropic + OpenAI)** — Region triage that decides which regions need LLM help; vision-LLM OCR for scanned pages and ambiguous clusters; two providers behind the `BaseChatModel` contract; bounded concurrency.
- [ ] **Phase 13: Fallback Path + Public API (`convert()` + CLI)** — Full-page-image fallback when reconstruction fails; new `convert()` signature; CLI rewritten on top of v2; v1 hybrid routing removed from `src/convert.ts`.
- [ ] **Phase 14: Test Corpus + Quality Notes + v2.0.0 Release** — License-clean visual-fidelity corpus, README rewrite with side-by-side screenshots, CHANGELOG for the v1→v2 break, npm publish at v2.0.0.

## Phase Details

### Phase 8: Geometry-AST Foundation + V1 Archival + OOXML Spike
**Goal**: A stable geometry-AST exists, v1 semantic code is archived out of the live tree, and we know whether to use dolanmiu/docx or raw OOXML for absolute-positioned text frames.
**Depends on**: Nothing (first v2 phase)
**Requirements**: GAST-01..07, V1A-01..04, DGEN-01
**Plans:** 3 plans
Plans:
- [x] 08-01-PLAN.md — Geometry-AST Zod schema (src/geometry/ with schema.ts, types.ts, index.ts, tests)
- [x] 08-02-PLAN.md — V1 Archival (move v1 pipeline to src/_v1-archive/, stubs, tooling exclusions)
- [x] 08-03-PLAN.md — DGEN-01 spike (dolanmiu vs raw OOXML text-frame decision + artifact)
**Success Criteria** (what must be TRUE):
  1. `src/geometry/` exports `PageGeometry`, `Region` (discriminated union of `TextFrame | ImageRegion | RasterRegion | PageImage`), `DocumentGeometry`, and `FontAsset` with shapes specified in REQUIREMENTS.md GAST-01..07 — and TypeScript's exhaustiveness check fires on `Region` switches when a new variant is added.
  2. A single Zod v4 schema mirrors the geometry-AST and is the SSOT from which TypeScript types and the LLM tool-use JSON Schema are derived (`z.toJSONSchema`).
  3. `src/_v1-archive/` contains the old `ast/`, `deterministic/`, `triage/`, `validate/`, `llm/map-to-page.ts`, `llm/system-prompt.ts`, and v1 fixtures; `src/index.ts` no longer exports any of these; the package builds and tests pass with the archive in place.
  4. A spike artifact (`.planning/decisions/8-DGEN-LIB.md`) records whether dolanmiu/docx can emit a Word-readable text frame with absolute positioning at a fixed `(x, y, w, h)` in PDF points, with the verification screenshot attached and the lib-choice decision locked.

### Phase 9: Geometry Extraction
**Goal**: A real PDF in, a `DocumentGeometry` out with text frames, image regions, and raster regions placed at PDF coordinates — pdfjs-only, no LLM, no Word.
**Depends on**: Phase 8
**Requirements**: GEXT-01..07
**Success Criteria** (what must be TRUE):
  1. `extractGeometry(pdfPath)` opens a digital-native PDF and emits per-page `PageGeometry` with text frames whose `(x, y, w, h)` boxes correspond visually (within ±2pt) to the source layout.
  2. Embedded raster images appear as `ImageRegion`s with the correct placement transform; the byte payload is decoded PNG/JPEG ready for DOCX embedding.
  3. Vector drawing operators are clustered by bounding-box overlap and rasterized at 200 DPI into `RasterRegion`s at their bounding boxes — charts, callout boxes, logos, page backgrounds all appear as raster regions.
  4. Encrypted PDFs surface `PdfEncryptedError`; a 5-iteration RSS stress test on a 200-page PDF shows memory within 20% across runs.
**Plans:** 9 plans
Plans:
- [ ] 09-01-PLAN.md — Wave 0: fixtures + invariant helpers + stress-test body + probe + stub test files
- [ ] 09-02-PLAN.md — pdfjs-loader + errors + rasterize (port from v1-archive; add clipped rasterizeRegion)
- [ ] 09-03-PLAN.md — glyph extraction + line-then-block clusterer (GEXT-01, GEXT-02)
- [ ] 09-04-PLAN.md — vector CTM walker + bbox union-find rasterized at 200 DPI (GEXT-04)
- [ ] 09-05-PLAN.md — image D-05 classifier: native ImageRegion vs RasterRegion fallback (GEXT-03)
- [ ] 09-06-PLAN.md — page-background ≥95% coverage detector (GEXT-05)
- [ ] 09-07-PLAN.md — font metadata aggregator + deterministic sha256 id (D-07, D-08)
- [ ] 09-08-PLAN.md — extractGeometry composer + public re-exports
- [ ] 09-09-PLAN.md — GEXT-07 200-page RSS stress harness execution


### Phase 10: Font Extraction & Embedding
**Goal**: Fonts used by the PDF appear in the generated DOCX as actual embedded font files, except where the PDF marks them as no-embed.
**Depends on**: Phase 8 (needs `FontAsset` shape)
**Requirements**: FONT-01..06
**Success Criteria** (what must be TRUE):
  1. `extractFonts(pdfDoc)` returns a `FontAsset[]` with embedded font program bytes (CFF / TrueType / OpenType) per unique font referenced anywhere in the document.
  2. Each `FontAsset` carries its `fsType` (or Type1/CFF equivalent) and a boolean `canEmbed`; fonts with `canEmbed = false` are recorded as substitution candidates and not embedded.
  3. The generator (stub for now, real in Phase 11) writes embeddable fonts to `word/fonts/*.ttf` and registers them in `word/fontTable.xml`, producing a DOCX that opens in Word with the embedded fonts visibly applied.
  4. Font subsetting reduces embedded buffer size to glyphs actually used; substitution decisions are surfaced in the run report.

### Phase 11: DOCX Generation v2
**Goal**: Given a `DocumentGeometry`, produce a DOCX that opens in Word with text frames at absolute positions, images/rasters anchored, and page geometry matching the source.
**Depends on**: Phase 8 (geometry-AST + lib decision), Phase 9 (real geometry to render), Phase 10 (embedded fonts ready)
**Requirements**: DGEN-02..07
**Success Criteria** (what must be TRUE):
  1. Given the `DocumentGeometry` produced in Phase 9 from a multi-column branded report fixture, `generateDocx(geom, out)` writes a DOCX that, opened in Word, places every text frame within ±2pt of the source PDF coordinates.
  2. `ImageRegion`s and `RasterRegion`s appear as anchored Word pictures at their source positions; image bytes are stored once in `word/media/` and deduplicated when the same image appears multiple times.
  3. A `PageImage` region produces a full-page anchored picture with no text frames on that page.
  4. Page width/height/margins in the DOCX exactly match the source PDF's page geometry.
  5. The generator is source-blind — identical `DocumentGeometry` inputs produce byte-equal DOCX outputs regardless of how the geometry was produced (deterministic vs LLM-OCR).

### Phase 12: LLM Region Pipeline (Anthropic + OpenAI)
**Goal**: Pages and regions that deterministic extraction can't handle (scanned pages, ambiguous clusters) get LLM intervention with bounded concurrency, producing geometry-AST regions that drop into the generator.
**Depends on**: Phase 9 (deterministic geometry), Phase 11 (generator to consume the regions)
**Requirements**: LREG-01..07
**Success Criteria** (what must be TRUE):
  1. A pure region-triage function decides which regions on a page need LLM intervention (scanned-no-text-layer, unparseable encoding, ambiguous clustering) and emits an LLM-task list per page.
  2. Vision-LLM OCR via Anthropic (`ChatAnthropic`) or OpenAI (`ChatOpenAI`) on a scanned page returns Zod-valid `TextFrame[]` with per-line `(text, x, y, w, h, font-hint, size-hint)`; these merge into `DocumentGeometry` and the generator from Phase 11 renders them indistinguishably from deterministic frames.
  3. LLM calls run under bounded concurrency via `p-limit` (configurable, default 4); rate-limit retries use LangChain's `maxRetries`.
  4. Invalid LLM output (Zod-parse failure or geometry-AST schema violation) triggers the full-page-image fallback for that page rather than failing the conversion; the failure reason is surfaced in the run report.

### Phase 13: Fallback Path + Public API (`convert()` + CLI)
**Goal**: The full pipeline runs end-to-end under one `convert()` call with a fallback escape hatch, and the CLI consumes the same code path.
**Depends on**: Phase 11 (generator), Phase 12 (LLM regions)
**Requirements**: FB-01..03, API2-01..04
**Success Criteria** (what must be TRUE):
  1. When a page can't be reconstructed (LLM-OCR failed, geometry degenerate), `convert()` emits a `PageImage` region with the rasterized page; the page appears in the DOCX as a full-page picture and the conversion completes successfully with the page flagged in the run report.
  2. `convert(input, output, options)` is the single public entry point; `mode: 'semantic'` is rejected at the type level; `ConvertOptions` covers provider/model/apiKey/concurrency/fallback-policy/signal as specified in API2-02.
  3. `pdf-to-docx` CLI binary runs `convert()` and prints a `RunReport` JSON to stdout; existing `src/cli.ts` is rewritten on top of the v2 pipeline with v1 routing removed.
  4. Visual smoke check on the IIED Working Paper fixture (the original visual-fidelity failure case) shows the v2 output is recognizably the same document at a glance.

### Phase 14: Test Corpus + Quality Notes + v2.0.0 Release
**Goal**: A license-clean visual-fidelity corpus exists, the README pitches v2 with side-by-side screenshots, and the package ships to npm at v2.0.0.
**Depends on**: Phase 13 (stable pipeline to evaluate)
**Requirements**: CORP2-01..03, DIST2-01..04
**Success Criteria** (what must be TRUE):
  1. `fixtures/v2/` contains ≥10 license-clean PDFs covering the categories in CORP2-01, each with a `notes.md` describing the visual challenges and expected gotchas.
  2. The README has a "Before & After" section with side-by-side screenshots of source PDF and v2 output for at least 3 fixture documents, plus an honest statement of where fidelity is best vs. degraded.
  3. The CI matrix (Linux + macOS + Windows × Node 22 + Node 24) runs build + unit tests green; no visual-validation step in CI.
  4. The package publishes to npm as `pdf-to-docx@2.0.0` (breaking major) with a CHANGELOG documenting the v1→v2 break, `publint` clean, `@arethetypeswrong/cli` clean, dual ESM+CJS.

---

## Coverage Check

Every v2 REQ-ID maps to exactly one phase:

- GAST-01..07 → Phase 8
- V1A-01..04 → Phase 8
- DGEN-01 (spike) → Phase 8
- GEXT-01..07 → Phase 9
- FONT-01..06 → Phase 10
- DGEN-02..07 → Phase 11
- LREG-01..07 → Phase 12
- FB-01..03 → Phase 13
- API2-01..04 → Phase 13
- CORP2-01..03 → Phase 14
- DIST2-01..04 → Phase 14

100% coverage; no orphan requirements.
