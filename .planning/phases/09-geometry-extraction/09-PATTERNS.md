# Phase 9: Geometry Extraction - Pattern Map

**Mapped:** 2026-05-13
**Files analyzed:** 19 new files (10 modules + 8 test files + fixture builders + stress harness)
**Analogs found:** 18 / 19 (very high coverage — `_v1-archive/extract/` is a near-1:1 mechanical template)

> **Reuse model.** Most of Phase 9's mechanical layer (pdfjs loader, page-handle lifecycle, raster path, error class shape, op-list walking, font-flag resolution, RawPage tests, fixture builders, mem-stress harness) has a verbatim-port-grade analog in `src/_v1-archive/extract/` or `tests/_v1-archive/`. Per CONTEXT.md *Specifics*: "_v1-archive is read-only reference. Do not re-import from it; if a v1 helper is needed, copy the relevant lines into `src/geometry/extract/`." Verbatim-port entries below mean **copy the lines, adapt imports, do not re-import**. Structural-template entries are new logic following an existing shape.

---

## File Classification

### Source modules (`src/geometry/extract/`)

| New File | Role | Data Flow | Closest Analog | Match Quality | Port Mode |
|----------|------|-----------|----------------|---------------|-----------|
| `pdfjs-loader.ts` | adapter (pdfjs entry point) | request-response | `src/_v1-archive/extract/pdfjs-loader.ts` | **exact** | **Verbatim port** (drop `PdfOpenError` — D-11 says all non-encrypted errors bubble) |
| `errors.ts` | utility (typed error) | n/a | `src/_v1-archive/extract/errors.ts` | **exact** | **Verbatim port** of `PdfEncryptedError` class shape; **drop** `PdfOpenError` |
| `index.ts` | controller (orchestrator) | batch + lifecycle | `src/_v1-archive/extract/pdf-handle.ts` | role-match (class → function) | **Structural template** — same try/finally page.cleanup() + final destroy() discipline; new top-level fn `extractGeometry()` |
| `cluster.ts` | service (clustering algorithm) | transform | `src/_v1-archive/extract/raw-page.ts` (text-item loop + inferFontFlags) | partial (input shape matches; clustering is new logic) | **Structural template** for input loop; new line-then-block algorithm (D-01..D-03) |
| `vector.ts` | service (CTM walker + union-find) | event-driven (op-list stream) | `src/_v1-archive/extract/raw-page.ts` (op-list walker, lines 192–267) | partial (loop shape, OPS imports, `constructPath` minMax handling) | **Structural template**; reuse the `Float32Array.length` minMax trick verbatim, add CTM stack + union-find |
| `image.ts` | service (D-05 classifier) | transform | `src/_v1-archive/extract/raw-page.ts` (`hasImages` detection at line 269) | role-match (knows which OPS paint images; not the classifier) | **Mostly new logic** — `page.objs.get()` switch (research §"Image extraction"). No close v1 analog. |
| `background.ts` | service (≥95% page-fill detector) | transform | `src/_v1-archive/extract/raw-page.ts` (op-list rectangle detection at lines 228–238) | role-match | **Structural template** — same OPS walk; new geometric test (bbox ≥ 95% of page) |
| `rasterize.ts` | adapter (pdfjs render → PNG bytes) | request-response | `src/_v1-archive/extract/rasterize.ts` | **exact** for full-page; **near-exact** for clipped sub-region (add `transform` arg per research Pattern 4) | **Verbatim port** of canvas-factory plumbing + try/finally; add bbox-clip variant |
| `fonts.ts` | service (FontAsset emitter) | transform | `src/_v1-archive/extract/raw-page.ts:101-132` (`inferFontFlags`) | role-match | **Structural template** — port `inferFontFlags` shape; add `postscriptName`/`family` extraction (research §"Code Examples — resolveFont") + sha256 hashing (D-08) |

### Test files (`src/geometry/extract/*.test.ts`)

