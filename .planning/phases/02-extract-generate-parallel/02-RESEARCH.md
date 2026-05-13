# Phase 2: Extract + Generate (parallel) — Research

**Researched:** 2026-05-12
**Domain:** PDF parsing (pdfjs-dist v5), DOCX generation (docx @ dolanmiu), dual-publish scaffold (tsdown), OOXML structural verification, install-matrix design
**Confidence:** HIGH

---

## Summary

Phase 2 builds three independent deliverables on the frozen `src/ast/` contract:

1. **`extract/`** — the only `pdfjs-dist` consumer in the codebase. Opens PDFs via the v5 legacy build path, with `disableWorker: true` to keep the dual-publish and Next.js consumer story simple. Per-page exposes structured text items, drawing operators, `hasImages`, on-demand 200 DPI PNG rasterization, raw-text-for-validation, and document metadata — plus disciplined resource cleanup proven by a 5-iteration memory-stress script.
2. **`generate/`** — a source-blind walker over `DocumentAST.pages[].blocks[]` that emits `docx` primitives, with **one** shared abstract numbering bank declared once at `Document` construction (five list styles, each one concrete numbering reference reused everywhere) — the discipline that prevents Word's "renumbers everything" footgun.
3. **publish-scaffold (DIST-04 + API-06)** — `tsdown` already emits dual ESM+CJS; Phase 2 *proves* the tarball works for real consumers via three install-matrix fixture apps (CJS, ESM, Next.js route handler) plus `publint` + `@arethetypeswrong/cli` in `prepublishOnly`.

**Primary recommendation:** use pdfjs-dist v5's own `NodeCanvasFactory` (it dynamically `require()`s `@napi-rs/canvas` — already a direct dependency of this project) accessed via `pdfDocument.canvasFactory` after `getDocument({ disableWorker: true })`. Define a thin `BaseCanvasFactory`-shaped wrapper in `src/extract/canvas-factory.ts` only if we need to *override* its behavior; for the v1 pipeline, the built-in factory is sufficient and minimizes the surface we own. Define the five list styles (`bullet`, `decimal`, `lowerAlpha`, `lowerRoman`, `upperRoman`) once in `Document.numbering.config[]`, and use `Paragraph.numbering = { reference, level, instance }` with a per-list-instance counter to make each ordered list restart correctly.

---

## User Constraints (from CONTEXT.md)

### Locked Decisions

**Plan decomposition** (three parallel plans):
- `02-01-extract-PLAN.md` — `src/extract/` (pdfjs-dist v5 legacy + `@napi-rs/canvas` + raw text + metadata + lifecycle + typed errors)
- `02-02-generate-PLAN.md` — `src/generate/` (AST walk + shared numbering bank + DOCX OOXML output)
- `02-03-publish-scaffold-PLAN.md` — tsdown dual-publish config + `exports` map + `src/index.ts` public exports + install-matrix fixtures + `publint` + `attw` in CI
- `02-01` and `02-02` run truly in parallel (no shared files; both depend only on the frozen `src/ast/`). `02-03` waits on both to finish so install-matrix fixtures can import the real `openPdf` and `generateDocx`.

**`extract/` design:**
- pdfjs-dist v5 import path: **`pdfjs-dist/legacy/build/pdf.mjs`** (only Node-safe entry).
- Worker mode: **`disableWorker: true`** on `getDocument(...)`. Synchronous-ish path. Avoids worker-bundling complexity in dual ESM+CJS publish and the Next.js install-matrix fixture.
- CanvasFactory: custom `NodeCanvasFactory` backed by `@napi-rs/canvas` — `create(width, height)`, `reset(canvas, w, h)`, `destroy(canvas)`. Passed to `getDocument({ canvasFactory })`.
- **Image data scope: only `hasImages: boolean` on `RawPage`. NO `getPageImages(n)` API in Phase 2.** Image-byte extraction deferred to Phase 3/4.
- Public API: `openPdf` exported from `src/index.ts` as part of public package API starting Phase 2 (same time as `generateDocx`).

**`generate/` design — shared abstract numbering bank — list styles in v1:**
1. Bullet (unordered)
2. Decimal (1, 2, 3) — ordered default
3. Lower-alpha (a, b, c)
4. Lower-roman (i, ii, iii)
5. Upper-roman (I, II, III)

All five defined **once** as abstract numbering definitions at `Document` construction. Each list style has exactly **one** concrete numbering instance reused by every list of that style. Verified rendering in MS Word desktop **and** Word Online (manual on release tags; CI verification via OOXML XPath assertions).

**Equations:** `TextRun.equation === true` → plain-text LaTeX inside monospace `TextRun` (font: `Consolas`, fallback `Courier New`). No OMML.

**Source-blindness:** generator never branches on `PageContent.source`. Enforced by a unit test that runs the same hand-built AST through `generateDocx` twice with `source` mutated between `"deterministic"` and `"llm"` and asserts byte-streams identical.

