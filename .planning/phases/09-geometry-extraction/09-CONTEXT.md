# Phase 9: Geometry Extraction - Context

**Gathered:** 2026-05-13
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase delivers one thing: `extractGeometry(input) → DocumentGeometry` — a deterministic, pdfjs-only function that opens a digital-native PDF and produces the v2 geometry-AST, including:

- `TextFrame`s clustered from per-glyph extraction (GEXT-01, GEXT-02)
- `ImageRegion`s for natively-embedded raster images (GEXT-03)
- `RasterRegion`s for vector-operator clusters rendered at 200 DPI (GEXT-04)
- A page-background `RasterRegion` at z-order 0 when a non-white full-page fill exists (GEXT-05)
- A typed `PdfEncryptedError` on encrypted input (GEXT-06)
- Stable RSS across a 5-iteration 200-page stress test (GEXT-07)

Not in this phase: real font program extraction (Phase 10 — Phase 9 only emits FontAsset metadata entries that Phase 10 backfills with bytes/fsType), DOCX generation (Phase 11), LLM region recovery (Phase 12), full-page-image fallback wiring or public `convert()` API (Phase 13).

</domain>

<decisions>
## Implementation Decisions

### Glyph → TextFrame clustering (GEXT-01, GEXT-02)

- **D-01:** **Clustering algorithm is a two-step line-then-block heuristic.**
  - Step 1 (line): group glyphs into lines by shared baseline.y within ±0.5pt.
  - Step 2 (block): group consecutive lines into a `TextFrame` when **all** of: left edges agree within ±2pt, vertical gap < 1.5× the line's font size (line-height proxy), and font/size are continuous across the lines. Any one break opens a new TextFrame.
  - Rationale: handles multi-column papers (different left edges → distinct frames), captions (vertical-gap break), and headers (size break) without per-PDF tuning. Hits the ±2pt SC#1 because frame bboxes are derived from member glyphs, not heuristic-rounded.
- **D-02:** **Tolerances are hard-coded constants in `src/geometry/extract/cluster.ts`** — `BASELINE_TOL = 0.5` (pt), `LEFT_EDGE_TOL = 2.0` (pt), `LINE_GAP_MULTIPLIER = 1.5` (× font size). Calibrate against the test corpus during execution; never exposed as public `ExtractOptions`. Reason: fewer surfaces to support, easier to evolve. If a real downstream user later asks for knobs, that's a separate phase.
- **D-03:** **Run granularity follows D-05 strictly:** new `PositionedRun` on any change of `{fontRef, fontSize, bold, italic, color}` within a line; runs share `baseline.y`. Matches Word/OOXML per-run style. Researcher must confirm pdfjs exposes bold/italic/color per-glyph (not just per-font-name); if pdfjs only surfaces the font name (e.g., `Arial-Bold`), the planner infers bold/italic from the postscript name and notes the limitation.

### Vector + image extraction (GEXT-03, GEXT-04, GEXT-05)

- **D-04:** **Vector clustering = bbox-overlap union-find** over pdfjs's `getOperatorList()` output. For each drawing op (`fill`, `stroke`, `paintImageXObject`, etc.), compute its on-page bbox using the active CTM; union-find groups by bbox intersection or proximity ≤ 1pt; each connected component becomes one `RasterRegion`. Rasterize that component's bbox at 200 DPI by rendering a clipped sub-canvas via `pdfjs.render()` with a viewport restricted to the bbox.
- **D-05:** **Image-region split policy:**
  - **Native `ImageRegion`** (preserve original bytes + `mimeType`) when pdfjs exposes a clean PNG or JPEG stream with no SMask, no ImageMask, a resolvable colorspace, and a supported encoding. Smallest DOCX, original quality.
  - **`RasterRegion`** (re-rendered to PNG at 200 DPI) for everything else: SMask/soft-mask composites, ImageMask, indexed-color requiring palette resolution, JBIG2, JPX, unsupported colorspaces. Researcher must enumerate exactly which pdfjs image-stream shapes fall in which bucket so the planner can write a complete switch.