| New File | Role | Data Flow | Closest Analog | Port Mode |
|----------|------|-----------|----------------|-----------|
| `extract.test.ts` (end-to-end + schema-parse invariant) | test | request-response | `src/_v1-archive/extract/extract.test.ts` | **Structural template** — fixture-path consts, openPdf→close try/finally, `toMatchObject` for typed errors |
| `cluster.test.ts` (GEXT-01/02) | test | golden | `src/geometry/schema.test.ts` (parsing assertions) + `src/_v1-archive/extract/extract.test.ts` (RawPage assertions) | **Structural template** — describe/it/expect with bbox-tolerance comparisons |
| `vector.test.ts` (GEXT-04) | test | golden | `src/_v1-archive/extract/extract.test.ts` (renderPage PNG-sig check) | **Structural template** |
| `image.test.ts` (GEXT-03 — both D-05 branches) | test | golden | `src/_v1-archive/extract/extract.test.ts` (PNG signature check for native bytes) | **Structural template** |
| `background.test.ts` (GEXT-05) | test | golden | `src/geometry/schema.test.ts` (`regions[0]` shape assertion) | **Structural template** |
| `errors.test.ts` (GEXT-06) | test | error path | `src/_v1-archive/extract/extract.test.ts` lines 106–140 (`PdfEncryptedError` + cause chain) | **Verbatim port** of error-class shape assertions, **adapted** for new error class |
| `fonts.test.ts` (D-07/D-08 + dedupe) | test | golden | `src/geometry/schema.test.ts` (FontAsset object) | **Structural template** |

### Fixture / helper / script files (`tests/`)

| New File | Role | Data Flow | Closest Analog | Port Mode |
|----------|------|-----------|----------------|-----------|
| `tests/fixtures/pdf-scripts/make-two-line.ts` | fixture builder | file-I/O | `tests/fixtures/pdf-scripts/make-clean-single-column.ts` | **Verbatim template** — same imports, deterministic-metadata header, `mkdirSync`+`writeFileSync` |
| `tests/fixtures/pdf-scripts/make-two-column.ts` | fixture builder | file-I/O | `tests/fixtures/pdf-scripts/make-clean-single-column.ts` + `tests/fixtures/pdf-scripts/triage/make-two-column.ts` (already exists — may be reusable) | **Verbatim template** OR reuse existing fixture |
| `tests/fixtures/pdf-scripts/make-image-png.ts` | fixture builder | file-I/O | `make-clean-single-column.ts` + `triage/make-image-bearing.ts` (already exists) | **Verbatim template** / reuse |
| `tests/fixtures/pdf-scripts/make-image-smask.ts` | fixture builder | file-I/O | `make-clean-single-column.ts` (pdf-lib idiom) | **Structural template** — pdf-lib has no SMask API; may require hand-rolled object or skip in favor of a real-PDF fixture |
| `tests/fixtures/pdf-scripts/make-vector-chart.ts` | fixture builder | file-I/O | `make-clean-single-column.ts` + `triage/make-table-drawing.ts` | **Verbatim template** |
| `tests/fixtures/pdf-scripts/make-bg-fill.ts` | fixture builder | file-I/O | `make-clean-single-column.ts` | **Verbatim template** — add `page.drawRectangle({ ..., color: rgb(r,g,b) })` at full-page |
| `tests/fixtures/pdf-scripts/make-rotated.ts` | fixture builder | file-I/O | `make-clean-single-column.ts` + existing `triage/make-rotated-text.ts` | **Verbatim template** / reuse |
| `tests/helpers/geometry-invariants.ts` | utility (shared assertion helpers) | n/a | `tests/helpers/docx-inspect.ts` (helper layout, named exports) | **Structural template** — named-export helpers with typed return; no close logic analog |
| `tests/mem/stress.test.ts` | test (stress harness) | batch | `tests/_v1-archive/mem/stress.test.ts` | **Verbatim port** — same iteration count, RSS sampling shape, `globalThis.gc` guard, `assert.ok(spreadPct <= 20, ...)`; swap call site to `extractGeometry()` |
| `scripts/probe-pdfjs-internals.ts` (optional Wave 0 probe) | maintainer script | file-I/O | `scripts/render-png-fixture.mjs` | **Structural template** — top-level script that loads pdfjs and dumps `Object.keys()` |

---

## Pattern Assignments

### `src/geometry/extract/pdfjs-loader.ts` (adapter, request-response)

**Analog:** `src/_v1-archive/extract/pdfjs-loader.ts` — **VERBATIM PORT** (modulo dropping `PdfOpenError`).

**Imports (lines 18–24) — copy as-is, swap error import:**
```typescript
import { readFileSync } from "node:fs";
import { getDocument, OPS, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PdfEncryptedError } from "./errors.js";

export type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
export type { PDFDocumentProxy };
export { OPS };
```

**Defensive Uint8Array copy (lines 26–39) — copy verbatim, simplify input type to `string | Uint8Array` per D-09:**
```typescript
function toUint8Array(input: string | Uint8Array): Uint8Array {
  if (typeof input === "string") return new Uint8Array(readFileSync(input));
  return new Uint8Array(input); // defensive copy — pdfjs may mutate the input
}
```