**DOCX verification:**
- CI: unzip DOCX (it's a zip), parse `word/document.xml` + `word/numbering.xml` + `word/_rels/document.xml.rels`, XPath/structural assertions.
- Manual: "opens in Word desktop AND Word Online" — release checklist item only. CI does NOT run LibreOffice / MS Office.
- Round-trip tools (mammoth) NOT used.

**Typed errors from `extract/`** — custom `Error` subclasses with discriminating `.code` literal field, throw not return:
- `PdfEncryptedError` (code `pdf_encrypted`) — EXT-07
- `PdfOpenError` (code `pdf_open_failed`) — generic open/parse failure (wraps pdfjs error)

**Test fixtures (PDFs):**
- License-clean real samples committed now: US-government public-domain (NIST, GAO, CDC), arXiv CC-BY, Project Gutenberg (CC0), synthetic.
- `tests/fixtures/pdf/MANIFEST.md` mandatory: origin URL, license, what it tests, one-line provenance.
- Encrypted PDF fixture: synthetic with known password.
- Memory stress fixture: programmatically-generated 200-page PDF (script committed; PDF gitignored or LFS).

**Test fixtures (DOCX / hand-built ASTs):**
- Hand-built `DocumentAST` fixtures in `tests/fixtures/ast/*.ts` as plain TypeScript modules reusing Zod-derived types.
- Image fixtures: one tiny committed PNG in `tests/fixtures/img/` referenced via `fs.readFileSync`.

**Install matrix (DIST-04):**
- `pnpm pack` produces a tarball; three fixture apps under `tests/install-matrix/` consume it:
  - `cjs/` — `"type": "commonjs"`, smoke script `require('pdf-to-docx')` calls `generateDocx`.
  - `esm/` — `"type": "module"`, smoke script `import { generateDocx, openPdf }`.
  - `nextjs/` — minimal Next.js app importing `generateDocx` from a route handler; `next build` must succeed.
- CI job depends on build step. Tarball produced once, installed into each fixture via **`npm install <tarball>`** (npm, not pnpm, in fixtures — mirror what consumers do).
- `publint` + `@arethetypeswrong/cli` kept as additional belt-and-suspenders in `prepublishOnly`.

**Memory stress test (SC#2):**
- Phase 2 ships `pnpm test:mem` script: generate (or cache) 200-page PDF; run `openPdf → iterate → page.cleanup() → pdfDocument.destroy()` cycle 5 times, recording `process.memoryUsage().rss` between iterations; assert `(max − min) / median ≤ 20%`.
- CI runs on Linux only, does **not** fail PR in Phase 2 (logs + uploads artifact). Phase 7 promotes to release-blocker.

### Claude's Discretion

- Exact `NodeCanvasFactory` implementation file shape (own wrapper vs reuse pdfjs v5's built-in).
- Internal module structure within `src/extract/` and `src/generate/` (file boundaries, naming).
- The specific OOXML XPath/structural assertion library (chosen below: `fast-xml-parser`).
- The exact memory-stress threshold formula and reporting format.
- The synthetic-PDF generator script's content choices (must hit ≥200 pages; content shape is researcher's call — recommended below).
- Whether to expose any additional internal helpers from `src/extract/` for tests.
- Test framework specifics within the already-locked vitest 4.

### Deferred Ideas (OUT OF SCOPE for Phase 2)

- Image-byte extraction API (`getPageImages(n)`).
- OMML equation support.
- pdfjs worker enabled with bundled worker file.
- Headless LibreOffice / MS Office CI verification.
- Browser build.
- Promoting memory stress test to release-blocker.

---

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| **EXT-01** | `openPdf(input: string \| Buffer)` opens local PDF via pdfjs-dist v5 legacy + `@napi-rs/canvas` CanvasFactory | §`extract/` API surface + §pdfjs-dist v5 patterns below |
| **EXT-02** | `getRawPage(n)` exposes text items + drawing operators + `hasImages` | §pdfjs-dist v5 patterns; `page.getTextContent()` and `page.getOperatorList()` |
| **EXT-03** | `renderPage(n, dpi)` returns PNG Buffer at given DPI (default 200) | §pdfjs-dist v5 rasterization; `viewport.scale = dpi / 72` |
| **EXT-04** | `getRawText(n)` returns concatenated raw text via `getTextContent()` | Same `getTextContent()` call as EXT-02, joined |
| **EXT-05** | `extractDocumentMetadata()` reads PDF info dict | `pdfDocument.getMetadata()` returns `{ info, metadata }` |
| **EXT-06** | Resource lifecycle: `page.cleanup()` per page; `pdfDocument.destroy()` on close — verified by 5-iter RSS test | §memory-stress methodology |
| **EXT-07** | Encrypted PDFs fail with typed error | §`PasswordException` handling; `PdfEncryptedError` |
| **GEN-01..03** | Walker; heading/paragraph emission with TextRun mapping | §docx API; `Paragraph`/`HeadingLevel`/`TextRun`/`AlignmentType` |
| **GEN-04** | Single shared abstract numbering bank with per-list-style concrete instance | §docx numbering deep-dive below |
| **GEN-05** | Tables with col/row span; nested `Block[]` cells | §docx `Table`/`TableRow`/`TableCell`; `columnSpan`/`rowSpan` props |
| **GEN-06** | Image → `ImageRun` inside `Paragraph` with optional pt dimensions | §docx `ImageRun` |
| **GEN-07** | Page break → `PageBreak`; horizontal rule → empty paragraph with bottom border | §docx `Paragraph` border config |
| **GEN-08** | Hyperlinks via `ExternalHyperlink` from `TextRun.href` | §docx `ExternalHyperlink` |
| **GEN-09** | Equations → plain-text LaTeX in monospace `TextRun` | Direct: `new TextRun({ text, font: "Consolas" })` |
| **GEN-10** | Document metadata populated from `DocumentMetadata` | §docx `Document.creator/title/description/keywords` (`Document` constructor properties) |
| **GEN-11** | Generator source-blind — never branches on `PageContent.source` | §source-blindness golden test |
| **API-06** | Dual ESM+CJS via tsdown; types correct under `publint` + `attw` | Already wired in Phase 1; Phase 2 *proves* it via install-matrix |
| **DIST-04** | Install-matrix in CJS, ESM, Next.js | §install-matrix design |

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|--------------|----------------|-----------|
| PDF byte ingestion (file/Buffer → loaded doc) | Node runtime / `extract/` | — | Only pdfjs-dist consumer; isolated I/O boundary |
| Per-page structured layout extraction | `extract/` | — | Owns text-item/drawing-op shape |
| Per-page rasterization (PNG bytes for LLM input later) | `extract/` (pdfjs render + `@napi-rs/canvas`) | — | Single canvas-using surface |
| Raw text for validation (Phase 4 consumer) | `extract/` (`getTextContent`) | — | Same parser instance — free |
| Document metadata read | `extract/` (`getMetadata`) | — | One-shot at document open |
| Resource lifecycle (cleanup/destroy) | `extract/` | — | Each consumer must call `page.cleanup()` after page; document owner calls `destroy()` |
| AST → DOCX rendering | `generate/` | — | Source-blind; reads AST only |
| OOXML emission (XML serialization, zip packaging) | `docx` library (delegated) | `generate/` | We don't hand-roll OOXML; library owns it |
| Public package surface (`openPdf`, `generateDocx`) | `src/index.ts` | — | Single re-export point |
| Build/format/exports map correctness | `tsdown` + `package.json` exports + `publint` + `attw` | — | Build-time concern only |
| Consumer install verification | install-matrix fixture apps | CI | Run after build; gated job |
| Memory discipline verification | `pnpm test:mem` script + CI artifact | — | Logged, not blocking in Phase 2 |

---

## Standard Stack

### Core (all already in `CLAUDE.md`'s recommended stack; versions verified via `npm view` 2026-05-12)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| **pdfjs-dist** | `5.7.284` `[VERIFIED: npm registry]` | PDF parsing + rasterization | Mozilla's reference stack; v5 ships own `NodeCanvasFactory` that dynamically `require()`s `@napi-rs/canvas`. ESM-only — must use `pdfjs-dist/legacy/build/pdf.mjs` in Node. |
| **@napi-rs/canvas** | `1.0.0` `[VERIFIED: npm registry]` | Canvas backend | Prebuilt N-API binaries (macOS/Linux/Windows/musl/arm64), no `node-gyp`. pdfjs-dist v5's NodeCanvasFactory imports it via `require("@napi-rs/canvas")` — keep it as a direct dep (not optional) so consumers get a working install. |
| **docx** (dolanmiu) | `9.6.1` `[VERIFIED: npm registry]` | DOCX generation | Declarative AST-style API; built-in `Document.numbering.config` for the shared-bank pattern; native `ExternalHyperlink`, `Table` with `columnSpan`/`rowSpan`, `ImageRun`, `PageBreak`. |
| **zod** | `^4.4.x` (already a dep) | Schema validation (re-used from Phase 1) | AST contract is already Zod-defined in `src/ast/schema.ts` — no new schemas in Phase 2. |

### Supporting (NEW for Phase 2)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| **fast-xml-parser** | `5.8.0` `[VERIFIED: npm registry]` | Parse `document.xml` / `numbering.xml` in DOCX verification tests | Pure-JS, fast, supports XPath-ish element traversal via a JS object representation. No native deps. Sane for CI. Already widely used for OOXML inspection. (Alternative: `@xmldom/xmldom` + `xpath` — see Alternatives table.) |
| **jszip** | `3.10.1` `[VERIFIED: npm registry]` | Unzip `.docx` (which is a ZIP) in verification tests | The `docx` library's own `Packer.toBuffer()` produces a Buffer we then need to read as a zip; `jszip` is the simplest robust unzip. (Alternative: Node 22's native `node:zlib` + manual zip parsing — way more work.) |
| **pdf-lib** | `1.17.1` `[VERIFIED: npm registry]` | Dev-only fixture generator (synthetic encrypted PDF for EXT-07; synthetic 200-page PDF for `pnpm test:mem`) | **`devDependencies` only — NEVER imported from `src/`.** Explicitly listed under "What NOT to Use for parsing" in CLAUDE.md, but the rationale (it's a writer, not a parser) means it's *perfect* as a writer for fixtures. We commit the generator script; the output PDF is gitignored or `.lfs`. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `fast-xml-parser` | `@xmldom/xmldom` + `xpath` | Real XPath, more verbose. We do not need real XPath — assertions are structural (find one element by tag + attribute). `fast-xml-parser`'s JS-object output works with vitest matchers. |
| `jszip` | `adm-zip`, `node-stream-zip` | `jszip` is pure-JS, no native deps, smallest surface for unzip-and-read. `adm-zip` has CVEs historically; `node-stream-zip` is streaming-oriented (overkill for in-memory test buffers). |
| `pdf-lib` for fixtures | `pdfkit` | Both are dev-only. `pdf-lib` is TypeScript-native and easier for the encrypted-PDF fixture (it supports password encryption). `pdfkit` is also fine; choosing `pdf-lib` for tighter type fit. |
| pdfjs v5's built-in `NodeCanvasFactory` | Custom `NodeCanvasFactory` class in `src/extract/canvas-factory.ts` | The built-in factory is sufficient for v1. A custom factory is only required if we need to (a) inject mocked canvases for tests, or (b) instrument for memory tracking. Recommendation: start with the built-in; add a custom factory only if memory-stress assertions require finer instrumentation. |

**Installation (Phase 2 additions):**

```bash
pnpm add pdfjs-dist@^5.7 @napi-rs/canvas@^1.0 docx@^9.6
pnpm add -D fast-xml-parser@^5.8 jszip@^3.10 pdf-lib@^1.17
```

**Version verification (run before locking plans):**

```bash
npm view pdfjs-dist version       # 5.7.284 verified 2026-05-12
npm view @napi-rs/canvas version  # 1.0.0   verified 2026-05-12
npm view docx version             # 9.6.1   verified 2026-05-12
npm view fast-xml-parser version  # 5.8.0   verified 2026-05-12
npm view jszip version            # 3.10.1  verified 2026-05-12
npm view pdf-lib version          # 1.17.1  verified 2026-05-12
```

---

## Architecture Patterns

### System Architecture Diagram

```
┌──────────────────────────────────────────────────────────────────────────┐
│                          src/extract/   (the only pdfjs-dist consumer)    │
│                                                                            │
│   string|Buffer  ─►  openPdf()  ─►  PdfHandle { numPages, ...accessors }  │
│                          │                                                 │
│        ┌─────────────────┼────────────────────┬──────────────────┐         │
│        ▼                 ▼                    ▼                  ▼         │
│   getRawPage(n)    renderPage(n,dpi)    getRawText(n)   extractMetadata() │
│        │                 │                    │                  │         │
│        ▼                 ▼                    ▼                  ▼         │
│   RawPage            PNG Buffer          string             DocumentMeta  │
│   { items[],          (200 DPI                              { title?,    │
│     drawingOps[],      default)                               author?,    │
│     hasImages,                                                subject?,   │
│     pageNumber }                                              keywords?,  │
│        │                                                      creator? }  │
│        │                                                                   │
│        ▼ (after caller is done)                                            │
│   page.cleanup()                                                           │
│                                                                            │
│   close() ─► pdfDocument.destroy()                                         │
│                                                                            │
│   throws: PdfEncryptedError | PdfOpenError                                 │
└──────────────────────────────────────────────────────────────────────────┘

           (Phase 3 will consume RawPage; Phase 4 the PNG; Phase 5 the metadata.)

┌──────────────────────────────────────────────────────────────────────────┐
│                          src/generate/   (source-blind AST walker)        │
│                                                                            │
│   DocumentAST  ─►  generateDocx(ast, output)                              │
│        │                  │                                                │
│        │                  ▼                                                │
│        │           ┌──────────────────────────────────────────┐            │
│        │           │  Document {                              │            │
│        │           │    creator, title, subject, keywords,    │  ←  from   │
│        │           │    numbering: { config: [5 styles] },    │  metadata  │
│        │           │    sections: [{ children: [...blocks] }] │            │
│        │           │  }                                       │            │
│        │           └──────────────────────────────────────────┘            │
│        │                  │                                                │
│        │     ┌────────────┼────────────┬────────────┬─────────┬─────────┐  │
│        ▼     ▼            ▼            ▼            ▼         ▼         ▼  │
│   heading paragraph     list         table       image  pageBreak  hr     │
│     │       │             │            │            │       │        │     │
│   HeadingL Paragraph  Paragraph     Table        Paragraph PageBreak Paragr│
│   evel +    +runs[]  +numbering:    +TableRow[]  +ImageRun +(in     +bottom│
│   runs[]   +align    {ref,level,    +TableCell    inside    para)   border │
│            +indent    instance}     w/cols/rows                            │
│                                                                            │
│        ↓ (Packer.toBuffer)                                                 │
│   ZIP archive  ►  output (path or Buffer)                                  │
│   • word/document.xml                                                      │
│   • word/numbering.xml      (5 abstractNum + 5 num references)             │
│   • word/_rels/document.xml.rels   (hyperlinks)                            │
│   • docProps/core.xml       (metadata)                                     │
└──────────────────────────────────────────────────────────────────────────┘

           Verification (CI):  Buffer → jszip → fast-xml-parser → assert
           Verification (manual, release tags): open in Word desktop + Online
```

### Recommended Project Structure

```
src/
├── ast/                          # frozen Phase 1
│   ├── schema.ts
│   ├── types.ts
│   └── index.ts
├── extract/                      # NEW Phase 2  (Plan 02-01)
│   ├── index.ts                  # public surface: openPdf
│   ├── pdfjs-loader.ts           # legacy import wrapper, GlobalWorkerOptions stub if needed
│   ├── pdf-handle.ts             # PdfHandle class: numPages, getRawPage, renderPage, getRawText, extractMetadata, close
│   ├── raw-page.ts               # RawPage type + extraction from page.getTextContent + page.getOperatorList
│   ├── rasterize.ts              # renderPage: viewport @ scale=dpi/72, NodeCanvasFactory, canvas.toBuffer("image/png")
│   ├── canvas-factory.ts         # (optional, only if we override pdfjs's built-in)
│   ├── errors.ts                 # PdfEncryptedError, PdfOpenError
│   └── extract.test.ts
├── generate/                     # NEW Phase 2  (Plan 02-02)
│   ├── index.ts                  # public surface: generateDocx
│   ├── docx-builder.ts           # top-level Document assembly + sections + metadata
│   ├── numbering-bank.ts         # 5 abstract numbering definitions + list-instance counter
│   ├── render-block.ts           # discriminated union dispatch over Block (uses assertNever)
│   ├── render-runs.ts            # TextRun[] → docx TextRun[] (bold/italic/href/equation)
│   ├── render-table.ts           # TableBlock → docx Table; colSpan→columnSpan, rowSpan→rowSpan
│   ├── render-image.ts           # ImageBlock → ImageRun-in-Paragraph
│   └── generate.test.ts
├── index.ts                      # public exports (existing) + add: openPdf, generateDocx, error classes
└── ...

tests/
├── fixtures/
│   ├── pdf/                      # license-clean real PDFs + MANIFEST.md
│   │   ├── MANIFEST.md
│   │   ├── clean-single-column.pdf      (e.g., CDC public domain)
│   │   ├── encrypted-known-password.pdf (synthetic via pdf-lib)
│   │   └── ...
│   ├── pdf-scripts/
│   │   └── make-200-page.ts      # pdf-lib script; output gitignored
│   ├── ast/
│   │   ├── golden-heading.ts
│   │   ├── golden-lists.ts       # exercises all 5 numbering styles
│   │   ├── golden-table-spans.ts
│   │   ├── golden-image.ts
│   │   └── golden-full.ts
│   └── img/
│       └── tiny.png              # ~100 bytes, committed
├── install-matrix/
│   ├── cjs/         (package.json type:commonjs)
│   ├── esm/         (package.json type:module)
│   └── nextjs/      (next 15, app router, route handler)
└── mem/
    └── stress.test.ts            # invoked by pnpm test:mem; not in default vitest run
```

### Pattern 1: pdfjs-dist v5 Legacy Build in Node

**What:** Open a PDF in a Node-only library without worker bundling complexity.
**When to use:** Any Node-side pdfjs invocation. We use it once, in `src/extract/pdfjs-loader.ts`.

```typescript
// Source: https://github.com/mozilla/pdf.js/blob/master/examples/node/pdf2png/pdf2png.mjs
// [CITED: pdfjs-dist v5 official Node example]
import {
  getDocument,
  PasswordResponses,
  // verifyType-only imports for our typed-error wrapper:
  // (pdfjs does NOT export PasswordException class publicly — we detect via `name === "PasswordException"`
  //  and the `code` property which is one of PasswordResponses values)
} from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "node:fs";

export async function openInternal(input: string | Buffer | Uint8Array) {
  const data =
    typeof input === "string"
      ? new Uint8Array(readFileSync(input))
      : input instanceof Buffer
        ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
        : input;

  // disableWorker: true → synchronous-ish; no GlobalWorkerOptions.workerSrc needed in Node legacy build.
  // useSystemFonts/standardFontDataUrl/cMapUrl are passed if our fixture corpus needs them.
  // (For Phase 2 we keep it minimal; revisit per corpus failures.)
  const loadingTask = getDocument({
    data,
    disableWorker: true,
    useSystemFonts: true,
    // standardFontDataUrl: ...,  // add if pdfjs warns about missing standard fonts in CI
    // cMapUrl: ...,
  });

  // PasswordException handling:
  loadingTask.onPassword = (reason: number) => {
    // reason is one of PasswordResponses.NEED_PASSWORD (1) or INCORRECT_PASSWORD (2)
    // We do NOT prompt — we abort by NOT supplying a password. pdfjs will reject the loadingTask.promise
    // with a PasswordException whose `code` matches `reason`.
  };

  try {
    return await loadingTask.promise;  // returns PDFDocumentProxy
  } catch (err) {
    if (err && typeof err === "object" && (err as { name?: string }).name === "PasswordException") {
      throw new PdfEncryptedError("PDF is password-protected");
    }
    throw new PdfOpenError(`Failed to open PDF: ${(err as Error).message}`, { cause: err });
  }
}
```

**Note on `disableWorker`:** with `disableWorker: true` and the **legacy** build path, pdfjs runs the parser on the main thread; `GlobalWorkerOptions.workerSrc` is not consulted. `[VERIFIED: mozilla/pdf.js examples/node + multiple Snyk advisor entries]` — this is the documented Node pattern. If a future pdfjs minor introduces a warning, set `GlobalWorkerOptions.workerSrc = ""` (empty string stub) as a belt-and-suspenders fallback.

### Pattern 2: CanvasFactory Integration

**What:** Give pdfjs the ability to allocate a canvas for rendering. v5 ships a built-in `NodeCanvasFactory` that `require()`s `@napi-rs/canvas`.

**When to use:** Every `page.render()` call needs a canvas. The factory is reused per render.

```typescript
// Source: pdfjs-dist v5 src/display/canvas_factory.js + src/display/node_utils.js
// [CITED: github.com/mozilla/pdf.js (master, 2026)]

// OPTION A (recommended for v1): use pdfjs's own factory, accessed via pdfDocument.canvasFactory.
//   pdfjs auto-detects Node and uses its bundled NodeCanvasFactory, which require()s @napi-rs/canvas.
//   Because @napi-rs/canvas is a direct dep of our package, the require() resolves cleanly.

const pdfDocument = await openInternal(input);   // see Pattern 1
const canvasFactory = pdfDocument.canvasFactory; // ← v5 exposes this on the doc handle
const page = await pdfDocument.getPage(pageNumber);
const viewport = page.getViewport({ scale: dpi / 72 });
const { canvas, context } = canvasFactory.create(viewport.width, viewport.height);

await page.render({ canvasContext: context, viewport, canvasFactory }).promise;

const pngBuffer = canvas.toBuffer("image/png");  // @napi-rs/canvas Canvas method

// Cleanup:
canvasFactory.destroy({ canvas, context });
page.cleanup();
```

```typescript
// OPTION B (only if we need custom instrumentation, e.g., per-page memory accounting):
// Implement a custom CanvasFactory matching the BaseCanvasFactory shape.

import { createCanvas, type Canvas, type SKRSContext2D } from "@napi-rs/canvas";

export interface CanvasAndContext {
  canvas: Canvas;
  context: SKRSContext2D;
}

export class NodeCanvasFactory {
  create(width: number, height: number): CanvasAndContext {
    if (width <= 0 || height <= 0) {
      throw new Error("Invalid canvas dimensions");
    }
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d");
    return { canvas, context };
  }

  reset(canvasAndContext: CanvasAndContext, width: number, height: number): void {
    if (width <= 0 || height <= 0) {
      throw new Error("Invalid canvas dimensions");
    }
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }

  destroy(canvasAndContext: CanvasAndContext): void {
    // Zero out for GC hint:
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
    // No explicit .destroy() on @napi-rs/canvas Canvas; reliance on GC.
  }
}

// Passed via getDocument({ canvasFactory: new NodeCanvasFactory() }).
```

**Recommendation for plan:** start with OPTION A. Only fall back to OPTION B if (a) the 200-page memory-stress test reveals leakage that requires manual instrumentation, or (b) tests need to inject a mock canvas. Document this decision in 02-01-PLAN.md.

### Pattern 3: RawPage Extraction

**What:** Pull text items, drawing operators, and `hasImages` flag from a pdfjs page in a single pass.
**When to use:** Once per page in `getRawPage(n)`. Designed for Phase 3's deterministic backbone to consume.

```typescript
// [CITED: pdfjs-dist v5 API — page.getTextContent(), page.getOperatorList(), OPS enum]

import { OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

export async function getRawPage(pdfDocument, pageNumber: number) {
  const page = await pdfDocument.getPage(pageNumber);

  // 1. Text items (one per pdfjs "item": a run of consistent font/style)
  const textContent = await page.getTextContent({
    // includeMarkedContent: false,  // default; we don't need marked-content tagging in v1
    // normalizeWhitespace: false,   // we preserve exact text — DET-XX needs faithful spacing
  });
  // textContent.items: TextItem[] — each has str, transform[6], width, height, fontName, hasEOL
  // Convert pdfjs transform matrix to x/y by reading transform[4] (x) and transform[5] (y).
  // Font flags live in textContent.styles[item.fontName].fontFamily and on the operator side.

  // 2. Drawing operators (for triage's table-line detection in Phase 3)
  const opList = await page.getOperatorList();
  // opList.fnArray: number[] — operator codes; map via pdfjs's OPS enum
  // opList.argsArray: any[][] — args per op
  // Iterate looking for OPS.rectangle, OPS.constructPath, OPS.moveTo/lineTo etc. for rects + line segments.
  // Note: OPS enum values can shift between pdfjs majors; always use OPS.X by name, never literals.

  // 3. hasImages — paint-image operators in the operator list
  const hasImages =
    opList.fnArray.includes(OPS.paintImageXObject) ||
    opList.fnArray.includes(OPS.paintInlineImageXObject) ||
    opList.fnArray.includes(OPS.paintImageMaskXObject);

  return { pageNumber, items: /* mapped */, drawingOps: /* mapped */, hasImages };
}
```

### Pattern 4: docx Shared Numbering Bank — THE Phase 2 Discipline

**What:** Declare all five list styles once at `Document` construction, then reference them from paragraphs with a per-list-instance counter to make each ordered list restart at 1.

**When to use:** Every list block in the generator.

```typescript
// Source: https://github.com/dolanmiu/docx/blob/master/demo/29-numbered-lists.ts
// Source: https://github.com/dolanmiu/docx/blob/master/docs/usage/numbering.md
// [CITED: dolanmiu/docx 9.x docs]

import {
  Document, Paragraph, TextRun,
  LevelFormat, AlignmentType, convertInchesToTwip,
} from "docx";

// One shared bank, declared ONCE at Document construction.
// Each reference covers level 0 only for v1; sub-levels can be added later
// without changing the reference identifier (additive, not breaking).
const NUMBERING_BANK = {
  config: [
    {
      reference: "p2d-decimal",
      levels: [{
        level: 0, format: LevelFormat.DECIMAL, text: "%1.",
        alignment: AlignmentType.START,
        style: { paragraph: { indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.18) } } },
      }],
    },
    {
      reference: "p2d-lower-alpha",
      levels: [{
        level: 0, format: LevelFormat.LOWER_LETTER, text: "%1.",
        alignment: AlignmentType.START,
        style: { paragraph: { indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.18) } } },
      }],
    },
    {
      reference: "p2d-lower-roman",
      levels: [{
        level: 0, format: LevelFormat.LOWER_ROMAN, text: "%1.",
        alignment: AlignmentType.START,
        style: { paragraph: { indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.18) } } },
      }],
    },
    {
      reference: "p2d-upper-roman",
      levels: [{
        level: 0, format: LevelFormat.UPPER_ROMAN, text: "%1.",
        alignment: AlignmentType.START,
        style: { paragraph: { indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.18) } } },
      }],
    },
    {
      reference: "p2d-bullet",
      levels: [{
        level: 0, format: LevelFormat.BULLET, text: "•",
        alignment: AlignmentType.START,
        style: { paragraph: { indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.18) } } },
      }],
    },
  ],
};

// Per-document instance counter — every time we encounter a new ordered list block,
// allocate the NEXT instance number for that reference so Word restarts numbering at 1.
class NumberingInstanceAllocator {
  private nextInstance: Map<string, number> = new Map();

  allocate(reference: string): number {
    const current = this.nextInstance.get(reference) ?? 0;
    const next = current + 1;
    this.nextInstance.set(reference, next);
    return next;
  }
}

// Block dispatcher:
function listReferenceFor(ordered: boolean, marker?: "decimal" | "lowerAlpha" | "lowerRoman" | "upperRoman" | "bullet") {
  if (!ordered) return "p2d-bullet";
  switch (marker) {
    case "lowerAlpha":  return "p2d-lower-alpha";
    case "lowerRoman":  return "p2d-lower-roman";
    case "upperRoman":  return "p2d-upper-roman";
    case "decimal":
    default:            return "p2d-decimal";
  }
}

function renderListBlock(block: ListBlock, allocator: NumberingInstanceAllocator): Paragraph[] {
  const reference = listReferenceFor(block.ordered);
  const instance = allocator.allocate(reference);
  return block.items.map((item) =>
    new Paragraph({
      children: item.runs.map(renderRun),
      numbering: { reference, level: item.level, instance },
    })
  );
}

// Top-level Document construction:
const doc = new Document({
  creator: ast.metadata.creator,
  title: ast.metadata.title,
  description: ast.metadata.subject,
  keywords: ast.metadata.keywords?.join(", "),
  numbering: NUMBERING_BANK,
  sections: [{ properties: {}, children: /* walked blocks */ }],
});

// Serialize:
const buffer = await Packer.toBuffer(doc);
```

**Key insight:** the `Block` AST in `src/ast/schema.ts` does NOT carry a sub-marker (`decimal` vs `lowerAlpha` vs `lowerRoman` vs `upperRoman`) — only `ordered: boolean`. **Decision for Phase 2:** all ordered lists default to `decimal`. The four extra ordered styles (lowerAlpha/lowerRoman/upperRoman) are still defined in the bank so that **Phase 3 (deterministic detection of `a)`/`i.` markers) or Phase 4 (LLM-emitted style hints) can switch references without changing `Document` construction** — the bank is a forward-compatible scaffold. If the planner sees value in extending the AST to carry the marker now (additive, non-breaking — would be an optional `listStyle?: "decimal"|"lowerAlpha"|...` on `ListBlockSchema`), flag in plan but do NOT do it inside Phase 2 without an AST-amendment decision.

### Pattern 5: Tables with col/row span

```typescript
// [CITED: docx 9.x API]
import { Table, TableRow, TableCell, WidthType } from "docx";

function renderTable(block: TableBlock): Table {
  return new Table({
    rows: block.rows.map((row) =>
      new TableRow({
        children: row.cells.map((cell) =>
          new TableCell({
            children: cell.blocks.flatMap(renderBlock),  // recursive — nested blocks
            columnSpan: cell.colSpan,                    // maps AST.colSpan → docx columnSpan
            rowSpan: cell.rowSpan,
            // header? — for header rows, use TableRow.tableHeader: true instead per-cell
          })
        ),
      })
    ),
    width: { size: 100, type: WidthType.PERCENTAGE },
  });
}
```

**Note:** AST uses `colSpan`/`rowSpan`; docx 9 uses `columnSpan`/`rowSpan`. The renaming is the renderer's job.
The AST `header?: boolean` on a cell is a hint; for v1, surface it by wrapping cell text in bold. (A proper "tableHeader on the row" path requires us to detect "all cells in row have header=true" — defer to a follow-up if needed.)

### Pattern 6: Hyperlinks via ExternalHyperlink

```typescript
// [CITED: docx 9.x API]
import { ExternalHyperlink, TextRun } from "docx";

function renderRunWithLink(run: TextRun) {
  if (run.href) {
    return new ExternalHyperlink({
      link: run.href,
      children: [renderPlainRun(run)],  // TextRun without href; styled child
    });
  }
  return renderPlainRun(run);
}
```

`ExternalHyperlink` emits a hyperlink relationship into `word/_rels/document.xml.rels` and a `<w:hyperlink r:id="rId#">` element in `document.xml`.

### Pattern 7: Page Break and Horizontal Rule

```typescript
// [CITED: docx 9.x API]
import { Paragraph, PageBreak, BorderStyle } from "docx";

// Page break: standalone Paragraph containing only a PageBreak
function renderPageBreak(): Paragraph {
  return new Paragraph({ children: [new PageBreak()] });
}

// Horizontal rule: empty paragraph with a bottom border
function renderHorizontalRule(): Paragraph {
  return new Paragraph({
    border: {
      bottom: { color: "auto", space: 1, style: BorderStyle.SINGLE, size: 6 },
    },
  });
}
```

### Pattern 8: Image (ImageRun inside Paragraph)

```typescript
// [CITED: docx 9.x API]
import { ImageRun, Paragraph } from "docx";

function renderImageBlock(block: ImageBlock): Paragraph {
  // AST stores data as Uint8Array (Buffer at runtime); docx accepts Buffer/ArrayBuffer.
  return new Paragraph({
    children: [
      new ImageRun({
        data: Buffer.from(block.data),
        transformation: {
          // Convert pt to EMU at point→EMU = 12700; or use docx's built-in helpers.
          // For points input we can pass: width: ptToEmu(block.widthPt), height: ptToEmu(block.heightPt)
          // Or fall back to reasonable defaults (e.g., 400×300 px) if dimensions missing.
          width: block.widthPt ?? 400,
          height: block.heightPt ?? 300,
        },
        type: block.mimeType === "image/jpeg" ? "jpg" : block.mimeType === "image/png" ? "png" : "png",
      }),
    ],
  });
}
```

`ImageRun` accepts `type: "jpg" | "png" | "gif" | "bmp" | "svg"`. Default to `"png"` for unknown MIME.

### Anti-Patterns to Avoid

- **Per-list-instance fresh abstract numbering definitions.** Re-declaring `Document.numbering.config` per list will produce *N* `<w:abstractNum>` elements and Word will renumber every list together. The shared bank + `Paragraph.numbering.instance` is the correct pattern. **This is the most common docx footgun.**
- **Branching on `PageContent.source` in `generate/`.** Forbidden by GEN-11; enforced by a byte-equality test.
- **Importing pdfjs-dist from anywhere other than `src/extract/`.** Phase 2 establishes `extract/` as the sole pdfjs consumer; downstream phases (Phase 3 deterministic, Phase 4 LLM) call `getRawPage`/`renderPage`, never `getDocument` directly.
- **Calling `page.cleanup()` before all consumers have finished with `RawPage`.** `RawPage` returned by `getRawPage` must be **fully synchronous** in its consumed shape — no lazy pdfjs proxies retained — so the caller can `page.cleanup()` immediately after the call returns.
- **Using `pdfjs-dist`'s default (non-legacy) entry from `src/`.** The default entry assumes a browser DOM and breaks in Node.
- **Using `@napi-rs/canvas` Canvas.toDataURL().** Use `canvas.toBuffer("image/png")` — faster, no base64 trip.
- **Setting `GlobalWorkerOptions.workerSrc` to a real path in legacy + Node.** Either rely on `disableWorker: true` (chosen path) OR set `workerSrc = ""` as a stub — never to a real worker file we then don't ship.
- **Using `mammoth` or other round-trip parsers as DOCX verification.** They normalize/drop numbering nuances; we'd be verifying a normalized view, not the OOXML we shipped.
- **Calling `pdfDocument.destroy()` while a `page.render()` promise is in flight.** Always `await` the render and `await page.cleanup()` before `destroy()`. Add a finalizer that the test harness can call.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| PDF text/layout/op extraction | A pdf parser | `pdfjs-dist` v5 | Locked decision. Browser-engine-quality parser. |
| Canvas in Node | `canvas` (Cairo) | `@napi-rs/canvas` | Cairo requires native build. Banned by CLAUDE.md. |
| DOCX OOXML emission | Hand-writing `<w:p>` XML | `docx` (dolanmiu) | Six thousand edge cases; numbering alone is a swamp. |
| Numbering restart logic | Custom `numId` allocator | docx's `numbering.config` + `Paragraph.numbering.instance` | docx serializes both `<w:abstractNum>` and `<w:num>` correctly. Hand-rolling is the #1 way to ship broken DOCX. |
| ZIP read in tests | `node:zlib` + manual zip parsing | `jszip` | Pure JS, zero deps, two API calls (`loadAsync`, `file().async("string")`). |
| XML traversal in tests | Regex against XML | `fast-xml-parser` | Regex against XML is the canonical bad idea. |
| Encrypted-PDF fixture | A real encrypted PDF from the wild | `pdf-lib` synthetic with known password | Deterministic, license-clean, reproducible. |
| 200-page memory-stress fixture | A 200-page PDF committed to git | `pdf-lib` synthetic generator script (committed) + gitignored output | Keeps repo small; generator is the source of truth. |
| `Paragraph.alignment` mapping | A custom mapper | `AlignmentType.LEFT / CENTER / RIGHT / JUSTIFIED` | Direct passthrough. |
| Document metadata serialization to `docProps/core.xml` | Hand-writing `<cp:coreProperties>` | `new Document({ creator, title, description, keywords })` | docx populates `docProps/core.xml` automatically. |

**Key insight:** the `extract/` module is *opinionated about pdfjs's quirks but otherwise thin* — almost all of its complexity is in lifecycle discipline and typed-error mapping. The `generate/` module is *almost entirely a discriminated-union dispatch* — the docx library handles every OOXML correctness concern. The single piece of real cleverness Phase 2 owns is the **shared numbering bank with per-instance counter**.

---

## Common Pitfalls

### Pitfall 1: pdfjs v5 default entry blows up in Node

**What goes wrong:** Importing `from "pdfjs-dist"` directly fails or warns about DOM access.
**Why it happens:** The default entry is browser-targeted; the Node-safe entry is the legacy build at `pdfjs-dist/legacy/build/pdf.mjs`.
**How to avoid:** A single `src/extract/pdfjs-loader.ts` is the *only* file that imports from pdfjs. Lint rule (or code review): no other file in `src/` may import `pdfjs-dist`.
**Warning signs:** "ReferenceError: document is not defined" at module load; consumer install fails in Next.js.

### Pitfall 2: Word renumbers all lists together

**What goes wrong:** Each ordered list in the output DOCX is numbered as a continuation of the previous ordered list (`1, 2, 3` then `4, 5, 6`).
**Why it happens:** All paragraphs reference the *same* concrete numbering instance, and a fresh `<w:num>` is not emitted per list.
**How to avoid:** Use the `Paragraph.numbering.instance` property; allocate a fresh instance number per list block. docx will emit a fresh `<w:num>` referencing the shared `<w:abstractNum>`.
**Warning signs:** Word/Word Online shows continuous numbering across lists; CI XPath assertion `count(/numbering/num)` fails to match the number of list blocks in the AST.

### Pitfall 3: Memory leak from un-cleaned-up pages

**What goes wrong:** RSS grows monotonically through a 200-page conversion; `pnpm test:mem` shows `max−min > 20% of median`.
**Why it happens:** `page.cleanup()` not called after each page; or render's canvas not destroyed via `canvasFactory.destroy()`; or `pdfDocument.destroy()` skipped on error path.
**How to avoid:** A single `withPage(n, fn)` helper in `src/extract/pdf-handle.ts` that wraps `getPage → fn → finally page.cleanup()`. A `close()` method on PdfHandle that always calls `destroy()`. Wrap external callers' usage with try/finally.
**Warning signs:** `process.memoryUsage().rss` log line trends up across iterations in the stress script.

### Pitfall 4: Encrypted PDF surfaces as a random pdfjs error string

**What goes wrong:** Consumer gets `"PasswordException: ..."` raw error and can't `instanceof`-check it.
**Why it happens:** pdfjs's `PasswordException` class is not part of its public export surface (verified — only `PasswordResponses` enum is exported).
**How to avoid:** Detect via `err.name === "PasswordException"` (the class sets `.name` correctly even if the constructor isn't exported) and the `.code` property matching `PasswordResponses.NEED_PASSWORD` (1) or `INCORRECT_PASSWORD` (2). Re-throw as our `PdfEncryptedError`.
**Warning signs:** EXT-07 test fails because the thrown error is the raw pdfjs class, not `PdfEncryptedError`.

### Pitfall 5: tsdown emits `.mjs` instead of `.js` for ESM

**What goes wrong:** `exports.import.default` points at `./dist/index.js` but tsdown writes `./dist/index.mjs`. `import { generateDocx } from 'pdf-to-docx'` fails with MODULE_NOT_FOUND.
**Why it happens:** tsdown default behavior. Already fixed in Phase 1 via `fixedExtension: false` in `tsdown.config.ts`.
**How to avoid:** Do not change `fixedExtension: false`. The Phase 1 verification record already locks this.
**Warning signs:** `attw` reports types-not-found; install-matrix esm fixture cannot resolve.

### Pitfall 6: Next.js fixture fails because pdfjs-dist drags in a worker

**What goes wrong:** `next build` in the nextjs install-matrix fixture errors with "Cannot resolve 'pdfjs-dist/build/pdf.worker.min.mjs'".
**Why it happens:** Some Next.js bundling paths still scan for the worker file even when we use `disableWorker`.
**How to avoid:** In the nextjs fixture's `next.config.js`, add `serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"]` so Next.js does not try to bundle them into the server build — it lets Node `require` them at runtime, exactly as a normal library consumer would.
**Warning signs:** `next build` fails with Cannot resolve in the nextjs fixture; or runtime "DOMMatrix is not defined" at request time.

### Pitfall 7: AST `Block` discriminator switch is not exhaustive — silent drop

**What goes wrong:** A new variant gets added later; the generator's `switch` doesn't have a case; the block is silently dropped from the DOCX.
**Why it happens:** No `default: return assertNever(block)` in the switch.
**How to avoid:** The Phase 1-shipped `assertNever` MUST be called in the generator's `default` branch. Add a `@ts-expect-error` fixture test that proves the switch fires at compile time when a variant is removed.
**Warning signs:** Generator compiles cleanly even after adding a new Block variant — the safety net is missing.

### Pitfall 8: ImageBlock data type — Buffer vs Uint8Array vs ArrayBuffer

**What goes wrong:** `new ImageRun({ data })` rejects the value because the AST uses `Uint8Array` but docx expects `Buffer`.
**Why it happens:** The Zod schema declares `z.instanceof(Uint8Array)` for portability; Node Buffers *are* Uint8Arrays but docx's typings may be narrower.
**How to avoid:** Always wrap: `data: Buffer.from(block.data)` in the image render. Add a unit test that passes both a Buffer and a Uint8Array.
**Warning signs:** TypeScript compile error on `new ImageRun({ data: block.data })`.

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | `vitest@^4.1` (already installed, Phase 1) |
| Config file | `vitest.config.ts` (already present) |
| Quick run command | `pnpm test` |
| Full suite command | `pnpm test && pnpm typecheck && pnpm lint && pnpm publint && pnpm attw --pack` |
| Memory stress (separate, opt-in) | `pnpm test:mem` (NEW script; not in default `pnpm test`) |
| Install matrix (CI-only) | `pnpm test:install-matrix` (NEW; depends on `pnpm pack`) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| EXT-01 | `openPdf(path)` returns handle with `numPages` | unit | `vitest run src/extract/extract.test.ts -t "openPdf"` | ❌ Wave 0 |
| EXT-02 | `getRawPage(n)` returns items+ops+hasImages | unit + fixture | `vitest run src/extract/extract.test.ts -t "getRawPage"` | ❌ Wave 0 |
| EXT-03 | `renderPage(1, 200)` returns valid PNG Buffer | unit + fixture | `vitest run src/extract/extract.test.ts -t "renderPage PNG"` | ❌ Wave 0 |
| EXT-04 | `getRawText(n)` returns non-empty string for text PDF | unit + fixture | `vitest run src/extract/extract.test.ts -t "getRawText"` | ❌ Wave 0 |
| EXT-05 | `extractDocumentMetadata` returns DocumentMetadata | unit + fixture | `vitest run src/extract/extract.test.ts -t "metadata"` | ❌ Wave 0 |
| EXT-06 | 5-iter RSS spread ≤ 20% on 200-page PDF | stress | `pnpm test:mem` | ❌ Wave 0 |
| EXT-07 | Encrypted PDF throws `PdfEncryptedError` with `.code === "pdf_encrypted"` | unit + fixture | `vitest run src/extract/extract.test.ts -t "encrypted"` | ❌ Wave 0 |
| GEN-01 | generateDocx writes a parseable DOCX Buffer | unit + fixture | `vitest run src/generate/generate.test.ts -t "produces zip"` | ❌ Wave 0 |
| GEN-02 | heading → Paragraph with HeadingLevel | OOXML XPath | `vitest run src/generate/generate.test.ts -t "headings"` | ❌ Wave 0 |
| GEN-03 | paragraph alignment maps correctly | OOXML XPath | `vitest run src/generate/generate.test.ts -t "alignment"` | ❌ Wave 0 |
| GEN-04 | 3+ ordered lists each restart at 1 (own `<w:num>`) | OOXML XPath | `vitest run src/generate/generate.test.ts -t "numbering bank"` | ❌ Wave 0 |
| GEN-05 | table colSpan/rowSpan present in `<w:tc>` props | OOXML XPath | `vitest run src/generate/generate.test.ts -t "table spans"` | ❌ Wave 0 |
| GEN-06 | image emits inline drawing in `<w:r>` | OOXML XPath | `vitest run src/generate/generate.test.ts -t "image"` | ❌ Wave 0 |
| GEN-07 | page break → `<w:br w:type="page"/>` | OOXML XPath | `vitest run src/generate/generate.test.ts -t "page break"` | ❌ Wave 0 |
| GEN-08 | hyperlink relationship resolves via `.rels` | OOXML XPath | `vitest run src/generate/generate.test.ts -t "hyperlink"` | ❌ Wave 0 |
| GEN-09 | equation TextRun rendered in monospace font | OOXML XPath (font attr) | `vitest run src/generate/generate.test.ts -t "equation"` | ❌ Wave 0 |
| GEN-10 | docProps/core.xml has title/creator/keywords | OOXML XPath | `vitest run src/generate/generate.test.ts -t "metadata core"` | ❌ Wave 0 |
| GEN-11 | source-blind — toggling `source` produces byte-identical output | byte-equality | `vitest run src/generate/generate.test.ts -t "source blind"` | ❌ Wave 0 |
| API-06 | publint + attw pass on built artifacts | toolchain | `pnpm publint && pnpm attw --pack` | ✅ Phase 1 |
| DIST-04 | CJS / ESM / Next.js fixtures install + run | install-matrix | `pnpm test:install-matrix` | ❌ Wave 0 |

### Minimal OOXML XPath/Structural Assertion Set

The DOCX is a ZIP. Unzip → parse the four files below → assert with `fast-xml-parser`'s JS-object output.

```typescript
// tests/helpers/docx-inspect.ts
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";

export async function inspectDocx(buffer: Buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const docXml      = await zip.file("word/document.xml")!.async("string");
  const numXml      = await zip.file("word/numbering.xml")!.async("string");
  const relsXml     = await zip.file("word/_rels/document.xml.rels")!.async("string");
  const coreXml     = await zip.file("docProps/core.xml")!.async("string");
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
  return {
    document: parser.parse(docXml),
    numbering: parser.parse(numXml),
    rels: parser.parse(relsXml),
    core: parser.parse(coreXml),
    raw: { docXml, numXml, relsXml, coreXml },
  };
}
```

| Assertion | What to check | Element / attribute |
|-----------|---------------|---------------------|
| Heading style applied | `<w:p>` has `<w:pStyle w:val="Heading1">` (or 2/3/...) | `w:document.w:body.w:p[].w:pPr.w:pStyle.@_w:val` |
| List item numbering | `<w:p>` has `<w:numPr><w:numId w:val=N/><w:ilvl w:val=L/></w:numPr>` | `w:p.w:pPr.w:numPr.w:numId.@_w:val` and `.w:ilvl.@_w:val` |
| Distinct ordered-list restarts | `count(w:numbering.w:num)` ≥ number of ordered-list blocks in AST | iterate `w:numbering.w:num[]`, group by `@_w:numId`, assert distinct numIds for each list |
| Abstract numbering count | Exactly 5 `<w:abstractNum>` elements (one per list style) | `w:numbering.w:abstractNum[]` length === 5 |
| Table gridSpan | `<w:tc>` has `<w:tcPr><w:gridSpan w:val=N/>` when colSpan present | `w:tbl.w:tr[].w:tc[].w:tcPr.w:gridSpan.@_w:val` |
| Table vMerge | `<w:tc>` has `<w:tcPr><w:vMerge w:val="restart"/>` (start) or `<w:vMerge/>` (continue) when rowSpan present | `w:tcPr.w:vMerge` presence + `@_w:val` |
| Hyperlink relationship | `<w:hyperlink r:id="rIdN">` resolves to a `<Relationship Id="rIdN" Target="https://..." Type=".../hyperlink"/>` in `.rels` | join `document.w:hyperlink.@_r:id` → `rels.Relationships.Relationship[]` by `@_Id` |
| Page break | `<w:p>` contains `<w:r><w:br w:type="page"/></w:r>` | `w:p.w:r.w:br.@_w:type === "page"` |
| Image inline drawing | `<w:r>` contains `<w:drawing>` with `<wp:inline>` → `<a:blip r:embed="rIdN"/>` and corresponding `.rels` entry of type `.../image` | check both sides exist; relationship Target points to `media/imageN.{png|jpg}` |
| Document metadata | `docProps/core.xml` has `<dc:title>`, `<dc:creator>`, `<dc:subject>`, `<cp:keywords>` matching AST | direct string match |
| Source-blindness | Generate twice with `PageContent.source` flipped → buffers byte-equal | `expect(Buffer.compare(a, b)).toBe(0)` |
| Equation font | `<w:r><w:rPr><w:rFonts w:ascii="Consolas"/>...` on a run that was `equation: true` in the AST | `w:r.w:rPr.w:rFonts.@_w:ascii === "Consolas"` |

### Sampling Rate

- **Per task commit:** `pnpm test` (vitest only, excluding stress + install-matrix; runs in <10s on a 6-core machine).
- **Per wave merge:** `pnpm test && pnpm typecheck && pnpm lint && pnpm publint && pnpm attw --pack` (Phase 1's full gate).
- **Phase gate (before `/gsd-verify-work`):** above plus `pnpm test:install-matrix` plus `pnpm test:mem` (memory stress; non-blocking in Phase 2, must run + upload artifact).
- **CI on every PR:** full gate + install-matrix on Linux/Node 22. Memory stress only on Linux/Node 22, non-blocking artifact upload.
- **CI on main only (optional Phase 2; mandatory by Phase 7):** memory stress with threshold enforcement.

### Install-Matrix Fixture Design

```
tests/install-matrix/
├── README.md                    # how to run locally; what each fixture proves
├── _shared/
│   └── tiny-ast.ts              # minimal valid DocumentAST used by all three smoke scripts
├── cjs/
│   ├── package.json             { "type": "commonjs", "dependencies": { "pdf-to-docx": "file:../../../<tarball>" } }
│   └── smoke.cjs                # const { generateDocx } = require("pdf-to-docx"); ... await generateDocx(ast, "out.docx");
├── esm/
│   ├── package.json             { "type": "module", "dependencies": { ... } }
│   └── smoke.mjs                # import { generateDocx, openPdf } from "pdf-to-docx"; ...
└── nextjs/
    ├── package.json             { "dependencies": { "next": "^15", "react": "^19", "react-dom": "^19", "pdf-to-docx": "file:..." } }
    ├── next.config.mjs          # exports default { serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"] }
    ├── app/api/convert/route.ts # import { generateDocx } from "pdf-to-docx"; export async function POST(...) { ... }
    └── smoke.sh                 # `npx next build` — must exit 0 (we do not run the server in CI)
```

**CI orchestration (sketch):**
```yaml
- run: pnpm pack             # produces pdf-to-docx-0.0.0.tgz
- run: pnpm --filter="./tests/install-matrix/cjs"    install --no-frozen-lockfile
- run: node tests/install-matrix/cjs/smoke.cjs
- run: pnpm --filter="./tests/install-matrix/esm"    install --no-frozen-lockfile
- run: node tests/install-matrix/esm/smoke.mjs
- run: pnpm --filter="./tests/install-matrix/nextjs" install --no-frozen-lockfile
- run: bash tests/install-matrix/nextjs/smoke.sh
```

Or — more robust against pnpm workspace inheritance — use `npm install <tarball>` inside each fixture (matches what real downstream consumers do).

### Memory Stress Methodology

```typescript
// tests/mem/stress.ts (invoked by `pnpm test:mem`)
import { openPdf } from "../../src/index.ts";

const FIXTURE = process.env.MEM_FIXTURE ?? "tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf";
const ITERATIONS = 5;
const samples: number[] = [];

for (let i = 0; i < ITERATIONS; i++) {
  if (global.gc) global.gc();  // run with `node --expose-gc` for deterministic baseline
  const before = process.memoryUsage().rss;

  const pdf = await openPdf(FIXTURE);
  for (let n = 1; n <= pdf.numPages; n++) {
    const raw = await pdf.getRawPage(n);
    void raw.hasImages;  // touch; do not retain
    // Optional: also exercise renderPage on every 10th page
    if (n % 10 === 0) await pdf.renderPage(n, 200);
  }
  await pdf.close();

  if (global.gc) global.gc();
  const after = process.memoryUsage().rss;
  samples.push(after);
  console.log(JSON.stringify({ iteration: i, rss_before: before, rss_after: after }));
}

const min = Math.min(...samples);
const max = Math.max(...samples);
const median = samples.slice().sort((a, b) => a - b)[Math.floor(samples.length / 2)];
const spreadPct = ((max - min) / median) * 100;

console.log(JSON.stringify({ samples, min, max, median, spreadPct }));

// In Phase 2: log + write artifact; do NOT throw.
// In Phase 7: assert spreadPct <= 20 and throw on violation.
```

**200-page synthetic PDF generator** (`tests/fixtures/pdf-scripts/make-200-page.ts`):
```typescript
// Run with: pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts
// Output: tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf (gitignored)
import { PDFDocument, StandardFonts } from "pdf-lib";
import { writeFileSync, mkdirSync } from "node:fs";

async function main() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 200; i++) {
    const page = doc.addPage([612, 792]); // US Letter
    page.drawText(`Page ${i}`, { x: 50, y: 750, size: 24, font });
    // Add ~30 lines of lorem-ipsum-ish text to give the parser real work to do
    for (let line = 0; line < 30; line++) {
      page.drawText(
        `Line ${line + 1}: the quick brown fox jumps over the lazy dog. ` +
          "Sphinx of black quartz, judge my vow. " +
          `Item ${i * 1000 + line}.`,
        { x: 50, y: 720 - line * 20, size: 11, font }
      );
    }
  }
  const bytes = await doc.save();
  mkdirSync("tests/fixtures/pdf-scripts/.cache", { recursive: true });
  writeFileSync("tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf", bytes);
}
main();
```

**Encrypted-PDF fixture generator** (one-shot; output committed):
```typescript
// tests/fixtures/pdf-scripts/make-encrypted.ts (script committed; output committed since tiny)
// Use pdf-lib's encryption support OR (if pdf-lib version lacks it) qpdf via shell.
// Recommended: use a small wrapper around qpdf in CI to encrypt a tiny base PDF.
// Alternative: pdfkit + a minimal AES wrapper.
```

Note: `pdf-lib` version 1.17.1 does not ship password-encryption out of the box for all use cases. Plan must verify whether to (a) use `pdf-lib` if encryption support is sufficient, or (b) shell out to `qpdf` in a one-shot dev step whose output is then committed (the encrypted PDF itself is tiny, deterministic, license-clean — committing it is fine).

### Wave 0 Gaps

- [ ] `tests/fixtures/pdf/MANIFEST.md` — origin/license/purpose per fixture
- [ ] `tests/fixtures/pdf/clean-single-column.pdf` — license-clean real PDF (e.g., CDC public-domain 2-page document)
- [ ] `tests/fixtures/pdf/encrypted-known-password.pdf` — synthetic encrypted fixture
- [ ] `tests/fixtures/pdf-scripts/make-200-page.ts` — synthetic 200-page generator (output gitignored)
- [ ] `tests/fixtures/pdf-scripts/make-encrypted.ts` — synthetic encrypted PDF generator
- [ ] `tests/fixtures/ast/golden-*.ts` — hand-built ASTs (heading, lists ×5 styles, table with col+row span, image, hyperlink, page break, full mix)
- [ ] `tests/fixtures/img/tiny.png` — tiny PNG (~100 bytes)
- [ ] `tests/install-matrix/{cjs,esm,nextjs}/` fixture apps
- [ ] `tests/helpers/docx-inspect.ts` — unzip + parse + assertion helpers
- [ ] `tests/mem/stress.ts` — memory stress script
- [ ] `package.json` scripts: `test:mem`, `test:install-matrix`
- [ ] `.gitignore` entries: `tests/fixtures/pdf-scripts/.cache/`
- [ ] CI workflow steps: install-matrix job, memory-stress job (non-blocking, artifact upload)

---

## Runtime State Inventory

Not applicable — Phase 2 is greenfield code (`src/extract/` and `src/generate/` are new modules; no rename/refactor/migration). No stored data, live service config, OS-registered state, secrets, or build artifacts to migrate.

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node 22.x | runtime | ✓ (assumed; enforced by `engines.node>=22.12`) | per CI matrix | — |
| pnpm 9.x | dev/CI | ✓ (assumed; lockfile present) | 9.15.0 | npm if needed |
| `pdfjs-dist@^5.7` | extract | ✓ in registry | 5.7.284 | — |
| `@napi-rs/canvas@^1.0` | extract rasterize | ✓ in registry; prebuilt binaries for macOS/Linux/Windows × arm64/x64 | 1.0.0 | — |
| `docx@^9.6` | generate | ✓ in registry | 9.6.1 | — |
| `fast-xml-parser@^5.8` | DOCX-inspect tests | ✓ in registry | 5.8.0 | `@xmldom/xmldom`+`xpath` |
| `jszip@^3.10` | DOCX-inspect tests | ✓ in registry | 3.10.1 | `adm-zip` (avoid) |
| `pdf-lib@^1.17` | dev-only fixture generation | ✓ in registry | 1.17.1 | `pdfkit` |
| `qpdf` CLI | only if encrypted-fixture script uses it | not assumed | — | use `pdf-lib` exclusively |
| `next@^15`, `react@^19` | nextjs install-matrix fixture | ✓ in registry | latest | — |

**Missing dependencies with no fallback:** none.
**Missing dependencies with fallback:** `qpdf` — fallback is to use `pdf-lib` only and keep the encrypted-PDF generation in pure JS.

---

## Code Examples

(All canonical patterns are in the Architecture Patterns section above. Each was assembled from the cited sources and verified against `npm view` + the linked repos.)

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `pdfjs-dist` main entry in Node | `pdfjs-dist/legacy/build/pdf.mjs` (Node-safe) | pdfjs v5 (ESM-only main) | Must use legacy import in Node libraries. |
| Pass `canvasFactory` via `getDocument({ canvasFactory })` | v5 exposes built-in `pdfDocument.canvasFactory` after open; passing a custom factory is still supported | pdfjs v5 | For most Node uses, no custom factory required — built-in handles `@napi-rs/canvas`. |
| Per-list-instance fresh abstract numbering | One shared bank + `Paragraph.numbering.instance` counter | docx 9.x stable | Eliminates "Word renumbers everything" bug. |
| `mammoth` / round-trip validation | Unzip + XML parse + XPath-style assertions | This project | Mammoth normalizes; we need to validate what we emit. |
| `tsup` | `tsdown` (Rolldown-based, ESM-first) | tsdown ≥ 0.20 stable | Drop-in replacement; better dual-publish defaults; Phase 1 locked. |
| `node-canvas` (Cairo) | `@napi-rs/canvas` (Skia, N-API) | 2024+ | No native build; works on Alpine, serverless, Apple Silicon. |
| `@google/generative-ai` (Gemini SDK) | `@google/genai` v2 | 2025-11-30 (Google deprecation) | Not used in Phase 2; relevant for Phase 6. Recorded here for hygiene. |

**Deprecated / outdated** (none we use; this is the watch-list):
- `@google/generative-ai` — deprecated 2025-11-30. We are clear.
- `pdf-parse` — unmaintained. We use `pdfjs.getTextContent()` directly.
- `Automattic/canvas` — native build pain. We use `@napi-rs/canvas`.

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `pdfDocument.canvasFactory` is exposed in pdfjs v5.7.x and is sufficient to call `create/destroy` on for rasterization. Pattern is shown in the official `examples/node/pdf2png` script. `[CITED: mozilla/pdf.js examples/node/pdf2png/pdf2png.mjs]` | Pattern 2 | If actually only a custom factory works, fall back to OPTION B (custom factory) — code already provided. Both options ship `@napi-rs/canvas` as direct dep, so the install matrix is unchanged. |
| A2 | `disableWorker: true` with the legacy build does NOT require `GlobalWorkerOptions.workerSrc` to be set in pdfjs v5. `[CITED: multiple pdfjs Snyk advisor entries; pdf.js docs]` — but precise v5 behavior under all Next.js bundler configurations is `[ASSUMED]` — the planner should verify against a clean Next.js 15 fixture during Plan 02-03. | Pitfall 6, Pattern 1 | If Next.js still complains, add `next.config.mjs` `serverExternalPackages` (already proposed) and/or set `GlobalWorkerOptions.workerSrc = ""`. |
| A3 | `pdf-lib@^1.17` can write a 200-page PDF in reasonable time (<10s) for the memory-stress fixture. `[ASSUMED]` — `pdf-lib` is well-known to work on hundreds of pages, but specific perf on this machine + this content not yet measured. | Memory stress methodology | If too slow, switch to `pdfkit` (streaming) or cache the output PDF in Git LFS rather than regenerating per run. |
| A4 | `pdf-lib@^1.17` supports writing a password-encrypted PDF. `[ASSUMED]` — `pdf-lib` has historically had limited encryption support. The planner should verify before locking; if not available, the encrypted fixture is generated via a one-shot `qpdf` command whose output is committed (the encrypted PDF is tiny and license-clean). | Wave 0 gap "make-encrypted.ts" | Use `qpdf` shell-out (committed, gitignored toolchain dependency only for fixture regeneration) OR commit the encrypted PDF directly. |
| A5 | The AST `ListBlockSchema` will NOT be extended in Phase 2 to carry sub-marker (`decimal`/`lowerAlpha`/etc.). All ordered lists default to `decimal`. The other 4 numbering references exist in the bank for forward use. | Pattern 4 | If user/planner wants Phase 2 to surface the four ordered styles, the AST must be amended additively. This is an explicit "do not change without an AST amendment" flag for the planner. |
| A6 | `npm install <tarball>` inside each install-matrix fixture is sufficient for CI; pnpm workspace inheritance is NOT relied upon for the fixture apps. `[ASSUMED]` based on common practice; verify in CI dry-run. | Install-matrix design | If pnpm's workspace resolver picks up the local package, fixtures could "work" via symlink and hide a real bug. Use `npm` in fixtures to mirror real consumer experience. |
| A7 | `docx@^9.6` `Document.numbering.config` with `Paragraph.numbering.instance` correctly emits one `<w:num>` per instance, sharing one `<w:abstractNum>` per style. `[CITED: dolanmiu/docx demo/29-numbered-lists.ts + docs/usage/numbering.md]` — verified via official demo. | Pattern 4 | If a future minor changes behavior, the OOXML XPath test catches it immediately. |
| A8 | `fast-xml-parser`'s default namespace handling (`attributeNamePrefix: "@_"`) is sufficient for OOXML's `w:`/`r:`/`xml:` namespaces in `document.xml` / `numbering.xml` / `.rels`. `[ASSUMED]` based on common use; verify in the first helper test. | Validation Architecture | If namespace handling needs adjustment, set `removeNSPrefix: false` and access via `@_w:val` literal keys — already what the table shows. |

---

## Open Questions

1. **AST extension for ordered-list sub-markers (decimal vs lowerAlpha vs lowerRoman vs upperRoman) — accept now or defer?**
   - What we know: AST is frozen at end of Phase 1. Plan said "additive AST changes are allowed if non-breaking."
   - What's unclear: whether the user/planner wants Phase 3's deterministic detector to emit the marker hint (and Phase 4 LLM to do the same), or wants all ordered lists to be `decimal` permanently.
   - Recommendation: keep the bank pre-built (forward-compat), default all to decimal in Phase 2, decide in Phase 3 planning whether to amend AST.

2. **`pdf-lib` encryption support — present or not?**
   - What we know: `pdf-lib@1.17.1` has had encryption merged but with limited cipher support; full AES-256 with password is not always present.
   - What's unclear: whether 1.17.1 supports producing a "user password" encrypted PDF that pdfjs will treat as encrypted (NEED_PASSWORD).
   - Recommendation: planner verifies in Plan 02-01 (5-minute spike). If unsupported, commit a pre-generated encrypted PDF (≤10 KB) and a `qpdf` regeneration command in `tests/fixtures/pdf-scripts/REGENERATE.md`.

3. **Whether to wrap pdfjs's built-in NodeCanvasFactory or rely on `pdfDocument.canvasFactory` directly.**
   - What we know: v5 exposes the built-in factory on `pdfDocument`; our custom factory pattern (OPTION B above) is documented and ready.
   - What's unclear: whether `pdfDocument.canvasFactory.create/destroy` calls under load (200 pages × possible 200-DPI renders) leak; only the stress test will reveal this.
   - Recommendation: start with the built-in (OPTION A); if `pnpm test:mem` shows spread > 20%, switch to OPTION B with explicit destroy + zeroing. Phase 2 ships the test; threshold enforcement is Phase 7's job — so we get the data without a Phase 2 blocker.

4. **Whether the encrypted-PDF fixture should be committed as-is or generated.**
   - What we know: it is small, deterministic, license-clean. Committing it is fine.
   - What's unclear: nothing operational; this is purely an aesthetics-of-version-control call.
   - Recommendation: commit a pre-generated `encrypted-known-password.pdf` plus the regeneration script. Best of both worlds (fast CI, reproducible).

5. **CI placement of the install-matrix job — same workflow as the main matrix, or separate.**
   - What we know: it depends on the build artifact and is slower (npm-install ×3 + `next build` is ~3 min).
   - What's unclear: whether the user wants PR-blocking or post-merge-only.
   - Recommendation: PR-blocking but only on `ubuntu-latest` × Node 22 (the smallest matrix that catches platform issues). Cross-platform install-matrix is overkill until QUAL-07 in Phase 7.

---

## Security Domain

> Phase 2 ships only library-internal code paths plus a build/publish scaffold; no auth, sessions, or network surfaces. Most ASVS categories are not directly applicable. Documented here for the planner per security_enforcement default.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | n/a |
| V3 Session Management | no | n/a |
| V4 Access Control | no | n/a |
| V5 Input Validation | **yes** | Zod-validate at module boundaries; AST already Zod-validated; `openPdf` validates path is string/Buffer; encrypted-PDF surfaces typed error instead of silent fallthrough. |
| V6 Cryptography | partial | Encrypted-PDF detection only — we do NOT decrypt. No homegrown crypto. |
| V8 Data Protection | yes | DOCX `data` bytes in `ImageBlock` are not logged; PDF input bytes are not retained after `close()`. Memory-stress test verifies non-retention. |
| V10 Malicious Code | yes | Dependencies are SHA-pinned (Phase 1 dependabot config); `publint` + `attw` prevent shipping accidentally-broken exports map. |
| V12 Files & Resources | **yes** | `openPdf(input: string | Buffer)`: if string, treat as file path — must not follow symlinks outside cwd in a server context; document that consumers responsible for input sanitization. `renderPage` allocates canvas memory proportional to PDF page size × DPI — a DoS vector for hostile PDFs. |
| V14 Configuration | yes | No env vars consumed in `extract/` or `generate/` in Phase 2. (API keys are Phase 4+.) |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Malicious PDF causing OOM via huge dimensions | Denial of Service | (1) Document the DoS risk in `openPdf` JSDoc. (2) Optional `maxPageDimension` guard rail in Phase 2 is **out of scope**; tracked as a v1.x follow-up — Phase 7's release-blocker memory-stress catches the 200-page case but not maliciously-sized single pages. |
| Embedded JavaScript in PDF (XFA, action) | Tampering | pdfjs sandboxes JS execution by default; v5's `isEvalSupported` defaults to safe. Do not enable `enableXfa: true` in our `getDocument` call. |
| Hostile image bytes in AST → DOCX | Tampering | We pass image bytes through to docx's `ImageRun` — docx writes them verbatim into the zip. Document that consumers should not pass untrusted image bytes if downstream Word consumers might be exploited via image-renderer CVEs; the library itself does not parse images. |
| Path traversal via `output` arg of `generateDocx` | Tampering | If `generateDocx(ast, output)` accepts a string path, document that the path is taken literally — consumers responsible. Prefer Buffer-out for server contexts; document in JSDoc. |
| Hyperlink injection in DOCX (consumer clicks malicious URL) | Tampering | `TextRun.href` is Zod-validated to `https?://` only (already in Phase 1 schema: `z.url({ protocol: /^https?$/ })`). |
| Dependency-confusion attack on new deps (`fast-xml-parser`, `jszip`, `pdf-lib`) | Tampering | All are widely-used packages with billions of installs combined; pnpm-lock.yaml hashes them; Dependabot watches for advisories. |

**No new attack surface introduced by Phase 2 beyond standard library-consumer trust boundaries.** The most important security claim is that **`extract/` does not execute PDF JavaScript** (pdfjs default behavior; verify in plan).

---

## Project Constraints (from CLAUDE.md)

Carried forward from CLAUDE.md (verbatim where actionable):

- **Tech stack**: Node.js + TypeScript — REQUIRED. No alternative runtimes.
- **PDF parsing**: `pdfjs-dist` — REQUIRED. No alternative parsers (`pdf-parse` is forbidden; `pdf-lib` is forbidden for parsing).
- **Canvas**: `@napi-rs/canvas` — REQUIRED. `node-canvas` / Automattic `canvas` is forbidden.
- **DOCX**: `docx` (dolanmiu) — REQUIRED. No OMML equations in v1.
- **Node version**: `>=22.12` — enforced by `engines.node` and CI engine-floor job.
- **pdfjs-dist v5 in Node**: legacy build path with custom CanvasFactory — REQUIRED.
- **No agent frameworks** (LangChain, LlamaIndex, etc.) — FORBIDDEN.
- **No `@google/generative-ai`** (deprecated) — `@google/genai` v2 only (not relevant to Phase 2).
- **License**: MIT — already set.
- **Faithfulness threshold**: `minRecall ≥ 0.9`, length ratio in `[0.7, 1.3]` (Phase 4 concern; documented for context).
- **Git commits**: **NO `Co-Authored-By` trailers** for Claude / Sonnet / Anthropic / any AI model — global user instruction.
- **GSD workflow enforcement**: edits must go through a GSD command (we are inside `/gsd-research-phase`).
- **Code Intelligence**: prefer LSP over Grep for code navigation; check LSP diagnostics after edits.

---

## Sources

### Primary (HIGH confidence)

- npm registry — `pdfjs-dist@5.7.284`, `@napi-rs/canvas@1.0.0`, `docx@9.6.1`, `fast-xml-parser@5.8.0`, `jszip@3.10.1`, `pdf-lib@1.17.1`, `tsdown@0.22.0`, `publint@0.3.20`, `@arethetypeswrong/cli@0.18.2` — all verified via `npm view <pkg> version` on 2026-05-12.
- [mozilla/pdf.js examples/node/pdf2png/pdf2png.mjs](https://github.com/mozilla/pdf.js/blob/master/examples/node/pdf2png/pdf2png.mjs) — canonical Node-side rasterization example (import path, render call, page cleanup).
- [mozilla/pdf.js src/display/canvas_factory.js](https://github.com/mozilla/pdf.js/blob/master/src/display/canvas_factory.js) — `BaseCanvasFactory` shape: `create/reset/destroy`, returns `{ canvas, context }`.
- [mozilla/pdf.js src/display/node_utils.js](https://github.com/mozilla/pdf.js/blob/master/src/display/node_utils.js) — `NodeCanvasFactory` ships in v5; dynamic `require("@napi-rs/canvas")`.
- [mozilla/pdf.js discussion #18300](https://github.com/mozilla/pdf.js/discussions/18300) — legacy build import path for Node.
- [dolanmiu/docx demo/29-numbered-lists.ts](https://github.com/dolanmiu/docx/blob/master/demo/29-numbered-lists.ts) — multiple numbering configs + `Paragraph.numbering.instance` restart pattern.
- [dolanmiu/docx docs/usage/numbering.md](https://github.com/dolanmiu/docx/blob/master/docs/usage/numbering.md) — `numbering.config` shape, LevelFormat values, paragraph reference.
- [dolanmiu/docx wiki Numbering](https://github.com/dolanmiu/docx/wiki/Numbering) — additional examples.
- CLAUDE.md (project) — full stack pin list with rationale.
- plan.md (project) — original technical plan including `NodeCanvasFactory` sketch and shared-numbering-bank discipline.
- `.planning/REQUIREMENTS.md` — EXT-01..07, GEN-01..11, API-06, DIST-04.
- `.planning/ROADMAP.md` — Phase 2 success criteria.
- `.planning/phases/02-extract-generate-parallel/02-CONTEXT.md` — locked Phase 2 decisions.
- `src/ast/schema.ts` + `src/ast/types.ts` — frozen AST contract being consumed.

### Secondary (MEDIUM confidence — multiple sources, verified)

- [npmjs.com/package/pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) — current version 5.7.284 confirmation.
- [npmjs.com/package/@napi-rs/canvas](https://www.npmjs.com/package/@napi-rs/canvas) — prebuilt N-API binaries platform list.
- [officeopenxml.com — numbering scheme](http://officeopenxml.com/WPnumberingAbstractNum.php) — OOXML `<w:abstractNum>` element reference.
- [officeopenxml.com — numFmt](http://www.officeopenxml.com/WPnumbering-numFmt.php) — numbering format values (decimal, upperRoman, lowerLetter, bullet, etc.).
- [Microsoft Learn — Structure of a WordprocessingML document](https://learn.microsoft.com/en-us/office/open-xml/word/structure-of-a-wordprocessingml-document) — `word/document.xml` + `numbering.xml` + `.rels` structure.
- [Snyk advisor — pdfjs-dist.disableWorker](https://snyk.io/advisor/npm-package/pdfjs-dist/functions/pdfjs-dist.disableWorker) — `disableWorker` usage pattern in Node.
- [Next.js docs — serverExternalPackages](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverExternalPackages) — how to keep `pdfjs-dist` + `@napi-rs/canvas` out of the bundler.
- [vercel/next.js#58313](https://github.com/vercel/next.js/issues/58313) — known pdfjs + Next.js compatibility issues.
- [PDF-LIB official site](https://pdf-lib.js.org/) — confirms TypeScript-native, multi-page support.

### Tertiary (LOW confidence — single source, marked `[ASSUMED]` in Assumptions Log)

- `pdf-lib` password-encryption capability in v1.17.x — see Assumption A4. Verify in plan spike.
- Exact CI cost of `next build` in nextjs install-matrix — estimated, not measured. Verify on first CI run.

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — every version verified via `npm view`; every recommendation cited.
- Architecture: HIGH — patterns sourced from official examples (pdfjs `examples/node`, docx `demo/29-numbered-lists.ts`).
- Numbering bank discipline: HIGH — confirmed against docx's own demo and docs.
- Pitfalls: HIGH — each pitfall has a documented failure mode and avoidance pattern.
- OOXML XPath set: HIGH — element/attribute names confirmed against officeopenxml.com.
- pdfjs `disableWorker` behavior: MEDIUM — pattern is widely documented; specific v5.7.x behavior under Next.js 15 is the one item the planner should spike (A2).
- Memory-stress methodology: HIGH for the script shape; MEDIUM for the 20% threshold (chosen by user, not derived from measurement — see CONTEXT.md).
- pdf-lib encryption: LOW — flagged as Assumption A4 with a clear fallback.

**Research date:** 2026-05-12
**Valid until:** 2026-06-12 (30 days; pdfjs-dist + docx are stable, but check `npm view` again on next minor)
