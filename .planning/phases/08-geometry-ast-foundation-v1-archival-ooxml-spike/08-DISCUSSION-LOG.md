# Phase 8: Geometry-AST Foundation + V1 Archival + OOXML Spike - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-13
**Phase:** 8-geometry-ast-foundation-v1-archival-ooxml-spike
**Areas discussed:** Coordinate system, TextFrame granularity, OOXML spike scope & pass criteria, V1 archival mechanism

---

## Coordinate system in the AST

### Q1 — Coordinate system

| Option | Description | Selected |
|--------|-------------|----------|
| PDF points, bottom-left origin | Natural pdfjs output. Generator does y-flip + EMU conversion. | ✓ |
| PDF points, top-left origin | Y-flip happens at extraction. Loses 1:1 fidelity with pdfjs debugging. | |
| DOCX EMUs, top-left origin | AST already in Word units. Huge integers, not human-readable. | |

**User's choice:** PDF points, bottom-left origin.
**Notes:** Keeps Word-specific math isolated to the generator. AST stays debuggable next to pdfjs output.

### Q2 — Z-order representation

| Option | Description | Selected |
|--------|-------------|----------|
| Array order = z-order | regions[0] painted first, regions[last] on top. Background at index 0 by convention. | ✓ |
| Explicit `z: number` field | Each region carries its z-index. More flexible but adds sorting work. | |
| Layered groups | background[]/content[]/overlay[] arrays. Rigidifies categories. | |

**User's choice:** Array order = z-order.
**Notes:** Simple invariant. Page-background `RasterRegion` (GAST-05) lives at `regions[0]`.

### Q3 — PositionedRun baseline coords

| Option | Description | Selected |
|--------|-------------|----------|
| Relative to TextFrame top-left | Run baseline offset within frame. Matches OOXML `<w:framePr>` nesting. | ✓ |
| Absolute on the page | Easier to produce from pdfjs (every glyph has page-space coords). | |

**User's choice:** Relative to the TextFrame's box.
**Notes:** Frame can be moved/cloned without rewriting every run.

---

## TextFrame granularity

### Q1 — Frame unit

| Option | Description | Selected |
|--------|-------------|----------|
| One frame per visible text block | Paragraph/heading/cell/caption. ~10–50 frames per page. | ✓ |
| One frame per visible line | 200–500 frames per page. Bloats DOCX. | |
| One frame per glyph cluster | Smallest unit, 1000s per page. Almost certainly wrong. | |

**User's choice:** One TextFrame per visible text block.
**Notes:** Extraction (Phase 9) clusters glyphs by proximity + baseline + font/size continuity.

### Q2 — Line break representation

| Option | Description | Selected |
|--------|-------------|----------|
| Each PositionedRun is one line | New baseline.y starts a new run. Style changes mid-line split runs sharing baseline.y. | ✓ |
| Explicit `lineBreak` marker between style-span runs | Closer to Word's flowed paragraphs. | |
| Implicit by baseline.y delta | Minimal schema; pushes interpretation onto every consumer. | |

**User's choice:** One run per line max; mid-line style changes split into multiple runs sharing baseline.y.
**Notes:** Line breaks are positional, not semantic — fits the visual-fidelity goal.

### Q3 — Font reference

| Option | Description | Selected |
|--------|-------------|----------|
| `fontRef: string` ID into `DocumentGeometry.embeddedFonts` | SSOT for font bytes/fsType/canEmbed. Matches OOXML fontTable.xml. | ✓ |
| Inline font name + bytes per run | Wildly redundant. | |
| `fontRef: string` (PostScript name); bytes resolved at generation | Couples generator to a separate registry. | |

**User's choice:** `fontRef: string` ID into `DocumentGeometry.embeddedFonts`.

---

## OOXML spike scope & pass criteria

### Q1 — Spike fixture

| Option | Description | Selected |
|--------|-------------|----------|
| Single text frame at fixed (x,y,w,h) with embedded font | Smallest spike that tests positioning + font embedding + Word opens. | ✓ |
| Multi-region page (frame + image + raster background) | Tests overlay/z-order too. Wastes time if simple case fails. | |
| Two pages: simple + multi-region | Double effort; only worth if simple case is expected to pass. | |

