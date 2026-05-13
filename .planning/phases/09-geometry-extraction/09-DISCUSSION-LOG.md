# Phase 9: Geometry Extraction - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-13
**Phase:** 9-geometry-extraction
**Areas discussed:** Glyph→TextFrame clustering, Vector + image extraction rules, fontRef + Phase 10 handshake, Memory + API shape + errors

---

## Glyph → TextFrame clustering

### Q1: Primary cluster-splitter

| Option | Description | Selected |
|--------|-------------|----------|
| Line-then-block heuristic | Group glyphs into lines by baseline.y (±0.5pt); group lines into frames by left-edge agreement (±2pt) + vertical-gap < 1.5×line-height + font/size continuity | ✓ |
| Baseline + font/size only | Cluster purely by baseline alignment and font/size continuity; ignore left-edge | |
| pdfjs textContent.items as-is | Treat each pdfjs textContent item as a candidate frame and merge by bbox overlap only | |
| Defer to researcher | Researcher surveys pdfjs/PDF-extraction prior art | |

**User's choice:** Line-then-block heuristic
**Notes:** Captured as D-01. Handles multi-column papers, captions, and headers without per-PDF tuning. Researcher should still verify the heuristic against the test corpus during execution.

### Q2: Tolerance configurability

| Option | Description | Selected |
|--------|-------------|----------|
| Hard-coded constants | Bake values in src/geometry/extract/cluster.ts; no public knobs in v2 | ✓ |
| Configurable via ExtractOptions | Expose tolerances in a public ClusteringOptions object | |
| Hard-coded but documented in an ADR | Constants in code; ADR documents values + how to override locally | |

**User's choice:** Hard-coded constants
**Notes:** Captured as D-02. No public knobs in v2 — reintroduce only on a concrete user request.

### Q3: Run granularity (style splitting)

| Option | Description | Selected |
|--------|-------------|----------|
| Split on font/size/bold/italic/color change | Any of {fontRef, fontSize, bold, italic, color} change mid-line opens a new run sharing baseline.y | ✓ |
| Split on font/size only | Only fontRef/fontSize splits; bold/italic/color inferred per-run from dominant value | |
| Defer to researcher | Researcher verifies what pdfjs actually exposes per-glyph | |

**User's choice:** Split on font/size/bold/italic/color change
**Notes:** Captured as D-03. Researcher must confirm pdfjs exposes bold/italic/color per-glyph; if only the font name is available, planner infers bold/italic from the PostScript name.

---

## Vector + image extraction rules

### Q4: Vector clustering algorithm

| Option | Description | Selected |
|--------|-------------|----------|
| Bbox-overlap union-find | Compute each op's bbox from operator-list entry; union-find groups by bbox intersection or ≤1pt proximity; rasterize each component at 200 DPI | ✓ |
| Per-operator-stream-segment | One cluster per q…Q save/restore block | |
| Whole-page rasterization | Any vector content → rasterize entire page minus text frames as one big RasterRegion | |
| Defer to researcher | Researcher surveys pdfjs getOperatorList() shape | |

**User's choice:** Bbox-overlap union-find
**Notes:** Captured as D-04.

### Q5: Page-background detection (GEXT-05)

| Option | Description | Selected |
|--------|-------------|----------|
| Only when non-white fill covers ≥95% of page | Inspect operator list for full-page non-default fill; render only that fill | ✓ |
| Always emit a page-background RasterRegion | Render every page's background unconditionally at 200 DPI | |
| Detect any non-default fill anywhere on page | Includes large colored callouts as backgrounds; risks overlapping GEXT-04 | |

**User's choice:** Only when non-white fill covers ≥95% of page
**Notes:** Captured as D-06.

### Q6: Image handling (GEXT-03)

| Option | Description | Selected |
|--------|-------------|----------|
| ImageRegion for clean PNG/JPEG; RasterRegion for tricky encodings | Native bytes for clean streams; pdfjs-rendered PNG for SMask/ImageMask/indexed/JBIG2/JPX/unsupported colorspaces | ✓ |
| Always render via pdfjs to PNG, always RasterRegion | Skip native-stream optimization; every image becomes RasterRegion | |
| Defer to researcher | Catalog pdfjs's getOperatorList() image surface first | |

