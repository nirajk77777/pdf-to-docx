# Phase 9: Geometry Extraction - Research

**Researched:** 2026-05-13
**Domain:** pdfjs-dist v5 (legacy build, Node) — per-glyph text extraction, operator-list walking, image-stream classification, clipped rasterization, memory discipline
**Confidence:** HIGH on the v1-archived mechanics (pdfjs loader, CanvasFactory wiring, PasswordException detection, page.cleanup discipline); MEDIUM on per-glyph color extraction and image-stream shape enumeration (pdfjs internals not formally documented — verified via Mozilla source / community write-ups, requires calibration during execution).

## Summary

The mechanical scaffolding for Phase 9 already exists in `src/_v1-archive/extract/` and ports over verbatim: legacy-build import, `disableWorker: true`, defensive `Uint8Array` copy, `PasswordException`-by-name detection, `page.cleanup()` / `doc.destroy()` discipline, and the `pdfDocument.canvasFactory` shape for raster output. The new work in Phase 9 is the **semantic layer above pdfjs**: a line-then-block clusterer over per-glyph items, a CTM-tracking operator-list walker that produces bbox-overlap union-find clusters, an image-stream classifier (D-05 switch) that decides native-pass-through vs re-render, a clipped sub-region rasterizer, and a deterministic FontAsset emitter.

The two highest-risk unknowns are **per-glyph color** (pdfjs's `getTextContent` does not surface fill color; you must either correlate to the operator-list's `setFillRGBColor`/`setFillCMYKColor`/`setFillGray` events during a synchronous walk, or accept that color is omitted in v2 — recommended fallback) and the **exact set of pdfjs image-stream shapes** that should route to native `ImageRegion` vs re-rendered `RasterRegion` (D-05). These are flagged with `[ASSUMED]` claims that must be verified empirically against the test corpus during execution.

**Primary recommendation:** Port the v1-archived pdfjs scaffolding into a new `src/geometry/extract/` tree; introduce `cluster.ts` (line-then-block), `vector.ts` (CTM walker + union-find), `image.ts` (D-05 classifier), `background.ts` (≥95% coverage detection), `fonts.ts` (deterministic FontAsset emit), `rasterize.ts` (clipped sub-region render at 200 DPI), `errors.ts` (`PdfEncryptedError`), and `index.ts` (`extractGeometry`). Use `pdf-lib` (already a devDep) to author small synthetic PDF fixtures and a generated 200-page PDF for the GEXT-07 stress test.

## User Constraints (from CONTEXT.md)

### Locked Decisions

**Glyph → TextFrame clustering (GEXT-01, GEXT-02):**
- **D-01** Clustering = two-step line-then-block heuristic. Line: shared baseline.y ±0.5pt. Block: left edges agree ±2pt **AND** vertical gap < 1.5× line font-size **AND** font/size continuous. Any break → new TextFrame.
- **D-02** Tolerances are hard-coded constants in `src/geometry/extract/cluster.ts`: `BASELINE_TOL = 0.5`, `LEFT_EDGE_TOL = 2.0`, `LINE_GAP_MULTIPLIER = 1.5`. Calibrate against corpus; not exposed via `ExtractOptions`.
- **D-03** `PositionedRun` splits on any change of `{fontRef, fontSize, bold, italic, color}` within a line. Runs share `baseline.y`.

**Vector + image extraction (GEXT-03, GEXT-04, GEXT-05):**
- **D-04** Vector clustering = bbox-overlap union-find over `getOperatorList()`; ≤1pt proximity merges. Rasterize at 200 DPI via clipped `pdfjs.render()`.
- **D-05** Native `ImageRegion` only when stream is clean PNG/JPEG with no SMask, no ImageMask, resolvable colorspace, supported encoding. Everything else → `RasterRegion` re-rendered at 200 DPI.
- **D-06** Page-background `RasterRegion` only when a non-white fill covers ≥95% of page bbox. Place at `regions[0]`.

**fontRef + Phase 10 handshake (GEXT-01 ↔ FONT-01..06):**
- **D-07** Phase 9 emits metadata-only `FontAsset` entries (no `bytes`, no `format`, `canEmbed: false`). Phase 10 mutates these in place.
- **D-08** `FontAsset.id` = first 8 hex chars of `sha256(${postscriptName}|${family}|${weight}|${italic})`.

**API + memory + errors (GEXT-06, GEXT-07):**
- **D-09** Public API: `extractGeometry(input: string | Uint8Array): Promise<DocumentGeometry>`. One-page-at-a-time internal iteration; full AST returned.
- **D-10** `page.cleanup()` per page; `doc.destroy()` at end; canvas released after PNG capture; image bytes stored once.
- **D-11** `PdfEncryptedError extends Error` in `src/geometry/errors.ts`. Catch `PasswordException` at open. All other pdfjs errors bubble.
- **D-12** Drop render-mode 3 (invisible OCR). Emit rotated runs with baseline at rotated origin; no `rotation` field in v2 schema.

### Claude's Discretion

- Internal module layout under `src/geometry/extract/` (planner picks final shape; the seven-file split in the Summary is a reasonable starting point).
- Exact CanvasFactory wiring (reuse v1 archive pattern if still applicable — verified below that it is).
- Whether union-find runs incrementally or as a second pass — pick whichever is more memory-friendly given GEXT-07.
- Whether `PdfEncryptedError` carries the original `PasswordException` as `cause` (recommended).
- Whether vector clustering exposes a private "merge near-touching clusters within Npt" knob — default 1pt is the locked starting point.
- D-02 tolerance calibration during execution (against fixtures only — no per-PDF tuning).

### Deferred Ideas (OUT OF SCOPE)