**Load + PasswordException trap (lines 50–88) — copy verbatim, replace `PdfOpenError` branch with `throw err;` per D-11:**
```typescript
export async function loadPdfDocument(input: string | Uint8Array): Promise<PDFDocumentProxy> {
  const loadingTask = getDocument({
    data: toUint8Array(input),
    useSystemFonts: true,
    ...({ disableWorker: true } as Record<string, unknown>),
  });
  try {
    return await loadingTask.promise;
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

The `disableWorker` cast + `name`-property check are both load-bearing — keep the existing comments verbatim. **Do not** add `onPassword` handler (would block forever).

---

### `src/geometry/extract/errors.ts` (utility, n/a)

**Analog:** `src/_v1-archive/extract/errors.ts` — **VERBATIM PORT** of `PdfEncryptedError` only.

**Full file (port lines 8–14 only; drop `PdfOpenError` per D-11):**
```typescript
export class PdfEncryptedError extends Error {
  readonly code = "pdf_encrypted" as const;
  constructor(message?: string, options?: { cause?: unknown }) {
    super(message ?? "PDF is password-protected", options);
    this.name = "PdfEncryptedError";
  }
}
```

The `readonly code` + `this.name` shape lets callers branch on either `instanceof`, `err.code`, or `err.name`. CONTEXT.md D-11 recommends `cause` forwarding — the constructor already accepts it.

---

### `src/geometry/extract/index.ts` (controller, batch + lifecycle)

**Analog:** `src/_v1-archive/extract/pdf-handle.ts` — **STRUCTURAL TEMPLATE** (class-with-per-page-methods → top-level page-loop function).

**Lifecycle pattern to mirror (lines 28–44):**
```typescript
async getRawPage(n: number): Promise<RawPage> {
  const page = await this.pdfDocument.getPage(n);
  try {
    return await extractRawPage(page, n);
  } finally {
    page.cleanup();  // GEXT-07 critical
  }
}
// …
async close(): Promise<void> {
  if (this.#closed) return;
  this.#closed = true;
  await this.pdfDocument.destroy();
}
```

**Metadata extraction (lines 66–88) — port verbatim into a private helper:**
```typescript
async extractDocumentMetadata(): Promise<DocumentMetadata> {
  const { info } = (await this.pdfDocument.getMetadata()) as { info: PdfMetadataInfo };
  const result: DocumentMetadata = {};
  if (typeof info.Title === "string" && info.Title.length > 0) result.title = info.Title;
  if (typeof info.Author === "string" && info.Author.length > 0) result.author = info.Author;
  // … etc; map to Phase 9's DocMeta (note: schema's DocMeta has pageCount required)
}
```

**Per-CONTEXT D-09:** Phase 9 exposes `extractGeometry(input)` directly (top-level fn), not a `PdfHandle` class. Plan should wrap the v1 try/finally idiom inside a single async function:

```typescript
export async function extractGeometry(input: string | Uint8Array): Promise<DocumentGeometry> {
  const doc = await loadPdfDocument(input);
  try {
    const pages: PageGeometry[] = [];
    const fonts = new Map<string, FontAsset>(); // dedupe by FontAsset.id
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      try {
        // … op-list, textContent, cluster, vector, image, background
        pages.push(pageGeo);
      } finally {
        page.cleanup();
      }
    }
    const out = { pages, embeddedFonts: [...fonts.values()], metadata: { ...meta, pageCount: doc.numPages } };
    return DocumentGeometrySchema.parse(out); // GAST-06 invariant
  } finally {
    await doc.cleanup?.();
    await doc.destroy();
  }
}
```

---

### `src/geometry/extract/cluster.ts` (service, transform)

**Analog:** `src/_v1-archive/extract/raw-page.ts` — **STRUCTURAL TEMPLATE** for input loop; new line-then-block algorithm.

**Constants pattern (per D-02 — top of file):**
```typescript
const BASELINE_TOL = 0.5;        // pt — line clustering tolerance
const LEFT_EDGE_TOL = 2.0;       // pt — block-left-edge agreement
const LINE_GAP_MULTIPLIER = 1.5; // × font size — line-height proxy
```

**TextContent call (port from raw-page.ts:182–185, **add** the v2 options per research Pattern 2):**
```typescript
const textContent = (await page.getTextContent({
  disableCombineTextItems: true, // GEXT-01 — per-glyph items
  disableNormalization: true,    // preserve ligatures + form
  includeMarkedContent: false,
})) as unknown as {
  items: Array<{ str: string; transform: [number,number,number,number,number,number]; width: number; height: number; fontName: string; hasEOL: boolean }>;
  styles?: Record<string, { fontFamily?: string }>;
};
```

> Note: v1's `raw-page.ts:182` calls `getTextContent()` with no options — the v2 options block is the GEXT-01 mandatory change.

**Per-item loop pattern (port from raw-page.ts:199–220, adapt to emit glyph-level entries):**
```typescript
for (const raw of textContent.items) {
  if (raw === null || typeof raw !== "object") continue;
  if (typeof raw.str !== "string") continue; // skip marked-content boundaries
  const [a, b, c, d, e, f] = readTransform(raw.transform);
  const fontSize = Math.hypot(c, d) || Math.abs(d) || Math.abs(a) || 0;
  // … emit glyph: { text, baseline: { x: e, y: pageHeight - f }, advanceWidth: width, fontRef, fontSize, bold, italic }
}
```

**Coordinate flip (per research §"System Architecture" + Pitfall 2):** at glyph-emit site, `baseline.y = pageHeight - f`. Single point of flip. **Do not** use `viewport.transform`.

**Render-mode 3 drop (D-12):** walk op-list for `OPS.setTextRenderingMode` and track current `Tr` on a stack; drop glyphs whose enclosing `Tr === 3`. No v1 analog — this is new logic.

---

### `src/geometry/extract/vector.ts` (service, event-driven over op-list)

**Analog:** `src/_v1-archive/extract/raw-page.ts` lines 192–267 — **STRUCTURAL TEMPLATE** for op-list walk + `constructPath` minMax reading.

**Op-list ordering (v1 raw-page.ts:187–195, MUST-PORT comment block — copy the comment verbatim):**
```typescript
// We MUST call getOperatorList BEFORE inferring font flags so that
// page.commonObjs is populated with the resolved Font objects (which carry
// authoritative bold/italic booleans). …
const opList = (await page.getOperatorList()) as unknown as {
  fnArray: number[];
  argsArray: unknown[][];
};
```

**`constructPath` minMax read (port verbatim from raw-page.ts:239–266) — load-bearing trick because pdfjs returns a `Float32Array`:**
```typescript
if (constructPathOp != null && fns[i] === constructPathOp) {
  // pdfjs returns the minMax slot as a `Float32Array`, not a plain JS Array.
  // `Array.isArray(new Float32Array(4))` is false, so we use a length-and-
  // indexable test that accepts both shapes.
  const a = args[i];
  if (!Array.isArray(a) || a.length < 2) continue;
  const mm = a[2] as { length?: unknown; [k: number]: unknown } | undefined;
  const minMax = (mm !== undefined && mm !== null && typeof mm.length === "number" && mm.length >= 4)
    ? (mm as { [k: number]: unknown; length: number })
    : undefined;
  if (minMax) {
    const x0 = num(minMax[0]); const y0 = num(minMax[1]);
    const x1 = num(minMax[2]); const y1 = num(minMax[3]);
    // … on-page bbox via current CTM
  }
}
```

**CTM stack walker — new logic per research Pattern 3:**
```typescript
type Mat6 = [number, number, number, number, number, number];
function multiply(a: Mat6, b: Mat6): Mat6 { /* … 6 lines */ }
let ctm: Mat6 = [1, 0, 0, 1, 0, 0];
const stack: Mat6[] = [];
for (let i = 0; i < fnArray.length; i++) {
  const fn = fnArray[i];
  if (fn === OPS.save)         stack.push(ctm);
  else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
  else if (fn === OPS.transform) ctm = multiply(ctm, argsArray[i] as unknown as Mat6);
  // … collect drawing ops with current CTM applied
}
```

**Union-find by bbox overlap (≤1pt proximity)** — new logic; no v1 analog. Standard textbook union-find — small, contained inside `vector.ts`.

---

### `src/geometry/extract/image.ts` (service, transform)

**Analog:** `src/_v1-archive/extract/raw-page.ts:269–272` (`hasImages` boolean from OPS scan) — **PARTIAL MATCH** (knows which ops paint images; no classifier logic).

**v1 detection (the only directly-portable line):**
```typescript
const hasImages =
  fns.includes(OPS.paintImageXObject) ||
  fns.includes(OPS.paintInlineImageXObject) ||
  fns.includes(OPS.paintImageMaskXObject);