**User's choice:** ImageRegion for clean PNG/JPEG; RasterRegion for tricky encodings
**Notes:** Captured as D-05. Researcher should enumerate exactly which pdfjs image-stream shapes fall in which bucket.

---

## fontRef + Phase 10 handshake

### Q7: What does Phase 9 put in embeddedFonts?

| Option | Description | Selected |
|--------|-------------|----------|
| Metadata-only FontAsset entries; Phase 10 backfills bytes | id, postscriptName, family, weight, italic; bytes/format omitted; canEmbed=false until Phase 10 | ✓ |
| Leave embeddedFonts=[]; dangling fontRef strings until Phase 10 | Cleaner separation, but breaks the fontRef→embeddedFonts.id invariant | |
| Phase 9 also extracts font bytes — collapse Phase 10 into Phase 9 | Pulls font-program extraction up; expands Phase 9 scope past ROADMAP boundary | |

**User's choice:** Metadata-only FontAsset entries; Phase 10 backfills bytes
**Notes:** Captured as D-07. Lets Phase 9 round-trip through Zod today.

### Q8: FontAsset.id generation

| Option | Description | Selected |
|--------|-------------|----------|
| Hash of postscriptName + family + weight + italic | First 8 hex chars of sha256; stable across runs and Phase 9↔10 boundary | ✓ |
| Raw postscriptName as id | Human-readable; unsafe due to subset prefixes and weird chars | |
| pdfjs internal font key (loadedName) | Free, but not stable across documents | |

**User's choice:** Hash of postscriptName + family + weight + italic
**Notes:** Captured as D-08.

---

## Memory + API shape + errors

### Q9: API shape

| Option | Description | Selected |
|--------|-------------|----------|
| Single Promise<DocumentGeometry> with internal page streaming | Public API stays simple; per-page cleanup is implementation detail | ✓ |
| AsyncIterable<PageGeometry> + collect() helper | Streaming all the way to consumers | |
| Both — export streaming primitive + convenience wrapper | Doubles public surface from day one | |

**User's choice:** Single Promise<DocumentGeometry> with internal page streaming
**Notes:** Captured as D-09 and D-10.

### Q10: Typed errors

| Option | Description | Selected |
|--------|-------------|----------|
| Only PdfEncryptedError; everything else propagates raw | Minimal surface; Phase 13 will wrap other failures in fallback | ✓ |
| Enumerate full error taxonomy now | PdfEncryptedError + PdfCorruptError + PdfUnsupportedVersionError + ImageDecodeError | |
| Single PdfExtractionError union with code discriminator | One class with code: 'encrypted' | 'corrupt' | ... | |

**User's choice:** Only PdfEncryptedError; everything else propagates raw
**Notes:** Captured as D-11.

### Q11: Rotated and invisible-render-mode text

| Option | Description | Selected |
|--------|-------------|----------|
| Drop render-mode-3 invisible text; treat rotated runs as known limitation | Skip RM-3 glyphs; emit rotated runs at rotated origin; record limitation in CONTEXT/ADR | ✓ |
| Keep RM-3 text, extend schema with rotation field | Full fidelity; mutates Phase 8 schema and costs SPEC update | |
| Defer to researcher — see what the corpus actually contains | Decide based on real corpus prevalence | |

**User's choice:** Drop render-mode-3 invisible text; treat rotated runs as known limitation
**Notes:** Captured as D-12. v2 corpus avoids heavy rotated cases.

---

## Claude's Discretion

- Internal module layout under `src/geometry/extract/`
- Exact pdfjs viewport / CanvasFactory wiring (reuse v1-archive pattern where applicable)
- Bbox-overlap union-find: incremental vs second-pass implementation
- Whether `PdfEncryptedError` carries the original `PasswordException` as `cause`
- Vector-cluster near-merge threshold (default 1pt is the locked starting point)
- Calibration of D-02 constants against the test corpus during execution (no per-PDF tuning)

## Deferred Ideas

- Per-region debug overlay tool (maintainer script)
- Public ClusteringOptions
- `rotation` field on PositionedRun
- AsyncIterable streaming API (`extractGeometryStream()`)
- Full error taxonomy
- Render-mode 3 (invisible OCR) preservation