- **D-06:** **Page-background `RasterRegion` (GEXT-05) emits only when** a non-white fill op in the operator list covers ≥ 95% of the page bbox (or a full-page image fill paints the whole page). When detected, render the fill alone via clipped `pdfjs.render()` and place it at `regions[0]` per Phase 8 D-02. Blank/white pages get no background region — saves DPI work and DOCX bytes. Don't conflate this with general fill detection (that's GEXT-04's job).

### fontRef + Phase 10 handshake (GEXT-01 ↔ FONT-01..06)

- **D-07:** **Phase 9 emits metadata-only `FontAsset` entries** in `DocumentGeometry.embeddedFonts`. One entry per unique pdfjs font reference encountered, populated with `id`, `postscriptName`, `family`, `weight`, `italic`. `bytes` and `format` are omitted; `canEmbed` defaults to `false`. Phase 10 mutates these entries in place to add `bytes`, `format`, and a final `canEmbed` based on real fsType. Lets Phase 9's `DocumentGeometry` round-trip through Zod today without dangling fontRefs.
- **D-08:** **`FontAsset.id` is a deterministic hash** = first 8 hex chars of `sha256(${postscriptName}|${family}|${weight}|${italic})`. Stable across runs, stable across the Phase 9 ↔ Phase 10 boundary, and independent of first-seen page so re-extracting a single page in isolation produces the same ids. Researcher should verify the resulting `embeddedFonts.length` matches the pdfjs "unique fonts referenced" count on a representative fixture.

### API shape + memory + errors (GEXT-06, GEXT-07)

- **D-09:** **Public API: `extractGeometry(input: string | Uint8Array): Promise<DocumentGeometry>`.** Internal implementation iterates pages one at a time, calling `page.cleanup()` between pages and `doc.cleanup()`/`doc.destroy()` at the end, but accumulates `PageGeometry` into the final `DocumentGeometry` for the caller. Streaming is an implementation detail; the public consumer story stays simple and matches what Phase 11/12/13 expect.
- **D-10:** **Memory discipline for GEXT-07:** per-page `await page.cleanup()` after extraction; the rendered canvas for vector/background regions is released immediately after its PNG bytes are captured; image bytes are stored once per `ImageRegion` (no per-page-copy). The 5-iteration RSS stress test on a 200-page PDF is part of phase verification — researcher should propose the measurement harness (e.g., `process.memoryUsage().rss` between runs, with `global.gc()` if `--expose-gc` is acceptable).
- **D-11:** **Typed error surface is minimal:** define `PdfEncryptedError extends Error` in `src/geometry/errors.ts`. Catch pdfjs's `PasswordException` at the document-open call site and re-throw as `PdfEncryptedError`. All other failures (corrupt PDF, unsupported version, decoder error) bubble pdfjs errors as-is in v2 — Phase 13 will wrap them in the full-page-image fallback path. No speculative error classes added now.
- **D-12:** **Render-mode 3 (invisible OCR text) is dropped** — these glyphs sit behind a scanned image and re-emitting them would duplicate text Phase 12's vision LLM will produce. Rotated runs (non-zero rotation in the glyph transform) are still emitted with `baseline` at the rotated origin, but the v2 schema has no `rotation` field so rotated text will be slightly off in Phase 11. Recorded as a known v2 limitation; the test corpus (CORP2) avoids heavy rotated cases.

### Claude's Discretion