```

Phase 9 walks the same three ops but, instead of a boolean, must call `page.objs.get(imgName)` for each `paintImageXObject` and dispatch on the D-05 switch. **No close v1 analog for the switch itself** — implement per research §"Image extraction" + Wave 0 empirical probe.

**Sentinel pattern from research Pattern + research §A1:**
```typescript
// page.objs.get(imgName) → { kind, width, height, data, bitmap? }
// D-05: native ImageRegion when:
//   - kind is a clean PNG/JPEG variant
//   - no SMask, no ImageMask
//   - resolvable colorspace
//   - supported encoding
// else → fall through to vector.ts's RasterRegion path
```

**Wave-0 probe recommended (per research Open Q4):** `scripts/probe-pdfjs-internals.ts` dumps `Object.keys(page.objs.get(imgName))` for each fixture variant to lock the switch shape before implementing.

---

### `src/geometry/extract/background.ts` (service, transform)

**Analog:** `src/_v1-archive/extract/raw-page.ts` lines 226–238 (op-list `rectangle` op detection) — **STRUCTURAL TEMPLATE** for the op-walk, plus new ≥95% page-coverage geometric test.

**Loop shape (port from raw-page.ts:226–238):**
```typescript
for (let i = 0; i < fns.length; i++) {
  if (fns[i] === OPS.rectangle) {
    const a = args[i];
    if (Array.isArray(a) && a.length >= 4) {
      const x = num(a[0]); const y = num(a[1]);
      const w = num(a[2]); const h = num(a[3]);
      // NEW: apply current CTM, then test bbox-area / page-area ≥ 0.95
    }
  }
}
```

Combine with `OPS.fill` / `OPS.eoFill` to confirm the rect was actually filled (a path constructed but not filled is not a background). On detection, call `rasterize.ts`'s clipped variant and prepend to `regions[]` per Phase 8 D-02.

---

### `src/geometry/extract/rasterize.ts` (adapter, request-response)

**Analog:** `src/_v1-archive/extract/rasterize.ts` — **VERBATIM PORT** of canvas-factory plumbing; **add** a clipped sub-bbox variant per research Pattern 4.

**Imports + canvas-factory shape (port lines 14–30 verbatim):**
```typescript
import type { PDFDocumentProxy, PDFPageProxy } from "./pdfjs-loader.js";