**User's choice:** Single text frame at fixed (x, y, w, h) with embedded font.
**Notes:** One page, 2–3 lines of text, one license-clean TTF.

### Q2 — Pass criteria

| Option | Description | Selected |
|--------|-------------|----------|
| Word opens + ±2pt position + embedded font visibly applied | Three hard gates, all manual. Matches Phase 11 SC#1 tolerance. | ✓ |
| Word opens + frame is positioned (no exact tolerance) | Looser bar; risks discovering at Phase 11 that positioning drifts. | |
| Word opens + maintainer judgment | Avoids ±2pt measurement; punts the precision question. | |

**User's choice:** All three hard gates required.
**Notes:** Any fail → switch to raw OOXML + jszip.

### Q3 — Artifact location

| Option | Description | Selected |
|--------|-------------|----------|
| `.planning/decisions/8-DGEN-LIB/` (co-located) | Decision doc + `sample.docx` + `verification.png` in one folder. | ✓ |
| Sample under `fixtures/spikes/`, screenshot in `.planning/decisions/` | Sample reusable as fixture later; cross-refs. | |
| Everything under `.planning/phases/08-…/spike/` | Harder to discover after phase archive. | |

**User's choice:** Co-located under `.planning/decisions/8-DGEN-LIB/`.

---

## V1 archival mechanism

### Q1 — Archive how

| Option | Description | Selected |
|--------|-------------|----------|
| Move to `src/_v1-archive/`, exclude from build + exports | Preserves code; doesn't compile or ship. | ✓ |
| Move to `src/_v1-archive/` and keep compiling | Compile-time safety; adds bundle risk. | |
| Delete; rely on git history | Cleanest tree; less discoverable. | |

**User's choice:** Move to `src/_v1-archive/`, exclude from build + exports.
**Notes:** Excluded from tsconfig, tsdown, exports map, biome, vitest.

### Q2 — CLI/convert.ts behavior during Phases 8–12

| Option | Description | Selected |
|--------|-------------|----------|
| Stub throwing "v2 in progress, see ROADMAP" | Honest; prevents shipping broken behavior; preserves types. | ✓ |
| Keep v1 working until Phase 13 | Requires v1-archive to keep compiling (conflicts with Q1). | |
| Delete convert.ts and cli.ts; rebuild in Phase 13 | Package surface vanishes temporarily. | |

**User's choice:** Typed stub that throws "pdf-to-docx v2 is in progress" with a ROADMAP pointer.

### Q3 — V1 tests

| Option | Description | Selected |
|--------|-------------|----------|
| Move v1 tests under `src/_v1-archive/`; vitest excludes the archive | Tests follow their code; CI skips them. | ✓ |
| Delete v1 tests outright | Cleanest CI; v1 revival harder. | |
| Keep v1 tests running against archived code | Forces archive to compile; contradicts Q1. | |

**User's choice:** Move v1 tests under `src/_v1-archive/` alongside their code; vitest excludes the archive.

---

## Claude's Discretion

- Exact file layout inside `src/geometry/` (one schema file vs split per region type).
- TypeScript naming for internal helpers.
- Whether `FontAsset.bytes` is bare `Uint8Array` or `{ format, bytes }` (planner should match Phase 10's expected output).
- How the LCD JSON-Schema constraints interact with the `Region` discriminated union — researcher to recheck for Phase 12 readiness.
- The specific license-clean TTF shipped with the spike sample.
- Whether the spike test code lives under `.planning/decisions/8-DGEN-LIB/` or a temporary `scripts/spike/`.

## Deferred Ideas

- Per-region debug overlay tool (renders `DocumentGeometry` as bounding boxes over the source PDF). Useful in Phase 9 once real geometry exists; not Phase 8.
- LCD JSON-Schema transformer for `Region` (analogous to Phase 4's transformer for `ImageBlock`). Belongs to Phase 12.
- `PositionedRun.advanceWidth` consumer pattern — defined here, used by Phase 11.