- Internal module layout under `src/geometry/extract/` (one file vs split: `cluster.ts`, `vector.ts`, `image.ts`, `fonts.ts`, `background.ts`, `errors.ts`, `index.ts` is a reasonable starting point — planner picks final shape).
- Exact pdfjs viewport / `CanvasFactory` wiring (reuse the v1 `_v1-archive/` factory pattern if the original is still applicable; otherwise minor adaptation).
- Whether the bbox-overlap union-find runs incrementally as ops are consumed or as a second pass over a collected op-list — pick whichever is more memory-friendly given GEXT-07.
- Whether `PdfEncryptedError` carries the original `PasswordException` as `cause` (recommended) and exact message phrasing.
- Whether vector clustering exposes a private "merge near-touching clusters within Npt" knob; default 1pt is the locked starting point.
- Calibration constants in D-02 may be adjusted during execution if the test corpus reveals false-splits/false-merges, but only against fixtures — no per-PDF tuning.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase requirements & roadmap
- `.planning/REQUIREMENTS.md` §GEXT-01..07 — per-glyph extraction, clustering, image/vector/background, encrypted error, RSS stress test.
- `.planning/REQUIREMENTS.md` §FONT-01..06 — Phase 10's contract; Phase 9 must produce FontAsset metadata Phase 10 can backfill.
- `.planning/ROADMAP.md` — Phase 9 success criteria (1–4), dependency from Phase 8, dependency into Phases 10/11.

### Phase 8 (geometry-AST foundation) — directly load-bearing
- `.planning/phases/08-geometry-ast-foundation-v1-archival-ooxml-spike/08-CONTEXT.md` — D-01..D-13 lock the AST shape Phase 9 produces. D-01 (coordinate system), D-02 (array-order = z-order), D-03 (PositionedRun.baseline relative-to-frame), D-04 (one TextFrame per visible block), D-05 (one PositionedRun per line, style splits), D-06 (fontRef as foreign key) are inputs to Phase 9.
- `src/geometry/schema.ts` — the live Zod schema. Note: `schema.ts` header comment says "top-left origin"; Phase 8 CONTEXT D-01 text said "bottom-left." The schema wins. Extractor normalizes pdfjs's native bottom-left to top-left at the glyph-positioning step. Confirm this with the researcher before writing the clusterer.
- `src/geometry/types.ts`, `src/geometry/index.ts` — the `assertNever` helper and the public re-export surface.
- `.planning/decisions/8-DGEN-LIB/8-DGEN-LIB.md` — locks the Phase 11 generator path (raw OOXML + jszip per recent commits). Informs whether absolute-positioned text frames will tolerate Phase 9's bbox accuracy.

### Project-level lockdowns
- `.planning/PROJECT.md` — Core Value (visual fidelity + editability jointly non-negotiable), Constraints (pdfjs-dist v5 legacy build, `@napi-rs/canvas`, Node ≥22.12), Key Decisions.
- `CLAUDE.md` (project root) — tech stack version pins; `pdfjs-dist@^5.7.284` + `@napi-rs/canvas@^1.0.0` + `zod@^4.4.x`.
- `.planning/STATE.md` Phase 1 decisions — `tsdown fixedExtension: false`, dual exports map, `z.toJSONSchema(..., { unrepresentable: "any" })` for `z.instanceof(Uint8Array)`. Phase 9 inherits all of these; no new tooling additions.

### Prior phase context (v1 — useful as code archaeology, not as architecture)
- `src/_v1-archive/deterministic/` — v1's pdfjs extraction code, archived. Pattern reuse for `pdfjs-dist/legacy` import, `CanvasFactory` setup, and `page.cleanup()` discipline is fair game; semantic outputs are not.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- **`src/geometry/schema.ts` + `types.ts`** — Phase 9 produces values that pass through these Zod parsers. The schema is the consumer contract; treat it as immutable in Phase 9.
- **`src/geometry/index.ts` exhaustiveness pattern (`assertNever`)** — Phase 9 won't add Region variants, but switches over `Region["kind"]` inside the extractor (e.g., a debug printer or test helper) should use it.
- **`src/_v1-archive/deterministic/` (and adjacent)** — v1 already did pdfjs document open, page iteration, and `@napi-rs/canvas` `CanvasFactory` wiring. The mechanics (legacy build path, worker disable, factory shape) port over directly; the semantic-AST output does not.
- **`tsdown.config.ts`, `tsconfig.json`, `biome.json`, `vitest.config.ts`** — all already wired for v2. Phase 9 just adds source files under `src/geometry/extract/`; no tooling changes.