- Per-region debug overlay tool (`scripts/` maintainer script — optional accelerator).
- Public `ClusteringOptions`.
- `rotation` field on `PositionedRun`.
- `AsyncIterable` streaming API (`extractGeometryStream()`).
- Full error taxonomy (`PdfCorruptError`, `PdfUnsupportedVersionError`, `ImageDecodeError`).
- Render-mode 3 (invisible OCR) preservation.

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| GEXT-01 | Per-glyph positions / font metrics via `pdfjs-dist` operator-list + `getTextContent` with `disableCombineTextItems: true`; baseline (x, y), advance width, font ref | §"Glyph extraction surface (Open Q1, Q6)" — `getTextContent({ disableCombineTextItems: true, disableNormalization: true, includeMarkedContent: false })`, transform `[a,b,c,d,e,f]`, fontName, width. Bold/italic from `commonObjs` after `getOperatorList()`. |
| GEXT-02 | Glyphs clustered into TextFrames by proximity, baseline alignment, font/size continuity | §"Clustering algorithm" + D-01/D-02 tolerances |
| GEXT-03 | Embedded raster images extracted with placement transform, decoded to PNG bytes | §"Image extraction (Open Q3)" — `paintImageXObject` / `paintInlineImageXObject` + `page.objs.get(name)` returns `{ kind, width, height, data, bitmap? }`. D-05 switch enumerated below. |
| GEXT-04 | Vector op clusters detected by bbox overlap; rasterized at 200 DPI into RasterRegions | §"Vector clustering + clipped rasterization (Open Q4, Q5)" — CTM stack walker, union-find, sub-viewport at 200/72 scale |
| GEXT-05 | Page background captured as full-page RasterRegion at z-order 0 | §"Page-background detection (Open Q9)" — ≥95% page-bbox fill heuristic |
| GEXT-06 | Encrypted PDFs surface `PdfEncryptedError` (not silent zero pages) | §"Error surface (Open Q10)" — verified v1 pattern (name-property check) ports verbatim |
| GEXT-07 | 5-iteration RSS stress test on 200-page PDF — memory within 20% across runs | §"Memory measurement harness (Open Q8)" — `process.memoryUsage().rss`, optional `--expose-gc`, `pdf-lib`-generated 200-page fixture |

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| PDF parsing + raw operator/text streams | pdfjs-dist (Node legacy build) | — | Only source of structured PDF data; CONSTRAINT locked. |
| CTM-aware operator walking + clustering | `src/geometry/extract/` (project) | — | Domain logic above pdfjs primitives; not a generic library. |
| Sub-region rasterization | pdfjs `page.render()` + `@napi-rs/canvas` | — | pdfjs's renderer is the only thing that interprets PDF ops correctly; canvas backend is locked. |
| Image-stream classification (D-05) | `src/geometry/extract/image.ts` (project) | pdfjs `page.objs` | Decision logic is ours; pdfjs supplies the raw stream metadata. |
| FontAsset metadata emission | `src/geometry/extract/fonts.ts` (project) | pdfjs `commonObjs` | Phase 9 owns metadata-only; Phase 10 will backfill bytes from PDF font dictionary directly. |
| Memory discipline (cleanup) | `src/geometry/extract/index.ts` (project) | pdfjs lifecycle APIs | Per-page `page.cleanup()` + final `doc.destroy()`; pdfjs supplies the primitives but we own the discipline. |
| Geometry-AST validation | `src/geometry/schema.ts` (Phase 8) | — | Output passes through Zod parser; SSOT contract. |

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `pdfjs-dist` | `^5.7.284` [VERIFIED: npm view pdfjs-dist version → 5.7.284] | PDF parsing, text-content, operator-list, render | Already a dep; v1 archive is built on this; Mozilla reference stack [CITED: https://www.npmjs.com/package/pdfjs-dist] |
| `@napi-rs/canvas` | `^1.0.0` [VERIFIED: npm view → 1.0.0] | Canvas backend for `pdfjs.render()` | Already a dep; Skia-backed prebuilt N-API binaries; no Cairo build pain [CITED: https://www.npmjs.com/package/@napi-rs/canvas] |
| `zod` | `^4.4.0` | Output validation (`DocumentGeometrySchema.parse`) | Already a dep; SSOT per Phase 8 |
| `node:crypto` | builtin | `sha256` for `FontAsset.id` (D-08) | Stdlib — no new dep |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `pdf-lib` | `^1.17.1` [VERIFIED: npm view → 1.17.1] | Synthetic PDF fixture generation for unit tests + 200-page stress | Already a devDep; `PDFDocument.create()` + `page.drawText()` + `addPage()` — ideal for deterministic test inputs [CITED: https://pdf-lib.js.org/] |
| `vitest` | `^4.1.0` | Test framework (unit, snapshot, stress) | Already a devDep |
| `node:test` (RSS sampling) | builtin | `process.memoryUsage().rss` deltas across 5 runs | Stdlib |

**No new runtime dependencies are required for Phase 9.** All work happens with packages already locked in `package.json`.

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `getTextContent` for per-glyph data | Operator-list `Tj`/`TJ`/`'`/`"` walking (Tf, Tm, Td, TD, T*) | Operator-list gives per-glyph color directly from graphics state but requires reimplementing pdfjs's text painter. Reject — too much surface for v2. Use `getTextContent` and accept color is omitted unless an inexpensive correlate is found. |
| `pdf-lib` for fixtures | Hand-crafted PDF bytes | `pdf-lib` is more maintainable; already devDep. |
| `--expose-gc` for stress test | RSS-only without forced GC | Forced GC gives cleaner deltas but requires `node --expose-gc`; test script already exists in `package.json` (`test:mem`). Use it. |

**Installation:**

No installs needed. All dependencies are present in `package.json` (verified above).

**Version verification:** pdfjs-dist `5.7.284` published 2026-04, `@napi-rs/canvas` `1.0.0` published 2026-05, `pdf-lib` `1.17.1` last published 2023 (stable, no churn — fine for test-fixture authoring).

## Architecture Patterns

### System Architecture Diagram

```
extractGeometry(input)
  │
  ├─► [open] loadPdfDocument(input)                          [errors.ts: PasswordException → PdfEncryptedError]
  │     │
  │     └─► pdfjs.getDocument({ data, useSystemFonts, disableWorker, canvasFactory })
  │           │
  │           └─► PDFDocumentProxy
  │
  ├─► [metadata] doc.getMetadata() → DocMeta
  │
  ├─► for each page n in 1..numPages:
  │     │
  │     ├─► doc.getPage(n) → PDFPageProxy
  │     │
  │     ├─► page.getTextContent({ disableCombineTextItems: true, disableNormalization: true })
  │     │       │
  │     │       └─► items[] : { str, transform, width, height, fontName, hasEOL }
  │     │
  │     ├─► page.getOperatorList() → { fnArray, argsArray }       [populates page.commonObjs with Font dicts]
  │     │
  │     ├─► [fonts.ts]   resolveFontFlags(commonObjs, fontName) → { postscriptName, family, weight, italic }
  │     │       │
  │     │       └─► emit FontAsset (deterministic id = sha256-hash-8) into doc-level dedupe set
  │     │
  │     ├─► [cluster.ts] line-then-block clusterer over glyph items
  │     │       │   step 1: group by baseline.y ±0.5pt → lines
  │     │       │   step 2: group consecutive lines (left-edge ±2pt && gap < 1.5×size && font/size continuous)
  │     │       │   emit  : TextFrame[] with PositionedRun[] (style splits per D-03)
  │     │
  │     ├─► [vector.ts]  CTM-tracking op walker → drawing ops with on-page bboxes
  │     │       │   stack: state.transform[]; OPS.save push, OPS.restore pop, OPS.transform multiply
  │     │       │   collect: rectangle, constructPath, fill/stroke, paintImageXObject, paintInlineImage
  │     │       │   union-find by bbox-overlap (≤1pt proximity)
  │     │       │   per cluster: rasterize clipped at 200 DPI → RasterRegion
  │     │
  │     ├─► [image.ts]   for each paintImageXObject cluster of size 1 (pure image):
  │     │       │   page.objs.get(imgName) → { kind, width, height, data, bitmap?, ... }
  │     │       │   D-05 switch:
  │     │       │     clean PNG/JPEG, no SMask/ImageMask, resolvable colorspace, supported encoding
  │     │       │       → ImageRegion (native bytes pass-through)
  │     │       │     else → fall back to RasterRegion (re-rendered)
  │     │
  │     ├─► [background.ts] scan ops for fill covering ≥95% of page bbox
  │     │       │   if found → render fill via clipped pdfjs.render() → prepend RasterRegion at regions[0]
  │     │
  │     ├─► assemble PageGeometry { pageNumber, width, height, regions: [bg?, ...textFrames, ...images, ...rasters] }
  │     │     (z-order = array order per Phase 8 D-02)
  │     │
  │     └─► page.cleanup()  ← REQUIRED for GEXT-07
  │
  ├─► doc.cleanup() ; doc.destroy()
  │
  └─► return DocumentGeometrySchema.parse({ pages, embeddedFonts, metadata })
```

Coordinate-flip: pdfjs native is **bottom-left** origin in user space; schema is **top-left**. Flip at the **glyph-emit site** (single point: `cluster.ts` `toBaseline()`) using `pageHeight - y`. The `page.view = [llx, lly, urx, ury]` and `viewport.height` give `pageHeight`. Do **not** rely on `viewport.transform` (it bakes in DPI scaling — wrong for AST emission, right only for `page.render()`).

### Recommended Project Structure

```
src/geometry/
├── extract/
│   ├── index.ts             # extractGeometry() — public entry, page loop, doc lifecycle
│   ├── pdfjs-loader.ts      # Adapted from _v1-archive: getDocument + PasswordException trap
│   ├── canvas-factory.ts    # @napi-rs/canvas-backed CanvasFactory (or reuse pdfjs default)
│   ├── cluster.ts           # line-then-block clusterer (D-01..D-03)
│   ├── vector.ts            # CTM walker + bbox union-find (D-04)
│   ├── image.ts             # D-05 classifier: ImageRegion vs RasterRegion
│   ├── background.ts        # ≥95% page-fill detector (D-06)
│   ├── rasterize.ts         # clipped sub-region render at 200 DPI
│   ├── fonts.ts             # FontAsset metadata + deterministic id (D-07, D-08)
│   ├── errors.ts            # PdfEncryptedError (D-11)
│   └── *.test.ts            # one test file per module
├── schema.ts                # (Phase 8 — immutable)
├── types.ts                 # (Phase 8 — immutable)
└── index.ts                 # (Phase 8) — add `export { extractGeometry, PdfEncryptedError } from "./extract/index.js"`

tests/
├── fixtures/
│   ├── two-line.pdf         # smallest possible — line clustering invariants
│   ├── two-column.pdf       # multi-column → distinct TextFrames
│   ├── image-png.pdf        # embedded PNG → native ImageRegion
│   ├── image-smask.pdf      # masked image → falls to RasterRegion
│   ├── vector-chart.pdf     # path cluster → single RasterRegion
│   ├── bg-fill.pdf          # full-page colored bg → background RasterRegion at regions[0]
│   ├── rotated.pdf          # rotated text — emit at rotated origin, no rotation field
│   ├── encrypted.pdf        # → PdfEncryptedError
│   └── fixtures.ts          # pdf-lib generators (build at test-time, cached on disk for stress)
└── mem/
    └── stress.test.ts       # 5× extract on 200-page fixture; assert RSS variance ≤20%
```

The 200-page stress fixture is generated by `pdf-lib` once and cached at `tests/fixtures/.cache/200pp.pdf` (gitignored) so CI doesn't re-author it every run.

### Pattern 1: pdfjs loader (port from `_v1-archive/extract/pdfjs-loader.ts`)

```typescript
// Source: src/_v1-archive/extract/pdfjs-loader.ts (adapt: rename error class, simplify)
import { readFileSync } from "node:fs";
import {
  getDocument,
  OPS,
  type PDFDocumentProxy,
} from "pdfjs-dist/legacy/build/pdf.mjs";
import { PdfEncryptedError } from "./errors.js";

function toUint8Array(input: string | Uint8Array): Uint8Array {
  if (typeof input === "string") return new Uint8Array(readFileSync(input));
  return new Uint8Array(input); // defensive copy — pdfjs may mutate the input
}

export async function openPdf(input: string | Uint8Array): Promise<PDFDocumentProxy> {
  const task = getDocument({
    data: toUint8Array(input),
    useSystemFonts: true,
    ...({ disableWorker: true } as Record<string, unknown>),
  });
  try {
    return await task.promise;
  } catch (err) {
    if (
      err !== null &&
      typeof err === "object" &&
      (err as { name?: unknown }).name === "PasswordException"
    ) {
      throw new PdfEncryptedError("PDF is password-protected", { cause: err });
    }
    throw err; // D-11: all other errors bubble as-is
  }
}
```

`disableWorker: true` is documented but missing from the public `.d.ts` — cast through `Record<string, unknown>`. Detect `PasswordException` by `.name` because the class isn't exported from the legacy build's public surface. [VERIFIED: in `_v1-archive/extract/pdfjs-loader.ts` already running on this codebase]

### Pattern 2: getTextContent with v2 options

```typescript
const tc = (await page.getTextContent({
  disableCombineTextItems: true,   // GEXT-01 — one item per text-painting op, not collapsed
  disableNormalization: true,       // preserve ligatures + Unicode form as authored
  includeMarkedContent: false,      // skip MC begin/end boundary markers
})) as unknown as {
  items: Array<{
    str: string;
    transform: [number, number, number, number, number, number]; // [a,b,c,d,e,f]
    width: number;
    height: number;
    fontName: string;
    hasEOL: boolean;
  }>;
  styles?: Record<string, { fontFamily?: string }>;
};
```

`fontName` is pdfjs's anonymized handle (e.g., `g_d0_f1`). Resolve to real PostScript name via `page.commonObjs.get(fontName)` **after** `getOperatorList()` has run (the operator-list pass is what populates `commonObjs`). [VERIFIED: `_v1-archive/extract/raw-page.ts` lines 100–132 already does this]

### Pattern 3: CTM stack walker for operator list

```typescript
// CTM stack — pure data, no allocation per op
type Mat6 = [number, number, number, number, number, number];
function multiply(a: Mat6, b: Mat6): Mat6 {
  return [
    a[0]*b[0] + a[2]*b[1],
    a[1]*b[0] + a[3]*b[1],
    a[0]*b[2] + a[2]*b[3],
    a[1]*b[2] + a[3]*b[3],
    a[0]*b[4] + a[2]*b[5] + a[4],
    a[1]*b[4] + a[3]*b[5] + a[5],
  ];
}

const { fnArray, argsArray } = await page.getOperatorList();
let ctm: Mat6 = [1, 0, 0, 1, 0, 0];
const stack: Mat6[] = [];

for (let i = 0; i < fnArray.length; i++) {
  const fn = fnArray[i];
  const args = argsArray[i];
  if (fn === OPS.save)      stack.push(ctm);
  else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
  else if (fn === OPS.transform) ctm = multiply(ctm, args as unknown as Mat6);
  else if (fn === OPS.paintImageXObject) {
    // image bbox = [0,0] → [1,1] in unit space, transformed by ctm
    // (pdfjs convention: image unit box pre-CTM)
    // → on-page bbox is [ctm.e, ctm.f, ctm.a, ctm.d] (translation + scale)
  }
  // … etc. for OPS.rectangle, OPS.constructPath, OPS.fill, OPS.stroke
}
```

[CITED: https://dev.to/linmingren/extracting-images-from-pdf-in-the-browser-a-pure-client-side-implementation-kga — confirms the OPS.save / OPS.restore / OPS.transform / paintImageXObject pattern with `currentTransform` array.]

### Pattern 4: Clipped sub-region rasterization at 200 DPI

```typescript
// Render a sub-bbox (in PDF points) at 200 DPI
async function rasterizeRegion(
  doc: PDFDocumentProxy,
  page: PDFPageProxy,
  bbox: { x: number; y: number; width: number; height: number },
  pageHeight: number, // for y-flip
): Promise<Uint8Array> {
  const DPI = 200;
  const scale = DPI / 72;
  // Build a viewport that targets the whole page at 200 DPI, then offset.
  const fullViewport = page.getViewport({ scale });
  // pdfjs accepts a transform on render() — translate so bbox top-left → canvas (0,0)
  const cf = (doc as { canvasFactory: CanvasFactoryLike }).canvasFactory;
  const cw = Math.ceil(bbox.width * scale);
  const ch = Math.ceil(bbox.height * scale);
  const cac = cf.create(cw, ch);
  try {
    // Flip y: schema is top-left, pdfjs renders bottom-left.
    // Translate so that (bbox.x, pageHeight - bbox.y - bbox.height) → (0, 0) at 200 DPI.
    const tx = -bbox.x * scale;
    const ty = -(pageHeight - bbox.y - bbox.height) * scale;
    await page.render({
      canvasContext: cac.context as any,
      canvas: cac.canvas as any,
      viewport: fullViewport,
      transform: [1, 0, 0, 1, tx, ty],
    }).promise;
    const png = (cac.canvas as { toBuffer: (m: "image/png") => Buffer }).toBuffer("image/png");
    return new Uint8Array(png);
  } finally {
    cf.destroy(cac);  // critical for GEXT-07
  }
}
```

The `transform` option on `page.render()` is the cleanest way to clip to a sub-bbox — no canvas-level `translate()`/`clip()` calls needed. [CITED: pdfjs source — `page.render({ transform })` documented as a prepended viewport transform.]

### Pattern 5: Clipped rasterization — canvas-factory shape

Reuse pdfjs's built-in `canvasFactory` (it's bound to `@napi-rs/canvas` automatically when the legacy build runs in Node and `useSystemFonts: true` is set). [VERIFIED: `_v1-archive/extract/rasterize.ts` uses `(pdfDocument as any).canvasFactory` directly and it works.]

```typescript
interface CanvasAndContext { canvas: CanvasLike | null; context: unknown; }
interface CanvasFactoryLike {
  create(width: number, height: number): CanvasAndContext;
  reset(c: CanvasAndContext, width: number, height: number): void;
  destroy(c: CanvasAndContext): void;
}
```

[CITED: https://github.com/mozilla/pdf.js/issues/19145 — pdfjs replaced node-canvas with @napi-rs/canvas internally; the default factory is what we want.] If for any reason the bundled factory misbehaves, drop in a hand-rolled one calling `@napi-rs/canvas`'s `createCanvas(w, h)`.

### Anti-Patterns to Avoid

- **Don't call `getOperatorList()` after deriving font flags** — the operator-list pass is what populates `page.commonObjs`. Call op-list first, *then* the textContent loop, *then* resolve font names. [VERIFIED: comment at `_v1-archive/extract/raw-page.ts:185-191`]
- **Don't use `viewport.transform` to flip y** — it bakes DPI scaling. Flip y at glyph emit (`pageHeight - y_pdfjs`) and keep the schema in raw points.
- **Don't retain `PDFPageProxy` references after `page.cleanup()`** — pdfjs invalidates internal caches. Extract all needed data per-page synchronously, then call cleanup.
- **Don't await `getOperatorList()` *and* `getTextContent()` in parallel via `Promise.all()`** — they share internal state; serialize them. (Op-list first, textContent second.)
- **Don't use `page.objs.get(imgName)` for an image referenced on a page whose op-list hasn't been fetched** — the object isn't populated until then.
- **Don't roll your own image-stream decoder** — for any non-trivial case (SMask, JBIG2, indexed colorspace), let `page.render()` do the decoding into a canvas and capture PNG bytes (D-05 `RasterRegion` path).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| PDF text-painter (`Tj`, `TJ`, `Tm`, `Td`, `Tf` resolution) | A custom Tj/TJ interpreter | `getTextContent({ disableCombineTextItems: true })` | pdfjs already does font metric resolution, char-mapping, ligature handling. Replicating it is months of work. |
| Image decoder (JPEG, JBIG2, JPX, indexed, masked) | A custom decoder chain | `page.render()` to canvas → `canvas.toBuffer("image/png")` for any non-clean stream | pdfjs's canvas renderer is the only thing that correctly composites SMasks, ImageMasks, blend modes. The native `ImageRegion` path (D-05 clean case) is the only place we touch raw stream bytes. |
| PDF graphics state machine | A custom CTM evaluator | OPS.save/OPS.restore/OPS.transform stack walker (Pattern 3) | The stack pattern is ~30 lines; building a full PDF graphics state evaluator (line cap, dash patterns, alpha, color spaces) is not. We only need CTM for bbox computation. |
| Path bbox from `constructPath` | Sampling along bezier curves | Read pdfjs's `minMax` slot (3rd arg of `constructPath`) | pdfjs already computes the path's tight bbox during parsing and surfaces it as a `Float32Array` in `argsArray[i][2]`. [VERIFIED: `_v1-archive/extract/raw-page.ts:243-265`] |
| Font program parser | `OpenType.js` or hand-rolled | (Defer to Phase 10) | Phase 9 only needs `postscriptName`, `family`, `weight`, `italic` — all available from `page.commonObjs.get(fontName)` without parsing the program. |
| SHA-256 | A custom hash | `node:crypto` `createHash("sha256")` | Stdlib. |
| Memory profiling | A custom heap walker | `process.memoryUsage().rss` + optional `--expose-gc` | Stdlib gives RSS directly. |

**Key insight:** Phase 9 is **above** pdfjs, not parallel to it. Almost every "but what about edge case X" question is answered with "let pdfjs handle it; we read its output." The only fully-custom layer is the clustering / classification / dispatch logic.

## Runtime State Inventory

Not applicable — Phase 9 is greenfield code under `src/geometry/extract/`. No stored data, live service config, OS-registered state, secrets/env vars, or stale build artifacts to migrate.

**Stored data:** None — pure in-memory transformation.
**Live service config:** None — no external services.
**OS-registered state:** None.
**Secrets/env vars:** None — no API keys; deterministic extraction only.
**Build artifacts:** None new — `tsdown` builds from `src/`, output to `dist/`, already configured.

## Common Pitfalls

### Pitfall 1: `commonObjs` empty on first page if op-list is skipped

**What goes wrong:** `page.commonObjs.get(fontName)` returns `null` and falls back to substring matching on the anonymized `fontName` — losing real PostScript names and bold/italic flags.
**Why it happens:** pdfjs lazily resolves font dictionaries during operator-list processing. If you only call `getTextContent()`, font dicts never load.
**How to avoid:** Always call `await page.getOperatorList()` **before** resolving font flags. The v1 archive enforces this; carry the discipline forward.
**Warning signs:** Real font names in test fixtures (e.g., `Helvetica-Bold`) come back as `g_d0_f1`-style anonymized tokens. [CITED: https://github.com/mozilla/pdf.js/issues/18797 — symptoms reported; v1 archive's pattern is the workaround.]

### Pitfall 2: `pdfjs.render({ transform })` y-axis confusion

**What goes wrong:** Sub-region renders at wrong vertical position because the y-flip is applied incorrectly.
**Why it happens:** pdfjs's viewport is already y-flipped internally; the `transform` option is a CSS-style matrix applied *after* viewport. Mixing up which space you're in leads to off-by-page-height bugs.
**How to avoid:** Write a single helper that takes a top-left-origin bbox in PDF points and returns the correct `transform`. Unit-test it on the four corners of a known fixture.
**Warning signs:** Rasterized regions land at `(0, pageHeight - bbox.height)` or `(0, pageHeight)` instead of `bbox.y`.

### Pitfall 3: `Uint8Array` not defensively copied on input

**What goes wrong:** pdfjs mutates the input buffer during parsing. If the caller hands in a `Uint8Array` view over an `ArrayBuffer` they reuse, corruption.
**Why it happens:** pdfjs treats the data buffer as owned.
**How to avoid:** `new Uint8Array(input)` (copy constructor) at API entry. [VERIFIED: v1 archive `pdfjs-loader.ts:35` — `Defensive copy` comment.]
**Warning signs:** Intermittent test failures when fixtures are loaded once and reused.

### Pitfall 4: `page.cleanup()` skipped on error paths → RSS grows

**What goes wrong:** GEXT-07 stress test shows RSS climbing across runs.
**Why it happens:** pdfjs keeps per-page caches alive until `cleanup()` is called; if an exception escapes the per-page block, the cache leaks.
**How to avoid:** Wrap every per-page block in `try { ... } finally { page.cleanup(); }`. The v1 archive does this in `pdf-handle.ts`; copy the pattern.
**Warning signs:** RSS variance > 20% on the 5× stress test; first run is small, subsequent runs grow.

### Pitfall 5: `disableCombineTextItems: false` (default) collides with per-glyph clustering

**What goes wrong:** pdfjs collapses adjacent text-painting operators into single items by default, hiding the per-glyph baseline / advance information the clusterer needs.
**Why it happens:** Default is optimized for selection / search, not layout reconstruction.
**How to avoid:** Always pass `{ disableCombineTextItems: true }` to `getTextContent()`. GEXT-01 mandates this. [CITED: pdfjs API docs — option documented at module pdfjsLib JSDoc.]
**Warning signs:** Two-column PDFs cluster into single TextFrames spanning both columns; first column's right edge merges with second column's left edge.

### Pitfall 6: Render-mode 3 (invisible OCR text) re-emitted on top of scanned image

**What goes wrong:** Phase 12's vision LLM will produce its own TextFrames for a scanned page; if Phase 9 also emitted the invisible OCR layer underneath, the DOCX has duplicate text.
**Why it happens:** PDFs from `Acrobat → Recognize Text` add an invisible text layer over a scanned image.
**How to avoid:** Drop glyphs whose graphics state has render-mode 3 (`Tr 3`). Per D-12. The render mode is set by `OPS.setTextRenderingMode` in the op-list — track it on the graphics-state stack alongside CTM.
**Warning signs:** Scanned-PDF DOCX has both image and a ghost text frame at the same position.

### Pitfall 7: Treating `argsArray[i][2]` from `constructPath` as a JS array

**What goes wrong:** `Array.isArray(arr)` returns `false` for `Float32Array`, so a naïve check skips the path's minMax slot.
**Why it happens:** pdfjs returns the path bbox as `Float32Array`, not plain `Array`.
**How to avoid:** Check `typeof arr.length === "number" && arr.length >= 4` instead of `Array.isArray`. [VERIFIED: v1 archive `raw-page.ts:245-250` — explicit comment about this.]

### Pitfall 8: pdfjs v5 ESM-only — wrong import path

**What goes wrong:** `import { getDocument } from "pdfjs-dist"` resolves the browser-DOM entry; `getDocument` blows up in Node.
**Why it happens:** The default entry assumes `document`, `window`, etc.
**How to avoid:** Always `import { ... } from "pdfjs-dist/legacy/build/pdf.mjs"`. [CITED: https://github.com/mozilla/pdf.js/discussions/18300]
**Warning signs:** `ReferenceError: document is not defined` or `Promise.withResolvers is not a function` at import time.

## Code Examples

### Deterministic FontAsset id (D-08)

```typescript
import { createHash } from "node:crypto";

export function fontId(meta: {
  postscriptName: string;
  family: string;
  weight: number;
  italic: boolean;
}): string {
  return createHash("sha256")
    .update(`${meta.postscriptName}|${meta.family}|${meta.weight}|${meta.italic}`)
    .digest("hex")
    .slice(0, 8);
}
```

### Resolve font flags from commonObjs (port from v1)

```typescript
// Source: src/_v1-archive/extract/raw-page.ts:101-132 (adapt: return PS name too)
interface ResolvedFont {
  name?: string;        // PostScript base name e.g. "Helvetica-Bold"
  loadedName?: string;  // anonymized handle
  bold?: boolean;
  italic?: boolean;
}

export function resolveFont(commonObjs: CommonObjsLike, fontName: string): {
  postscriptName: string;
  family: string;
  weight: number;
  italic: boolean;
} {
  let resolved: ResolvedFont | null = null;
  if (commonObjs.has(fontName)) {
    resolved = commonObjs.get(fontName) as ResolvedFont;
  }
  const psName = resolved?.name ?? fontName;
  const haystack = psName.toLowerCase();
  const bold = resolved?.bold === true || /bold|heavy|black/.test(haystack);
  const italic = resolved?.italic === true || /italic|oblique/.test(haystack);
  // Family = PS name with style suffix stripped (heuristic)
  const family = psName.replace(/[-,]?(bold|italic|oblique|heavy|black|regular)+/gi, "")
                       .replace(/-MT$/, "") || psName;
  return { postscriptName: psName, family, weight: bold ? 700 : 400, italic };
}
```

[ASSUMED] The family-name extraction heuristic — PostScript naming is conventional but not strict; some PDFs (especially older ones) use names like `BCDEEE+Calibri` (subset prefix). Calibrate during execution against the corpus. Phase 10 will refine this from the actual font dictionary.

### Memory stress harness (GEXT-07)

```typescript
// tests/mem/stress.test.ts — run with: node --expose-gc --import tsx tests/mem/stress.test.ts
// (Already wired in package.json:scripts."test:mem")
import { extractGeometry } from "../../src/geometry/extract/index.js";

const FIXTURE = "tests/fixtures/.cache/200pp.pdf";
const ITERATIONS = 5;
const TOLERANCE = 0.20; // 20% variance ceiling per GEXT-07

const rssSamples: number[] = [];
for (let i = 0; i < ITERATIONS; i++) {
  if (global.gc) global.gc();
  const before = process.memoryUsage().rss;
  await extractGeometry(FIXTURE);
  if (global.gc) global.gc();
  const after = process.memoryUsage().rss;
  rssSamples.push(after - before);
  console.log(`run ${i + 1}: delta = ${Math.round((after - before) / 1024 / 1024)} MB`);
}

const min = Math.min(...rssSamples);
const max = Math.max(...rssSamples);
const variance = (max - min) / min;
if (variance > TOLERANCE) {
  throw new Error(`RSS variance ${(variance * 100).toFixed(1)}% exceeds 20%`);
}
```

[CITED: existing `package.json` script `test:mem` already targets `tests/mem/stress.test.ts` with `--expose-gc --import tsx`.]

### Synthetic 200-page fixture (pdf-lib)

```typescript
// tests/fixtures/build-200pp.ts — generates tests/fixtures/.cache/200pp.pdf
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const OUT = "tests/fixtures/.cache/200pp.pdf";
export async function ensure200ppFixture(): Promise<string> {
  if (existsSync(OUT)) return OUT;
  mkdirSync("tests/fixtures/.cache", { recursive: true });
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 200; i++) {
    const page = doc.addPage([612, 792]); // US Letter
    page.drawText(`Page ${i}`, { x: 72, y: 720, size: 24, font, color: rgb(0, 0, 0) });
    page.drawText(`Lorem ipsum dolor sit amet, consectetur adipiscing elit.`,
                  { x: 72, y: 680, size: 12, font });
  }
  writeFileSync(OUT, await doc.save());
  return OUT;
}
```

[CITED: https://pdf-lib.js.org/ — `PDFDocument.create() + addPage() + drawText()` is the canonical pattern.]

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `pdfjs-dist` default entry in Node | `pdfjs-dist/legacy/build/pdf.mjs` (ESM-only) | pdfjs v3+ | Mandatory for Node — default entry blows up on missing DOM. |
| `node-canvas` (Cairo) for pdfjs render | `@napi-rs/canvas` (Skia, prebuilt N-API) | pdfjs internal switch ~2024–25 | No `node-gyp`, works on serverless / Alpine. [CITED: https://github.com/mozilla/pdf.js/issues/19145] |
| `disableCombineTextItems` default `false` | Set explicitly `true` for layout reconstruction | always — default is selection-optimized | Per-glyph items needed for clustering. |
| `disableNormalization` default `false` | Set explicitly `true` to preserve ligatures + form | always | Round-trip fidelity. |
| Hand-rolled CanvasFactory | Use pdfjs's built-in (auto-wired to @napi-rs/canvas) | pdfjs v4+ | One less file to maintain. |
| `getOperatorList()` to find images, then guess bytes | `page.objs.get(imgName)` returns structured `{ kind, width, height, data, bitmap }` | always (pdfjs internal API) | Authoritative image data; no guessing. |

**Deprecated/outdated:**
- `pdf-parse` — unmaintained; wraps an old pdfjs. Use pdfjs directly.
- `node-canvas` (Automattic) — superseded by `@napi-rs/canvas` for Node-only PDF rendering.
- `@google/generative-ai` — deprecated 2025-11-30 (not relevant to Phase 9 but listed for completeness in the project deps audit).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `page.objs.get(imgName)` exposes `kind` + `data` + `width` + `height` + (sometimes) `bitmap` for images, and the D-05 "clean PNG/JPEG, no SMask, no ImageMask" branches can be detected by reading object properties at the JS level | §"Image extraction", Pattern (image classification) | If `kind` granularity is insufficient (e.g., pdfjs only surfaces `RGBA_32BPP` for all decoded streams, losing the original encoding hint), every image falls into `RasterRegion` — DOCX size grows but correctness holds. Recommend executor probe one fixture per encoding (PNG, JPEG, JBIG2, indexed, masked) and dump `Object.keys(img)` to nail the exact switch shape. [CITED: https://github.com/mozilla/pdf.js/issues/13538 — community confirms `kind`/`data`/`bitmap` shape exists but doesn't list every variant.] |
| A2 | Per-glyph color is **not** available from `getTextContent` and must be either correlated to the op-list's `setFillRGBColor` / `setFillCMYKColor` / `setFillGray` events during a synchronous walk, or **omitted** from `PositionedRun.color` in v2 | §"Pitfalls" + D-03 | If correlation is needed, the clusterer becomes more complex (it must walk op-list + textContent in lockstep). **Recommendation:** v2 omits `color` (it's `optional` in the schema) and Phase 9 emits `color: undefined`. If a real corpus PDF has color-bearing text that the user notices is missing, revisit. Re-litigate before execution. |
| A3 | The PostScript name parsed from `page.commonObjs.get(fontName).name` is sufficient to derive `family`, `weight`, `italic` via the substring heuristic (port from v1 archive) | §"Code Examples — resolveFont", D-07 | Failure mode: a font named `BCDEEE+CustomFont-Regular` (subset prefix) gives `family = "CustomFont"` instead of the real family. Phase 10 will read the real font dictionary and fix this. For Phase 9, the heuristic is good enough because the `FontAsset.id` is computed from these fields and Phase 10 just needs them to *match* what Phase 9 emitted — so as long as Phase 9 is deterministic on the same input, the value is fine. |
| A4 | `page.render({ transform: [1,0,0,1,tx,ty], viewport: fullViewport })` correctly produces a clipped sub-region render at the viewport's DPI | §"Pattern 4 — Clipped rasterization" | The pdfjs source confirms `transform` is a 6-element matrix prepended to the viewport, but the exact y-flip math is easy to get wrong. Mitigation: unit test on a known fixture with a single 100×100 colored rectangle at known coords. |
| A5 | `disableWorker: true` still works in pdfjs v5.7.x even though it's missing from the public `.d.ts` | §"Pattern 1 — pdfjs loader" | Low — `_v1-archive` already runs this code today against v5.7.284 successfully [VERIFIED in repo]. |
| A6 | The 200-page synthetic fixture generated by pdf-lib is a fair proxy for real-world PDFs in the RSS stress test | §"Memory measurement harness" | If real PDFs (with images / vectors / complex fonts) stress pdfjs caches in fundamentally different ways than a text-only pdf-lib fixture, GEXT-07 could pass on the synthetic and fail on real. Mitigation: include one image-bearing and one vector-bearing real fixture (10–20 pages) as a smoke check before signing off. |

**If a claim above is wrong, the planner should re-litigate during execution.** Specifically A1 and A2 are highest leverage — recommend an executor "probe" task as Wave 0 in the plan: dump `Object.keys()` of one `page.objs.get(imgName)` per fixture variant and one `getOperatorList()` snippet to confirm the D-05 switch is implementable as described.

## Open Questions

(All map to the 12 enumerated questions in the additional context; answers consolidated above.)

1. **Per-glyph color** (Q1) — Recommendation: omit from `PositionedRun.color` in v2 (schema already marks it optional). If we need it, walk op-list + textContent jointly maintaining a graphics-state stack including `setFillRGBColor`. Defer the joint-walker unless calibration shows it's needed.
2. **Per-glyph bold/italic** (Q1) — Available from `commonObjs.get(fontName).bold` / `.italic` after `getOperatorList()` runs. Authoritative. [VERIFIED in v1 archive]
3. **Coordinate flip** (Q2) — Flip at glyph emit: `baseline.y = pageHeight - pdfjs_y`. `pageHeight` from `page.getViewport({ scale: 1 }).height`. Do not use `viewport.transform`.
4. **Image-stream classification switch shape** (Q3) — **[ASSUMED A1]**: pdfjs exposes `kind` enum + `data` Uint8Array + (sometimes) `bitmap` for images. Empirical probe in Wave 0 recommended.
5. **Path bbox without sampling** (Q4) — Use the `Float32Array` minMax slot in `constructPath`'s third arg. [VERIFIED in v1 archive]
6. **Sub-region render math** (Q5) — `page.render({ transform: [1,0,0,1,tx,ty], viewport: page.getViewport({ scale: 200/72 }) })` where `tx = -bbox.x * scale` and `ty = -(pageHeight - bbox.y - bbox.height) * scale`.
7. **fontRef stability** (Q6) — pdfjs assigns `g_d{N}_f{M}` per-page; the *resolved* `commonObjs.get(name).loadedName` is stable across pages within a document. Phase 9 dedupes by the deterministic `FontAsset.id` (D-08), not by pdfjs handle — robust either way.
8. **CanvasFactory wiring** (Q7) — Use `pdfDocument.canvasFactory` directly; pdfjs v5 wires it to `@napi-rs/canvas` automatically when running the legacy build in Node with `@napi-rs/canvas` installed. [VERIFIED in v1 archive rasterize.ts]
9. **Memory harness** (Q8) — `process.memoryUsage().rss` deltas, `global.gc()` between iterations (guarded by `if (global.gc)`), `--expose-gc` flag, 5 × 200 pages. Pattern shown in Code Examples. `package.json` already has `test:mem` script.
10. **Page-background detection** (Q9) — Walk op-list. On `OPS.fill` / `OPS.eoFill`, check the current path's bbox covers ≥95% of `(pageWidth × pageHeight)`. Also handle the `paintImageXObject` case where a single full-page image fills the page (treat as background if `bbox area / page area ≥ 0.95`).
11. **PasswordException detection** (Q10) — Name-property check (`err.name === "PasswordException"`). [VERIFIED in v1 archive]. The class isn't exported from the legacy build's public surface, so `instanceof` doesn't work — use name. Cause forwarded via `new PdfEncryptedError(msg, { cause: err })`.
12. **Vitest fixtures** (Q11) — `pdf-lib` generators for small synthetic fixtures + cached `.cache/200pp.pdf` for stress. Real-PDF fixtures (with images, vectors, fonts) come from Phase 14's CORP2 corpus, but Phase 9 can use 1–2 representative real PDFs from the existing v1 fixtures area (verify license-clean first).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | runtime | ✓ | ≥22.12 (constraint) | — |
| `pdfjs-dist` | extraction | ✓ (already dep) | 5.7.284 | — |
| `@napi-rs/canvas` | rasterization | ✓ (already dep) | 1.0.0 | — |
| `zod` | output validation | ✓ (already dep) | 4.4.0 | — |
| `pdf-lib` | test-fixture authoring | ✓ (already devDep) | 1.17.1 | — |
| `vitest` | test framework | ✓ (already devDep) | 4.1.0 | — |
| `--expose-gc` flag | RSS stress test (optional) | ✓ (script already wired in `package.json` as `test:mem`) | — | RSS deltas still meaningful without forced GC, just noisier |

**No missing dependencies.** Phase 9 ships with no new install.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | vitest 4.1.0 |
| Config file | `vitest.config.ts` (existing) |
| Quick run command | `pnpm test -- src/geometry/extract` |
| Full suite command | `pnpm test` |
| Stress harness | `pnpm test:mem` (already in `package.json`) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| GEXT-01 | Per-glyph baseline (x, y), advance width, fontRef emitted from a two-line synthetic PDF | unit | `pnpm test -- src/geometry/extract/cluster.test.ts` | ❌ Wave 0 |
| GEXT-02 | Two-column PDF → two distinct TextFrames (left-edge break); single-column PDF → one TextFrame; header → distinct TextFrame (size break) | unit (golden bbox list) | `pnpm test -- src/geometry/extract/cluster.test.ts` | ❌ Wave 0 |
| GEXT-02 | TextFrame bboxes within ±2pt of authored coords in pdf-lib synthetic fixture | unit | `pnpm test -- src/geometry/extract/cluster.test.ts -t "bbox accuracy"` | ❌ Wave 0 |
| GEXT-03 | Embedded PNG in pdf-lib fixture → `ImageRegion` with native bytes + correct placement bbox | unit | `pnpm test -- src/geometry/extract/image.test.ts` | ❌ Wave 0 |
| GEXT-03 | SMask image fixture → `RasterRegion` (re-render path) | unit | `pnpm test -- src/geometry/extract/image.test.ts -t "SMask"` | ❌ Wave 0 |
| GEXT-04 | Vector chart fixture (3 paths + 2 rects) → 1 `RasterRegion` whose bbox is the union of all path bboxes | unit | `pnpm test -- src/geometry/extract/vector.test.ts` | ❌ Wave 0 |
| GEXT-04 | Two non-overlapping vector clusters → 2 distinct `RasterRegion`s | unit | `pnpm test -- src/geometry/extract/vector.test.ts -t "cluster split"` | ❌ Wave 0 |
| GEXT-05 | Full-page colored bg fixture → `regions[0]` is a `RasterRegion` covering the full page | unit | `pnpm test -- src/geometry/extract/background.test.ts` | ❌ Wave 0 |
| GEXT-05 | White-page fixture → no background `RasterRegion` | unit | `pnpm test -- src/geometry/extract/background.test.ts -t "no bg"` | ❌ Wave 0 |
| GEXT-06 | Encrypted PDF → `PdfEncryptedError` with `cause` set | unit | `pnpm test -- src/geometry/extract/errors.test.ts` | ❌ Wave 0 |
| GEXT-07 | 5× extract on 200-page pdf-lib fixture; RSS variance ≤ 20% | stress | `pnpm test:mem` | ❌ Wave 0 (script wired; test body absent) |
| GAST-06 (inherited) | Every fixture's `extractGeometry()` output passes `DocumentGeometrySchema.parse()` | invariant | `pnpm test -- src/geometry/extract/extract.test.ts -t "schema parse"` | ❌ Wave 0 |
| invariant | No region bbox extends outside `(0, 0, pageWidth, pageHeight)` | invariant | shared assertion helper in `tests/helpers/geometry-invariants.ts` | ❌ Wave 0 |
| invariant | No two `TextFrame`s on the same page have overlapping bboxes | invariant | shared assertion helper | ❌ Wave 0 |
| invariant | `embeddedFonts.length === unique(pdfjs commonObjs font count)` for a known fixture | unit | `pnpm test -- src/geometry/extract/fonts.test.ts -t "dedupe"` | ❌ Wave 0 |
| D-08 invariant | `FontAsset.id` is deterministic across two extraction runs on the same fixture | unit | `pnpm test -- src/geometry/extract/fonts.test.ts -t "deterministic id"` | ❌ Wave 0 |

### Sampling Rate

- **Per task commit:** `pnpm test -- src/geometry/extract/<changed-file>.test.ts` (sub-second)
- **Per wave merge:** `pnpm test` (full unit suite, < 30s)
- **Phase gate:** `pnpm test && pnpm test:mem && pnpm typecheck && pnpm lint` all green before `/gsd-verify-work`

### Wave 0 Gaps

- [ ] `src/geometry/extract/cluster.test.ts` — covers GEXT-01, GEXT-02
- [ ] `src/geometry/extract/vector.test.ts` — covers GEXT-04
- [ ] `src/geometry/extract/image.test.ts` — covers GEXT-03 (both branches of D-05)
- [ ] `src/geometry/extract/background.test.ts` — covers GEXT-05
- [ ] `src/geometry/extract/errors.test.ts` — covers GEXT-06
- [ ] `src/geometry/extract/fonts.test.ts` — covers D-07, D-08 + dedupe invariant
- [ ] `src/geometry/extract/extract.test.ts` — end-to-end on one real-world fixture + schema-parse invariant
- [ ] `tests/mem/stress.test.ts` — body for `test:mem` (script already in `package.json`)
- [ ] `tests/fixtures/build-fixtures.ts` — pdf-lib generators (two-line, two-column, image-png, image-smask, vector-chart, bg-fill, rotated, encrypted, 200pp)
- [ ] `tests/helpers/geometry-invariants.ts` — shared invariant assertions (no out-of-page bbox, no TextFrame overlap, schema-parse pass)
- [ ] **Empirical probe** (recommended as a one-off script, not a permanent test): `scripts/probe-pdfjs-internals.ts` dumping `Object.keys(page.objs.get(imgName))` for one fixture per image-encoding variant (PNG, JPEG, indexed, SMask) to lock the D-05 switch shape. Run once during planning/early execution; delete after.

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | (no auth surface — pure transformation function) |
| V3 Session Management | no | (no sessions) |
| V4 Access Control | no | (library — caller controls access) |
| V5 Input Validation | yes | Zod schema parse on output; defensive `Uint8Array` copy on input; PDF input is untrusted but pdfjs's parser is the trust boundary |
| V6 Cryptography | no | `sha256` for deterministic IDs only — not security-bearing (no secrets, no signing) |

### Known Threat Patterns for {pdfjs in Node}

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Malicious PDF triggering pdfjs parse panic / hang | DoS | pdfjs has internal limits; we additionally never set `enableScripting` so embedded JavaScript is not executed [VERIFIED at v1 archive `pdfjs-loader.ts:16-17`]. Optional follow-on: caller-supplied `AbortSignal` (deferred — see API2-02 in Phase 13). |
| Buffer reuse after handing to pdfjs (data corruption via shared backing `ArrayBuffer`) | Tampering | Defensive `new Uint8Array(input)` copy at API entry [VERIFIED at v1 `pdfjs-loader.ts:35`] |
| Encrypted PDF silently returning zero pages | Information Disclosure (false-negative) | Explicit `PdfEncryptedError` (GEXT-06) — caller must catch [VERIFIED pattern in v1 archive] |
| Memory exhaustion on large PDFs | DoS | Per-page `page.cleanup()` + final `doc.destroy()` [VERIFIED v1 pattern]; GEXT-07 stress test guards regression |
| Image-decoder vulnerabilities (JBIG2, JPX) in pdfjs | Code execution (theoretical) | pdfjs's own decoder; we depend on upstream patches. Pin major version in `package.json`, watch GHSA advisories. |
| Embedded JavaScript actions in PDF | Code execution | `enableScripting` defaulted off (we never pass it true) [VERIFIED v1 archive comment] |

No new security surface introduced by Phase 9 vs the v1 baseline — same trust boundaries, same mitigations.

## Sources

### Primary (HIGH confidence)

- `src/_v1-archive/extract/pdfjs-loader.ts` — verbatim port pattern for `getDocument` + PasswordException trap + defensive copy
- `src/_v1-archive/extract/raw-page.ts` — verbatim port pattern for `getTextContent` + op-list ordering + commonObjs font-flag resolution + `constructPath` minMax handling
- `src/_v1-archive/extract/rasterize.ts` — verbatim port pattern for `pdfDocument.canvasFactory` + `page.render` + canvas cleanup in `finally`
- `src/_v1-archive/extract/pdf-handle.ts` — verbatim port pattern for `try/finally page.cleanup()` discipline
- `src/_v1-archive/extract/errors.ts` — verbatim port pattern for typed `PdfEncryptedError`
- `src/geometry/schema.ts` — coordinate system locked at top-left (line 8); discriminator `kind`; `Uint8Array` carries image/raster bytes
- `package.json` — `test:mem` script already wired with `--expose-gc --import tsx`
- `.planning/decisions/8-DGEN-LIB/8-DGEN-LIB.md` — locks raw OOXML for Phase 11 (informs that Phase 9 bbox accuracy is the only thing standing between extraction and a Word-correct frame)
- [pdfjs-dist on npm](https://www.npmjs.com/package/pdfjs-dist) — 5.7.284 verified
- [JSDoc Module: pdfjsLib (Mozilla)](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html) — `getTextContent` parameter semantics: `disableCombineTextItems`, `disableNormalization`, `includeMarkedContent`
- [pdfjs discussion #18300 — legacy build for Node](https://github.com/mozilla/pdf.js/discussions/18300) — confirms `pdfjs-dist/legacy/build/pdf.mjs` import path
- [pdfjs issue #19145 — @napi-rs/canvas adoption](https://github.com/mozilla/pdf.js/issues/19145) — pdfjs internally uses @napi-rs/canvas in modern versions

### Secondary (MEDIUM confidence)

- [dev.to: Extracting Images from PDF (Lin Mingren)](https://dev.to/linmingren/extracting-images-from-pdf-in-the-browser-a-pure-client-side-implementation-kga) — CTM stack walker pattern with OPS.save / OPS.restore / OPS.transform, `page.objs.get()` returning `{ kind, width, height, bitmap, colorSpace, imageData }`
- [pdfjs issue #13538 — How to get image base64](https://github.com/mozilla/pdf.js/issues/13538) — confirms `kind` (RGB_24BPP, RGBA_32BPP) + `data` + `bitmap` shape on image objects
- [pdfjs issue #18797 — commonObjs empty on Node](https://github.com/mozilla/pdf.js/issues/18797) — symptom that motivates op-list-before-textContent ordering
- [@napi-rs/canvas on npm](https://www.npmjs.com/package/@napi-rs/canvas) — 1.0.0 verified; `toBuffer("image/png")` API confirmed
- [pdf-lib docs](https://pdf-lib.js.org/) — `PDFDocument.create()` + `addPage()` + `drawText()` fixture authoring
- [Tessl pdfjs-dist 5.4.0 text-layer docs](https://tessl.io/registry/tessl/npm-pdfjs-dist/5.4.0/files/docs/text-layer.md) — `disableNormalization` worker-thread semantics

### Tertiary (LOW confidence — flagged ASSUMED above)

- The exact pdfjs `kind` enum values that map cleanly to MIME types (A1) — community write-ups list `RGB_24BPP` / `RGBA_32BPP` but no exhaustive table for `JBIG2` / `JPX` / indexed cases. **Recommend an empirical probe in Wave 0.**
- Per-glyph color extraction approach (A2) — multiple paths possible; recommendation is to omit the field rather than build a joint walker for v2.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all deps already in `package.json`, all versions verified via `npm view`
- Architecture: HIGH — entire mechanical layer ported verbatim from `_v1-archive` (already runs on this codebase against pdfjs 5.7.284)
- Pitfalls: HIGH — all 8 pitfalls are sourced from v1 archive code comments or pdfjs issue tracker
- D-05 image-stream switch: MEDIUM — shape is documented enough to design the switch but the exhaustive `kind` enumeration needs an empirical probe (A1)
- Per-glyph color: LOW — schema makes it optional; recommendation is to omit in v2 (A2)
- D-08 font name parsing heuristic: MEDIUM — works on common fonts; Phase 10 will refine (A3)

**Research date:** 2026-05-13
**Valid until:** 2026-06-13 (pdfjs minor releases happen every 2–4 weeks; @napi-rs/canvas just hit 1.0 and is stable; pdf-lib hasn't changed since 2023)