interface CanvasLike { toBuffer(mime: "image/png"): Buffer | Uint8Array; width: number; height: number; }
interface CanvasAndContext { canvas: CanvasLike | null; context: unknown; }
interface CanvasFactoryLike {
  create(width: number, height: number): CanvasAndContext;
  destroy(c: CanvasAndContext): void;
}
```

**Full-page render (port lines 32–56 verbatim) — still useful for Phase 13 wiring, but the new clipped variant is the GEXT-04/05 workhorse:**
```typescript
export async function rasterizePage(pdfDocument, page, dpi): Promise<Buffer> {
  const viewport = page.getViewport({ scale: dpi / 72 });
  const canvasFactory = (pdfDocument as unknown as { canvasFactory: CanvasFactoryLike }).canvasFactory;
  const cac = canvasFactory.create(viewport.width, viewport.height);
  try {
    const canvas = cac.canvas;
    if (canvas === null) throw new Error("canvasFactory.create returned a null canvas");
    await page.render({
      canvasContext: cac.context as Parameters<PDFPageProxy["render"]>[0]["canvasContext"],
      canvas: canvas as unknown as Parameters<PDFPageProxy["render"]>[0]["canvas"],
      viewport,
    }).promise;
    const out = canvas.toBuffer("image/png");
    return Buffer.isBuffer(out) ? out : Buffer.from(out);
  } finally {
    canvasFactory.destroy(cac); // GEXT-07 critical
  }
}
```

**Clipped sub-region variant — new per research Pattern 4** (the `transform` arg to `page.render()` is the cleanest clip):
```typescript
export async function rasterizeRegion(
  doc: PDFDocumentProxy, page: PDFPageProxy,
  bbox: { x: number; y: number; width: number; height: number },
  pageHeight: number,
): Promise<Uint8Array> {
  const DPI = 200;
  const scale = DPI / 72;
  const fullViewport = page.getViewport({ scale });
  const cf = (doc as { canvasFactory: CanvasFactoryLike }).canvasFactory;
  const cw = Math.ceil(bbox.width * scale);
  const ch = Math.ceil(bbox.height * scale);
  const cac = cf.create(cw, ch);
  try {
    const tx = -bbox.x * scale;
    const ty = -(pageHeight - bbox.y - bbox.height) * scale; // y-flip (Pitfall 2)
    await page.render({
      canvasContext: cac.context as any,
      canvas: cac.canvas as any,
      viewport: fullViewport,
      transform: [1, 0, 0, 1, tx, ty],
    }).promise;
    const png = (cac.canvas as { toBuffer: (m: "image/png") => Buffer }).toBuffer("image/png");
    return new Uint8Array(png);
  } finally {
    cf.destroy(cac);
  }
}
```

---

### `src/geometry/extract/fonts.ts` (service, transform)

**Analog:** `src/_v1-archive/extract/raw-page.ts:89–132` (`CommonObjsLike` + `inferFontFlags`) — **STRUCTURAL TEMPLATE**; extend to extract `postscriptName`/`family` and add deterministic id.

**Port (verbatim) the CommonObjsLike + ResolvedFontLike interfaces (raw-page.ts:89–99):**
```typescript
interface CommonObjsLike { has(name: string): boolean; get(name: string): unknown; }
interface ResolvedFontLike { bold?: unknown; italic?: unknown; name?: unknown; loadedName?: unknown; }
```

**Port + extend `inferFontFlags` (raw-page.ts:101–132) to return PS name + family + weight (per research §"Resolve font flags"):**
```typescript
export function resolveFont(commonObjs: CommonObjsLike, fontName: string): {
  postscriptName: string; family: string; weight: number; italic: boolean;
} {
  let resolved: ResolvedFontLike | null = null;
  if (commonObjs.has(fontName)) resolved = commonObjs.get(fontName) as ResolvedFontLike;
  const psName = (typeof resolved?.name === "string" ? resolved.name : fontName);
  const haystack = psName.toLowerCase();
  const bold = resolved?.bold === true || /bold|heavy|black/.test(haystack);
  const italic = resolved?.italic === true || /italic|oblique/.test(haystack);
  const family = psName.replace(/[-,]?(bold|italic|oblique|heavy|black|regular)+/gi, "")
                       .replace(/-MT$/, "") || psName;
  return { postscriptName: psName, family, weight: bold ? 700 : 400, italic };
}
```

**Deterministic id (D-08) — new logic, no v1 analog:**
```typescript
import { createHash } from "node:crypto";
export function fontId(meta: { postscriptName: string; family: string; weight: number; italic: boolean }): string {
  return createHash("sha256")
    .update(`${meta.postscriptName}|${meta.family}|${meta.weight}|${meta.italic}`)
    .digest("hex").slice(0, 8);
}
```

Dedupe by `fontId` in a `Map<string, FontAsset>` at the `extractGeometry` orchestrator scope, then `[...map.values()]` → `embeddedFonts`.

---

### Test files — `src/geometry/extract/*.test.ts`

**Shared analog:** `src/_v1-archive/extract/extract.test.ts` — **STRUCTURAL TEMPLATE** for every test file.

**Fixture-path constants pattern (lines 1–7):**
```typescript
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractGeometry, PdfEncryptedError } from "./index.js"; // adapt module under test

const FIXTURE_DIR = path.resolve(import.meta.dirname, "../../../tests/fixtures/pdf");
const CLEAN = path.join(FIXTURE_DIR, "clean-single-column.pdf");
```

**Typed-error assertion (lines 121–140 — port verbatim shape for `errors.test.ts`):**
```typescript
let caught: unknown;
try { await extractGeometry(ENCRYPTED); } catch (e) { caught = e; }
expect(caught).toMatchObject({
  name: "PdfEncryptedError",
  code: "pdf_encrypted",
});
const cause = (caught as { cause?: unknown })?.cause;
expect(cause).toBeTruthy();
expect((cause as { name?: unknown })?.name).toBe("PasswordException");
```

**Schema-parse invariant (port from `src/geometry/schema.test.ts` lines 12–49 — every E2E test should include this):**
```typescript
import { DocumentGeometrySchema } from "../schema.js";
const out = await extractGeometry(CLEAN);
expect(() => DocumentGeometrySchema.parse(out)).not.toThrow(); // GAST-06
```

---

### `tests/fixtures/pdf-scripts/make-*.ts` (fixture builders)

**Analog:** `tests/fixtures/pdf-scripts/make-clean-single-column.ts` — **VERBATIM TEMPLATE** for every new fixture-builder script.

**Boilerplate (lines 13–32 — copy as-is, adapt content):**
```typescript
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  doc.setTitle("<fixture name>");
  doc.setAuthor("pdf-to-docx test suite");
  doc.setCreator("make-<name>.ts");
  doc.setProducer("pdf-lib");
  const epoch = new Date("2026-01-01T00:00:00Z"); // pin for byte-stability
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // … page setup …
  const bytes = await doc.save({ useObjectStreams: false });
  const outPath = path.resolve(import.meta.dirname, "../pdf/<name>.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}
main().catch((err) => { console.error(err); process.exit(1); });
```

`useObjectStreams: false` + epoch-pinned dates + no `Date.now`/random → byte-stable fixture. Mandatory pattern.

**Existing triage fixtures** (`tests/fixtures/pdf/triage/`: `two-column.pdf`, `image-bearing.pdf`, `rotated-text.pdf`, `table-drawing.pdf`) — the planner should evaluate reusing these instead of building new ones. Their builder scripts under `tests/fixtures/pdf-scripts/triage/` use the same boilerplate.

---

### `tests/mem/stress.test.ts` (test, batch)

**Analog:** `tests/_v1-archive/mem/stress.test.ts` — **VERBATIM PORT** with call-site swap.

**Critical patterns (port verbatim):**
```typescript
import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import path from "node:path";
import { extractGeometry } from "../../src/geometry/extract/index.js"; // SWAPPED CALL SITE

const FIXTURE = process.env.MEM_FIXTURE ??
  path.resolve(import.meta.dirname, "../fixtures/pdf-scripts/.cache/synthetic-200p.pdf");

if (!existsSync(FIXTURE)) {
  console.error(`Stress fixture missing — run: pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts`);
  process.exit(1);
}

const ITERATIONS = 5;
const samples: number[] = [];
for (let i = 0; i < ITERATIONS; i++) {
  if (typeof globalThis.gc === "function") globalThis.gc();
  const before = process.memoryUsage().rss;
  await extractGeometry(FIXTURE); // SWAPPED — was per-page openPdf+loop
  if (typeof globalThis.gc === "function") globalThis.gc();
  const after = process.memoryUsage().rss;
  samples.push(after);
}
const min = Math.min(...samples), max = Math.max(...samples);
const sorted = samples.slice().sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
const spreadPct = median > 0 ? ((max - min) / median) * 100 : 0;
assert.ok(spreadPct <= 20, `RSS spread ${spreadPct.toFixed(2)}% exceeds 20%`);
```

Note: `tests/fixtures/pdf-scripts/make-200-page.ts` **already exists** and produces the cached fixture. Reuse as-is — its 200 pages × 30 text lines + 1 rect is a fair Phase 9 stressor. (Research §A6 flags this — consider adding a 10–20 page image/vector fixture as supplementary smoke.)

The `package.json` script `test:mem` is already wired: `node --expose-gc --import tsx tests/mem/stress.test.ts`. Phase 9 only needs to *create* the test file at that path (currently missing — `tests/mem/` directory doesn't exist).

---

## Shared Patterns

### Pattern S-1: pdfjs lifecycle discipline

**Source:** `src/_v1-archive/extract/pdf-handle.ts:28–44, 94–98`
**Apply to:** `src/geometry/extract/index.ts` (the orchestrator) — every per-page block

```typescript
const page = await doc.getPage(n);
try {
  // all per-page extraction here
} finally {
  page.cleanup(); // GEXT-07 critical, mandatory
}
// at end of document:
await doc.cleanup?.();
await doc.destroy();
```

Reason: pdfjs caches per-page state in internal weak refs; without `cleanup()` on each page RSS grows monotonically. GEXT-07 stress test is the regression guard.

### Pattern S-2: defensive Uint8Array copy at API entry

**Source:** `src/_v1-archive/extract/pdfjs-loader.ts:26–39`
**Apply to:** `src/geometry/extract/pdfjs-loader.ts` only

```typescript
function toUint8Array(input: string | Uint8Array): Uint8Array {
  if (typeof input === "string") return new Uint8Array(readFileSync(input));
  return new Uint8Array(input); // copies — defensive
}
```

Reason: pdfjs treats the data buffer as owned and may mutate it during parse. Sharing the backing ArrayBuffer with the caller corrupts caller-side state on a re-parse.

### Pattern S-3: op-list MUST run before font-flag resolution

**Source:** `src/_v1-archive/extract/raw-page.ts:187–195` (comment block + ordering)
**Apply to:** `src/geometry/extract/cluster.ts`, `src/geometry/extract/fonts.ts`, `src/geometry/extract/vector.ts`, `src/geometry/extract/background.ts` (anywhere `commonObjs` is read)

Sequence in `extractGeometry`'s per-page block:

1. `page.getOperatorList()` — populates `page.commonObjs`
2. `page.getTextContent({ disableCombineTextItems: true, … })`
3. Walk text items with `resolveFont(commonObjs, fontName)` (only now is `commonObjs` populated)

**Do not** `Promise.all` op-list + textContent — they share internal state.

### Pattern S-4: typed error class shape

**Source:** `src/_v1-archive/extract/errors.ts:8–14`
**Apply to:** `src/geometry/extract/errors.ts`

```typescript
class XxxError extends Error {
  readonly code = "xxx_code" as const;
  constructor(message?: string, options?: { cause?: unknown }) {
    super(message ?? "default", options);
    this.name = "XxxError";
  }
}
```

Three branchable surfaces: `err.code` (literal), `err.name` (string), `instanceof XxxError`. Forwarded `cause` survives across awaits (test pattern from v1 extract.test.ts:130–140 binds the cause contract too).

### Pattern S-5: PNG sentinel assertion for raster output

**Source:** `src/_v1-archive/extract/extract.test.ts:9–10, 54–63`
**Apply to:** `vector.test.ts`, `image.test.ts`, `background.test.ts`

```typescript
const PNG_SIG_HEX = "89504e470d0a1a0a";
expect(Buffer.from(region.bytes).subarray(0, 8).toString("hex")).toBe(PNG_SIG_HEX);
```

Lightweight sanity that `rasterize.ts` produced a real PNG (not e.g. a serialization stub or an empty buffer).

### Pattern S-6: Schema-parse invariant on every end-to-end output

**Source:** `src/geometry/schema.test.ts:12–49`
**Apply to:** `extract.test.ts` + the assertion helper in `tests/helpers/geometry-invariants.ts`

```typescript
import { DocumentGeometrySchema } from "../../src/geometry/schema.js";
expect(() => DocumentGeometrySchema.parse(out)).not.toThrow();
```

GAST-06 invariant — every fixture's `extractGeometry()` output must pass Zod parse. Single source-of-truth contract between Phase 9 and Phases 10/11/12.

### Pattern S-7: Deterministic fixture builder boilerplate

**Source:** `tests/fixtures/pdf-scripts/make-clean-single-column.ts:13–67`
**Apply to:** Every `tests/fixtures/pdf-scripts/make-*.ts` script

Pinned epoch dates + `useObjectStreams: false` + no `Date.now`/random + committed-to-git for small/deterministic outputs, `.cache/`-gitignored for large/regenerable ones (200-page fixture). Mandatory for repro across CI.

### Pattern S-8: `Float32Array` length-and-indexable trick

**Source:** `src/_v1-archive/extract/raw-page.ts:241–250` (load-bearing inline comment)
**Apply to:** `src/geometry/extract/vector.ts` (anywhere `argsArray[i][2]` from `constructPath` is read)

```typescript
// pdfjs returns minMax as Float32Array; Array.isArray(new Float32Array(4)) is false.
const mm = a[2] as { length?: unknown; [k: number]: unknown } | undefined;
const minMax = (mm && typeof mm.length === "number" && mm.length >= 4)
  ? (mm as { [k: number]: unknown; length: number }) : undefined;
```

Easy to get wrong — copy the comment verbatim.

---

## No Analog Found

| New file | Reason no analog exists |
|----------|-------------------------|
| `src/geometry/extract/image.ts` (D-05 classifier core switch) | The classifier itself is new logic — pdfjs `page.objs.get()` switch on `{ kind, SMask, ImageMask, colorspace, encoding }` was never built in v1 (which only checked `hasImages` boolean). Planner should follow research §"Image extraction" + run Wave-0 probe (`scripts/probe-pdfjs-internals.ts`) to lock the exact switch shape before implementation. |
| `tests/helpers/geometry-invariants.ts` (logical content) | No v1 helper covers "no bbox extends outside page" or "no two TextFrames on same page have overlapping bboxes." Structural shape borrows from `tests/helpers/docx-inspect.ts` (named exports, typed returns) but the assertions are new. |

---

## Metadata

**Analog search scope:**
- `src/_v1-archive/extract/` (all 7 .ts files) — primary mechanical-pattern source
- `src/_v1-archive/` (broader) — checked for analogous orchestration / lifecycle / handle patterns
- `src/geometry/` (3 files: `schema.ts`, `types.ts`, `schema.test.ts`) — consumer contract + test idiom
- `tests/_v1-archive/mem/stress.test.ts` — mem-stress harness shape
- `tests/fixtures/pdf-scripts/` (all 5 generators + 6 triage generators) — fixture-builder boilerplate
- `tests/helpers/` — shared assertion-helper layout
- `src/convert.ts`, `src/index.ts` — public surface integration points
- `package.json` — confirms `test:mem` script + `pdf-lib` devDep + `--expose-gc --import tsx` invocation already wired

**Files scanned:** ~28 source files + 11 test/fixture/script files = ~39 total. Stopped once 8 strong mechanical analogs and 7 structural-template analogs covered all 19 planned new files.

**Pattern extraction date:** 2026-05-13

**Key takeaway for planner:** Phase 9's mechanical scaffolding (~40% of the line count: pdfjs-loader, errors, rasterize, fixture builders, mem-stress harness, op-list walk skeleton, font-flag heuristic) is a **verbatim port** from `_v1-archive`. The genuinely new logic is concentrated in three places: (1) line-then-block clusterer in `cluster.ts` (D-01..D-03), (2) CTM walker + bbox union-find in `vector.ts` (D-04), (3) `page.objs`-based D-05 image classifier in `image.ts`. Plan should size tasks accordingly — bulk of effort goes to (1)/(2)/(3); the porting tasks are mostly mechanical with a Wave-0 probe to de-risk (3).