### Established Patterns

- **Zod 4 SSOT + `z.toJSONSchema(..., { unrepresentable: "any" })`** — the workaround for `z.instanceof(Uint8Array)` applies to `ImageRegion.bytes`, `RasterRegion.bytes`, `PageImage.bytes`, and `FontAsset.bytes`. Phase 9 produces real `Uint8Array` instances; the LCD JSON Schema transformer for LLM tool-use comes in Phase 12.
- **Discriminated union via `kind: "..."`** — Phase 9 produces only `kind: "text" | "image" | "raster"`. `kind: "page-image"` is reserved for Phase 13 fallback. Don't emit `page-image` from extraction.
- **Per-page `page.cleanup()` + final `doc.destroy()`** — established v1 discipline; mandatory here for GEXT-07.

### Integration Points

- **Public package surface (`src/index.ts`)** — Phase 9 re-exports `extractGeometry` and `PdfEncryptedError`. Geometry-AST types are already exported by Phase 8.
- **`src/convert.ts`, `src/cli.ts`** — remain stubs per Phase 8 D-12. Phase 9 does **not** wire extraction into `convert()`; Phase 13 does that. Phase 9 ships extraction as a directly-importable function for downstream phase composition and for the verification harness.

</code_context>

<specifics>
## Specific Ideas

- Visual fidelity is gated by the ±2pt tolerance on TextFrame bboxes against the source PDF. The line-then-block heuristic (D-01) is the single highest-leverage piece of code in this phase: get it wrong on multi-column papers and SC#1 fails before Phase 11 even runs.
- Phase 9 output must be the same shape an LLM region (Phase 12) and a fallback (Phase 13) would produce — generator (Phase 11) is source-blind per DGEN-07. Keep extraction outputs free of any "producer hint" sidecar data.
- The 200-page stress test (GEXT-07) is not a "later" item. It's part of phase verification and the page-streaming discipline must be in place from the first commit, not retrofitted.
- `_v1-archive` is read-only reference. Do not re-import from it; if a v1 helper is needed, copy the relevant lines into `src/geometry/extract/`.

</specifics>

<deferred>
## Deferred Ideas

- **Per-region debug overlay tool** — render a `DocumentGeometry` as colored bounding boxes on the source PDF for visual debugging. Mentioned in Phase 8 CONTEXT; still deferred. Phase 9 is the natural moment to add this as a maintainer-only script under `scripts/` if it accelerates clustering tuning, but not required.
- **Public `ClusteringOptions`** — exposing baseline/left-edge/line-gap tolerances. Held back per D-02; reintroduce only if a real downstream consumer hits a PDF the corpus didn't anticipate.
- **`rotation` field on `PositionedRun`** — would let Phase 11 render rotated text faithfully. Out of scope per D-12; revisit if the corpus needs it.
- **AsyncIterable streaming API** — `extractGeometryStream()` returning `AsyncIterable<PageGeometry>`. Held back per D-09; revisit if downstream consumers need to process 1000+ page PDFs without holding the whole AST in memory.
- **Full error taxonomy** (`PdfCorruptError`, `PdfUnsupportedVersionError`, `ImageDecodeError`) — speculative until Phase 13's fallback wiring informs what callers actually want to catch. Held back per D-11.
- **Render-mode 3 (invisible OCR) preservation** — could in principle be merged with Phase 12 LLM output. Currently dropped per D-12; revisit only if a real PDF in the corpus needs it.

</deferred>

---

*Phase: 9 - Geometry Extraction*
*Context gathered: 2026-05-13*
