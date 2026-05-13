---
phase: 02-extract-generate-parallel
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - src/extract/index.ts
  - src/extract/pdfjs-loader.ts
  - src/extract/pdf-handle.ts
  - src/extract/raw-page.ts
  - src/extract/rasterize.ts
  - src/extract/errors.ts
  - src/extract/extract.test.ts
  - package.json
  - pnpm-lock.yaml
  - tests/fixtures/pdf/MANIFEST.md
  - tests/fixtures/pdf/clean-single-column.pdf
  - tests/fixtures/pdf/encrypted-known-password.pdf
  - tests/fixtures/pdf-scripts/make-encrypted.ts
  - tests/fixtures/pdf-scripts/make-200-page.ts
  - tests/mem/stress.test.ts
  - .gitignore
autonomous: true
requirements:
  - EXT-01
  - EXT-02
  - EXT-03
  - EXT-04
  - EXT-05
  - EXT-06
  - EXT-07
  - API-06
must_haves:
  truths:
    - "openPdf(path) returns a handle exposing numPages, getRawPage, renderPage, getRawText, extractDocumentMetadata, and close"
    - "getRawPage(n) returns text items with x/y/width/height/fontName/fontSize/bold/italic/rotated plus drawing operators and hasImages"
    - "renderPage(n, 200) returns a PNG Buffer whose first 8 bytes are the PNG magic signature"
    - "getRawText(n) returns a non-empty string for the clean-single-column fixture"
    - "extractDocumentMetadata() returns DocumentMetadata fields from the PDF info dictionary"
    - "Opening the encrypted fixture throws PdfEncryptedError with code 'pdf_encrypted'"
    - "Generic open failures throw PdfOpenError with code 'pdf_open_failed' and cause property set"
    - "5-iteration RSS stress harness runs end-to-end on a synthetic 200-page PDF, logs samples, and asserts spreadPct <= 20"
    - "Calling close() twice does not throw (locked behavior — see Task 2 step 0 spike)"
  artifacts:
    - path: "src/extract/pdfjs-loader.ts"
      provides: "The only pdfjs-dist import site; wraps getDocument({ disableWorker: true })"
      contains: "pdfjs-dist/legacy/build/pdf.mjs"
    - path: "src/extract/pdf-handle.ts"
      provides: "PdfHandle class with numPages, getRawPage, renderPage, getRawText, extractDocumentMetadata, close"
      contains: "class PdfHandle"
    - path: "src/extract/raw-page.ts"
      provides: "RawPage type + extraction from page.getTextContent + page.getOperatorList"
      contains: "hasImages"
    - path: "src/extract/rasterize.ts"
      provides: "renderPage: viewport @ scale=dpi/72 via pdfDocument.canvasFactory; toBuffer('image/png')"
      contains: "toBuffer"
    - path: "src/extract/errors.ts"
      provides: "PdfEncryptedError and PdfOpenError typed-error classes"
      contains: "readonly code"
    - path: "src/extract/index.ts"
      provides: "Barrel exporting openPdf + types + error classes (consumed by 02-03's src/index.ts rewrite)"
    - path: "src/extract/extract.test.ts"
      provides: "Unit tests for every public method including encrypted-PDF error path"
    - path: "tests/fixtures/pdf/MANIFEST.md"
      provides: "Provenance + license + tested-requirement per PDF fixture"
    - path: "tests/fixtures/pdf/clean-single-column.pdf"
      provides: "License-clean real PDF for EXT-01..05 happy path"
    - path: "tests/fixtures/pdf/encrypted-known-password.pdf"
      provides: "Synthetic encrypted PDF fixture for EXT-07"
    - path: "tests/fixtures/pdf-scripts/make-encrypted.ts"
      provides: "Reproducible encrypted-PDF generator"
    - path: "tests/fixtures/pdf-scripts/make-200-page.ts"
      provides: "Reproducible 200-page synthetic PDF generator for stress test"
    - path: "tests/mem/stress.test.ts"
      provides: "5-iteration RSS stress harness invoked via pnpm test:mem; asserts spreadPct <= 20 locally"
  key_links:
    - from: "src/extract/index.ts"
      to: "src/extract/pdf-handle.ts"
      via: "export { openPdf, PdfHandle } from './pdf-handle.js'"
      pattern: "export \\{ openPdf"
    - from: "src/extract/pdfjs-loader.ts"
      to: "pdfjs-dist/legacy/build/pdf.mjs"
      via: "import { getDocument } from"
      pattern: "pdfjs-dist/legacy/build/pdf\\.mjs"
    - from: "src/extract/rasterize.ts"
      to: "src/extract/pdf-handle.ts"
      via: "pdfDocument.canvasFactory.create() then page.render({ canvasContext, viewport, canvasFactory })"
      pattern: "canvasFactory"
    - from: "src/extract/pdf-handle.ts"
      to: "src/extract/errors.ts"
      via: "throws PdfEncryptedError | PdfOpenError"
      pattern: "PdfEncryptedError|PdfOpenError"
---

<objective>
Build `src/extract/` — the only `pdfjs-dist` consumer in the codebase — including the synthetic encrypted-PDF fixture, the 200-page memory-stress harness, and the resource-lifecycle discipline that EXT-06 demands. The public-API surface (`src/index.ts` re-exports) is wired by plan 02-03 in Wave 3; this plan only produces the `src/extract/` barrel and module.

Purpose: deliver SC#1 (real PDF in → structured per-page layout out) and SC#2 (encrypted = typed error; cleanup discipline verified) from ROADMAP.md for Phase 2, plus the `openPdf` half of API-06 (the public re-export is finalized by 02-03).

Output:
- `src/extract/**` module (loader, handle, raw-page, rasterize, errors, tests, barrel)
- `tests/fixtures/pdf/` license-clean fixtures + `MANIFEST.md`
- `tests/fixtures/pdf-scripts/` reproducible generators
- `tests/mem/stress.test.ts` invoked via `pnpm test:mem` (asserts `spreadPct <= 20` locally)
- `package.json` adds `pdfjs-dist@^5.7`, `@napi-rs/canvas@^1.0` (deps); `pdf-lib@^1.17` (devDep); `test:mem` script
- `package.json` and `pnpm-lock.yaml` updated. **`src/index.ts` is NOT modified by this plan** (Blocker-2 resolution: single-writer in 02-03).
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@CLAUDE.md
@.planning/ROADMAP.md
@.planning/REQUIREMENTS.md
@.planning/STATE.md
@.planning/phases/02-extract-generate-parallel/02-CONTEXT.md
@.planning/phases/02-extract-generate-parallel/02-RESEARCH.md
@.planning/phases/02-extract-generate-parallel/02-PATTERNS.md
@.planning/phases/02-extract-generate-parallel/02-VALIDATION.md
@src/ast/index.ts
@src/ast/types.ts
@src/index.ts
@package.json
@tsconfig.json
@biome.json

<interfaces>
<!-- From src/ast/types.ts — the only consumer-facing type extract/ touches is DocumentMetadata. -->
```typescript
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>;
// DocumentMetadataSchema (in src/ast/schema.ts) — fields available at this point:
// title?: string, author?: string, subject?: string, keywords?: string[], creator?: string
```

<!-- pdfjs-dist v5 legacy build (Node-safe) shape we depend on -->
```typescript
// pdfjs-dist/legacy/build/pdf.mjs
export function getDocument(opts: {
  data: Uint8Array;
  disableWorker?: boolean;
  useSystemFonts?: boolean;
}): { promise: Promise<PDFDocumentProxy>; onPassword: (cb: (reason: number) => void) => void };
export const OPS: Record<string, number>;  // OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject

interface PDFDocumentProxy {
  numPages: number;
  canvasFactory: { create(w, h): { canvas, context }; destroy({canvas,context}): void };
  getPage(n: number): Promise<PDFPageProxy>;
  getMetadata(): Promise<{ info: Record<string, unknown>; metadata: unknown }>;
  destroy(): Promise<void>;
}
interface PDFPageProxy {
  getViewport(opts: { scale: number }): { width: number; height: number };
  getTextContent(opts?: { includeMarkedContent?: boolean; normalizeWhitespace?: boolean }): Promise<{
    items: Array<{ str: string; transform: number[]; width: number; height: number; fontName: string; hasEOL?: boolean }>;
    styles: Record<string, { fontFamily: string; ascent?: number; descent?: number }>;
  }>;
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
  render(opts: { canvasContext: unknown; viewport: { width: number; height: number }; canvasFactory: unknown }): { promise: Promise<void> };
  cleanup(): void;
}
```

<!-- RawPage shape this plan introduces (consumed by Phase 3 deterministic backbone) -->
```typescript
export interface RawTextItem {
  text: string;
  x: number; y: number;
  width: number; height: number;
  fontName: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  rotated: boolean;
}
export interface DrawingOp {
  kind: "rect" | "line";
  x0: number; y0: number; x1: number; y1: number;
}
export interface RawPage {
  pageNumber: number;
  items: RawTextItem[];
  drawingOps: DrawingOp[];
  hasImages: boolean;
}
```
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1 (Wave 0 within plan): PDF test fixtures + MANIFEST + generators</name>
  <files>tests/fixtures/pdf/MANIFEST.md, tests/fixtures/pdf/clean-single-column.pdf, tests/fixtures/pdf/encrypted-known-password.pdf, tests/fixtures/pdf-scripts/make-encrypted.ts, tests/fixtures/pdf-scripts/make-200-page.ts, .gitignore</files>
  <read_first>
    - CLAUDE.md (verify pdf-lib is permitted in devDependencies only)
    - .planning/phases/02-extract-generate-parallel/02-CONTEXT.md (license-clean sources; encrypted-fixture password discipline)
    - .planning/phases/02-extract-generate-parallel/02-RESEARCH.md §"Memory Stress Methodology" and §"Pitfall 4" (encrypted detection)
    - .planning/phases/02-extract-generate-parallel/02-VALIDATION.md Wave 0 checklist
    - .gitignore (current state — preserve existing rules)
  </read_first>
  <action>
    1. Install dev dep: `pnpm add -D pdf-lib@^1.17`. If `pdf-lib@^1.17` lacks encryption (verify via `node -e "import('pdf-lib').then(m=>console.log(Object.keys(m)))"`): fall back to shelling out to `qpdf --encrypt secret secret 256 -- input.pdf output.pdf` in `make-encrypted.ts` and document the qpdf install in the script header; otherwise use pdf-lib's encryption API.
    2. Create `tests/fixtures/pdf-scripts/make-encrypted.ts` — a runnable tsx script that (a) builds a tiny 2-page PDF with the text "encrypted fixture page N" on each page using pdf-lib, (b) encrypts it with the constant password `"p2d-test-password"` (recorded verbatim in the script header comment), (c) writes to `tests/fixtures/pdf/encrypted-known-password.pdf`. Script must be idempotent and deterministic (no Date.now in content).
    3. Create `tests/fixtures/pdf-scripts/make-200-page.ts` — runnable tsx script that uses pdf-lib to generate a 200-page PDF (each page contains the text "Page N — Lorem ipsum dolor sit amet." plus a single drawn rectangle to ensure non-trivial operator list); writes to `tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf`. Use a fixed PRNG seed (or deterministic content) so output is reproducible. Print absolute output path to stdout on completion.
    4. Add to `.gitignore`:
       ```
       tests/fixtures/pdf-scripts/.cache/
       *.tgz
       ```
       Append at end; do not reorder existing entries.
    5. Run `pnpm tsx tests/fixtures/pdf-scripts/make-encrypted.ts` to materialise `encrypted-known-password.pdf` and commit it (it must be small — < 5 KB).
    6. Source one license-clean real PDF for `clean-single-column.pdf`. Acceptable origins (CONTEXT.md): NIST/GAO/CDC public-domain, arXiv CC-BY, Project Gutenberg. Choose a small (<200 KB) single-column-text PDF (e.g., a 1-page CDC fact sheet). Commit the file. If acquiring a real PDF is blocked in the executor environment, generate a 2-page synthetic single-column PDF via pdf-lib inside a new script `make-clean-single-column.ts` (committed) — note the synthetic origin in MANIFEST.md and add the script to the files list.
    7. Create `tests/fixtures/pdf/MANIFEST.md` with a Markdown table; one row per committed PDF. Columns (exactly, in order): `File | Origin | License | Tests Requirement | Provenance (one line)`. Example row for the encrypted fixture: `encrypted-known-password.pdf | synthetic (tests/fixtures/pdf-scripts/make-encrypted.ts) | MIT (project-internal) | EXT-07 | Generated 2026-05-12 with password p2d-test-password; regenerate via the script.`
  </action>
  <verify>
    <automated>test -f tests/fixtures/pdf/clean-single-column.pdf &amp;&amp; test -f tests/fixtures/pdf/encrypted-known-password.pdf &amp;&amp; test -f tests/fixtures/pdf/MANIFEST.md &amp;&amp; test -f tests/fixtures/pdf-scripts/make-encrypted.ts &amp;&amp; test -f tests/fixtures/pdf-scripts/make-200-page.ts &amp;&amp; grep -q "synthetic-200p\|pdf-scripts/\.cache" .gitignore &amp;&amp; grep -cE "^\| [a-z0-9_-]+\.pdf " tests/fixtures/pdf/MANIFEST.md | awk '{exit ($1>=2)?0:1}'</automated>
  </verify>
  <acceptance_criteria>
    - `tests/fixtures/pdf/clean-single-column.pdf` exists and is a valid PDF (`file tests/fixtures/pdf/clean-single-column.pdf | grep -q "PDF document"`)
    - `tests/fixtures/pdf/encrypted-known-password.pdf` exists and is encrypted (`pdfinfo tests/fixtures/pdf/encrypted-known-password.pdf 2>&amp;1 | grep -qi encrypted` OR file size > 100 bytes with pdf-lib encryption marker)
    - `tests/fixtures/pdf/MANIFEST.md` lists at minimum the two PDFs above with all five columns populated (`grep -cE "^\| [a-z0-9_-]+\.pdf " tests/fixtures/pdf/MANIFEST.md` ≥ 2)
    - `.gitignore` contains `tests/fixtures/pdf-scripts/.cache/` (`grep -q "tests/fixtures/pdf-scripts/\.cache/" .gitignore`)
    - `make-200-page.ts` script can be invoked (smoke: `pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts` produces `tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf` of nontrivial size — `test -f tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf && [ $(wc -c < tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf) -gt 50000 ]`)
    - `pdf-lib` is listed under `devDependencies` and NOT under `dependencies` in `package.json` (`node -e "const p=require('./package.json'); if (p.dependencies?.['pdf-lib']) process.exit(1); if (!p.devDependencies?.['pdf-lib']) process.exit(1)"`)
  </acceptance_criteria>
  <done>All fixture files committed; MANIFEST.md populated; generators executable; pdf-lib in devDeps only.</done>
</task>

<task type="auto">
  <name>Task 2: Implement src/extract/ module (loader, handle, raw-page, rasterize, errors, barrel)</name>
  <files>src/extract/index.ts, src/extract/pdfjs-loader.ts, src/extract/pdf-handle.ts, src/extract/raw-page.ts, src/extract/rasterize.ts, src/extract/errors.ts, package.json, pnpm-lock.yaml</files>
  <read_first>
    - src/ast/index.ts (barrel style — Pattern S1)
    - src/ast/types.ts (DocumentMetadata type)
    - src/ast/schema.ts (DocumentMetadataSchema field names)
    - .planning/phases/02-extract-generate-parallel/02-RESEARCH.md §"Pattern 1", §"Pattern 2 OPTION A", §"Pattern 3", §"Pitfall 1, 3, 4"
    - .planning/phases/02-extract-generate-parallel/02-CONTEXT.md §"Typed errors from extract/" + §"Plan decomposition" wave-sequencing addendum
    - .planning/phases/02-extract-generate-parallel/02-PATTERNS.md S1, S2, S3, S6 (shared patterns)
    - tsconfig.json (strict settings: `verbatimModuleSyntax`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`)
    - biome.json (no `any`, no non-null `!`)
    - src/index.ts (read-only — DO NOT modify; the public re-export is wired by plan 02-03)
  </read_first>
  <action>
    0. **Idempotency spike (WARNING-5 mitigation; resolves Task 3 conditional).** Before implementing `close()`, run an empirical check against pdfjs-dist v5.7 to lock the behavior:
       ```bash
       pnpm tsx -e "
       import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
       import { readFileSync } from 'node:fs';
       const data = new Uint8Array(readFileSync('tests/fixtures/pdf/clean-single-column.pdf'));
       const doc = await getDocument({ data, disableWorker: true }).promise;
       await doc.destroy();
       try { await doc.destroy(); console.log('IDEMPOTENT'); }
       catch (e) { console.log('NOT_IDEMPOTENT:', (e as Error).message); }
       "
       ```
       Two locked outcomes (commit the observed result as a comment in `pdf-handle.ts` directly above `close()`):
       - If output is `IDEMPOTENT`: `close()` body becomes `await this.pdfDocument.destroy();` with no guard. Task 3's idempotency test stays `await expect(pdf.close()).resolves.not.toThrow()`.
       - If output is `NOT_IDEMPOTENT`: add a private `#closed = false` flag to `PdfHandle`; `close()` becomes `if (this.#closed) return; this.#closed = true; await this.pdfDocument.destroy();`. Task 3's test stays `await expect(pdf.close()).resolves.not.toThrow()` because the wrapper makes the second call a no-op — i.e., we DELIBERATELY MAKE close() IDEMPOTENT in either case. No conditional in the test. Comment in `pdf-handle.ts` records why the wrapper exists.

       This is the **single decision point** that locks behavior; both Task 3's test assertion and the must_have "Calling close() twice does not throw" are unconditional from here on.

    1. Install runtime deps: `pnpm add pdfjs-dist@^5.7 @napi-rs/canvas@^1.0`. Verify exact versions resolve to `5.7.x` / `1.0.x` and commit the lockfile.

    2. Create `src/extract/errors.ts`:
       ```typescript
       export class PdfEncryptedError extends Error {
         readonly code = "pdf_encrypted" as const;
         constructor(message?: string, options?: { cause?: unknown }) {
           super(message ?? "PDF is password-protected", options);
           this.name = "PdfEncryptedError";
         }
       }
       export class PdfOpenError extends Error {
         readonly code = "pdf_open_failed" as const;
         constructor(message: string, options?: { cause?: unknown }) {
           super(message, options);
           this.name = "PdfOpenError";
         }
       }
       ```

    3. Create `src/extract/pdfjs-loader.ts` — the ONLY file in the repo that imports from `pdfjs-dist/...`. Export an async function `loadPdfDocument(input: string | Buffer | Uint8Array): Promise<PDFDocumentProxy>` that:
       - normalises `input` to `Uint8Array` (string → `readFileSync` then construct a new Uint8Array view; Buffer → `new Uint8Array(input.buffer, input.byteOffset, input.byteLength)`; Uint8Array → pass-through)
       - calls `getDocument({ data, disableWorker: true, useSystemFonts: true })`
       - registers an `onPassword` handler that is a no-op (we intentionally do NOT supply a password — pdfjs rejects with PasswordException)
       - awaits `loadingTask.promise`, catching:
         - errors where `(err as {name?: string}).name === "PasswordException"` → throw new `PdfEncryptedError("PDF is password-protected", { cause: err })`
         - any other error → throw new `PdfOpenError(\`Failed to open PDF: \${(err as Error).message}\`, { cause: err })`
       - Use `import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs"` per `verbatimModuleSyntax`.
       - Also re-export `OPS` as a value re-export so `raw-page.ts` can import it from `./pdfjs-loader.js` (single-import-site discipline; Pitfall 1).

    4. Create `src/extract/raw-page.ts`. Export `RawTextItem`, `DrawingOp`, `RawPage` interfaces (exact shape per `<interfaces>` block above). Export `extractRawPage(page: PDFPageProxy, pageNumber: number): Promise<RawPage>` that:
       - calls `page.getTextContent()` and maps each item: `x = transform[4]`, `y = transform[5]`, `width = item.width`, `height = item.height`, `fontName = item.fontName`, `fontSize` derived from `Math.hypot(transform[2], transform[3]) || Math.abs(transform[3]) || Math.abs(transform[0])`, `bold`/`italic` inferred from `textContent.styles[fontName].fontFamily.toLowerCase()` (contains "bold" / "italic" or "oblique"), `rotated` true when `transform[1] !== 0 || transform[2] !== 0`
       - calls `page.getOperatorList()` and:
         - sets `hasImages = fnArray.includes(OPS.paintImageXObject) || fnArray.includes(OPS.paintInlineImageXObject) || fnArray.includes(OPS.paintImageMaskXObject)` (import `OPS` from `./pdfjs-loader.js`, NOT directly from `pdfjs-dist`)
         - emits a minimal `drawingOps: DrawingOp[]` by scanning for `OPS.rectangle` (args = `[x, y, w, h]` → emit `{kind:"rect", x0:x, y0:y, x1:x+w, y1:y+h}`) and `OPS.constructPath` followed by `OPS.moveTo`/`OPS.lineTo` patterns (best-effort; if the operator list is empty for the fixture, an empty `drawingOps` array is acceptable for Phase 2 — Phase 3 will deepen this).
       - Treat undefined/missing `transform` slots safely under `noUncheckedIndexedAccess` (guard with `?? 0`).

    5. Create `src/extract/rasterize.ts`. Export `rasterizePage(pdfDocument: PDFDocumentProxy, page: PDFPageProxy, dpi: number): Promise<Buffer>`:
       ```typescript
       const viewport = page.getViewport({ scale: dpi / 72 });
       const canvasFactory = pdfDocument.canvasFactory;
       const { canvas, context } = canvasFactory.create(viewport.width, viewport.height);
       try {
         await page.render({ canvasContext: context, viewport, canvasFactory }).promise;
         return canvas.toBuffer("image/png") as Buffer;
       } finally {
         canvasFactory.destroy({ canvas, context });
       }
       ```
       The `as Buffer` cast is acceptable because `@napi-rs/canvas`'s `toBuffer("image/png")` returns a Node Buffer at runtime. If TypeScript narrows to `Uint8Array`, wrap: `return Buffer.from(canvas.toBuffer("image/png"))`. Do NOT call `page.cleanup()` here — that is the caller's responsibility (see pdf-handle.ts).

    6. Create `src/extract/pdf-handle.ts`. Export:
       ```typescript
       export class PdfHandle {
         // #closed flag added IFF Task 2 step 0 spike returns NOT_IDEMPOTENT — see comment.
         constructor(private readonly pdfDocument: PDFDocumentProxy) {}
         get numPages(): number { return this.pdfDocument.numPages; }
         async getRawPage(n: number): Promise<RawPage> {
           const page = await this.pdfDocument.getPage(n);
           try { return await extractRawPage(page, n); }
           finally { page.cleanup(); }
         }
         async renderPage(n: number, dpi = 200): Promise<Buffer> {
           const page = await this.pdfDocument.getPage(n);
           try { return await rasterizePage(this.pdfDocument, page, dpi); }
           finally { page.cleanup(); }
         }
         async getRawText(n: number): Promise<string> {
           const page = await this.pdfDocument.getPage(n);
           try {
             const tc = await page.getTextContent();
             return tc.items.map((it) => (it as { str: string }).str).join(" ");
           } finally { page.cleanup(); }
         }
         async extractDocumentMetadata(): Promise<DocumentMetadata> {
           const { info } = await this.pdfDocument.getMetadata();
           const inf = info as Record<string, unknown>;
           const result: DocumentMetadata = {};
           if (typeof inf.Title === "string" && inf.Title) result.title = inf.Title;
           if (typeof inf.Author === "string" && inf.Author) result.author = inf.Author;
           if (typeof inf.Subject === "string" && inf.Subject) result.subject = inf.Subject;
           if (typeof inf.Creator === "string" && inf.Creator) result.creator = inf.Creator;
           if (typeof inf.Keywords === "string" && inf.Keywords) {
             result.keywords = inf.Keywords.split(/[,;]\s*/).filter((k) => k.length > 0);
           }
           return result;
         }
         async close(): Promise<void> {
           // Body locked by Task 2 step 0 spike output. Either body is fine; either way
           // calling close() twice MUST NOT throw — that contract is enforced by extract.test.ts.
           // If spike returned NOT_IDEMPOTENT, use the #closed wrapper. Otherwise, the bare destroy().
           await this.pdfDocument.destroy();
         }
       }
       export async function openPdf(input: string | Buffer | Uint8Array): Promise<PdfHandle> {
         const doc = await loadPdfDocument(input);
         return new PdfHandle(doc);
       }
       ```
       Honor `exactOptionalPropertyTypes`: only assign keys when value is present (the conditional assigns above).

    7. Create `src/extract/index.ts` barrel (Pattern S1 — `.js` extensions, alphabetized type re-exports):
       ```typescript
       export { openPdf, PdfHandle } from "./pdf-handle.js";
       export { PdfEncryptedError, PdfOpenError } from "./errors.js";
       export type { DrawingOp, RawPage, RawTextItem } from "./raw-page.js";
       ```

    8. **DO NOT modify `src/index.ts`.** That file is owned by plan 02-03 (single-writer per CONTEXT.md wave-sequencing addendum). Acceptance criteria below verify this plan does not touch `src/index.ts`.

    9. Add `package.json` script (under existing `scripts`):
       ```
       "test:mem": "node --expose-gc --import tsx tests/mem/stress.test.ts"
       ```
       (other scripts and the `test` entry remain unchanged.)
  </action>
  <verify>
    <automated>pnpm typecheck &amp;&amp; grep -q 'pdfjs-dist/legacy/build/pdf\.mjs' src/extract/pdfjs-loader.ts &amp;&amp; [ $(grep -rE "from \"pdfjs-dist" src --include='*.ts' | grep -v 'src/extract/pdfjs-loader.ts' | wc -l) -eq 0 ] &amp;&amp; ! grep -qE 'extract/index\.js' src/index.ts &amp;&amp; grep -q '"test:mem"' package.json &amp;&amp; grep -q 'class PdfHandle' src/extract/pdf-handle.ts &amp;&amp; grep -q 'readonly code = "pdf_encrypted"' src/extract/errors.ts</automated>
  </verify>
  <acceptance_criteria>
    - `pnpm typecheck` exits 0 (covers both `tsconfig.json` and `tsconfig.test.json` per the existing script).
    - `pnpm build` exits 0. Note: at this point `src/index.ts` still only re-exports `./ast/index.js`, so `dist/index.*` does not yet expose `openPdf` — that is wired by 02-03 in Wave 3. The `src/extract/index.ts` barrel must build cleanly as an internal module.
    - `pnpm lint` exits 0 (no `any`, no `!` non-null in any new file).
    - `pdfjs-dist` is imported from exactly ONE file in `src/`: `src/extract/pdfjs-loader.ts`. Verify: `grep -rE "from [\"']pdfjs-dist" src --include='*.ts' | grep -v 'src/extract/pdfjs-loader.ts'` returns empty.
    - **`src/index.ts` is unchanged by this plan** — `grep -q "extract/index" src/index.ts` returns FALSE (i.e., the line is absent until 02-03 adds it).
    - `package.json` `dependencies` includes `pdfjs-dist` and `@napi-rs/canvas` (`node -e "const p=require('./package.json'); if(!p.dependencies['pdfjs-dist']||!p.dependencies['@napi-rs/canvas'])process.exit(1)"`).
    - `package.json.scripts['test:mem']` is non-empty (`node -e "if(!require('./package.json').scripts['test:mem'])process.exit(1)"`).
    - Error classes set `readonly code` literal via `as const` and override `this.name`: `grep -q 'this\.name = "PdfEncryptedError"' src/extract/errors.ts` and `grep -q 'this\.name = "PdfOpenError"' src/extract/errors.ts`.
    - Step-0 spike output (`IDEMPOTENT` or `NOT_IDEMPOTENT`) is recorded as a code comment in `src/extract/pdf-handle.ts` directly above `close()`. (`grep -E "IDEMPOTENT|NOT_IDEMPOTENT" src/extract/pdf-handle.ts` returns at least one match.)
  </acceptance_criteria>
  <done>Build, typecheck, and lint all pass. Single pdfjs import site enforced by grep. `src/index.ts` unchanged. close() idempotency locked by step-0 spike.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Unit tests for extract + memory stress harness</name>
  <files>src/extract/extract.test.ts, tests/mem/stress.test.ts</files>
  <read_first>
    - src/ast/schema.test.ts (style anchor — Pattern S4)
    - src/extract/pdf-handle.ts (the SUT; includes spike-result comment above close())
    - src/extract/errors.ts (assertions target)
    - .planning/phases/02-extract-generate-parallel/02-RESEARCH.md §"Memory Stress Methodology" + §"Phase Requirements → Test Map"
    - .planning/phases/02-extract-generate-parallel/02-CONTEXT.md §"Memory stress test" — local assert binding, CI continue-on-error
    - vitest.config.ts (confirm include = `src/**/*.test.ts`)
    - tests/fixtures/pdf/MANIFEST.md (verify fixture filenames match Task 1)
  </read_first>
  <behavior>
    - Test "openPdf returns handle with numPages > 0 for clean fixture"
    - Test "getRawPage(1) returns RawPage with items.length > 0 and a string `text` per item"
    - Test "renderPage(1, 200) returns Buffer whose first 8 bytes equal the PNG signature [0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]"
    - Test "getRawText(1) returns a non-empty string"
    - Test "extractDocumentMetadata returns an object (may be empty {} for synthetic) with no extra keys beyond title/author/subject/creator/keywords"
    - Test "openPdf on encrypted fixture rejects with PdfEncryptedError whose `code === 'pdf_encrypted'` and `name === 'PdfEncryptedError'`"
    - Test "openPdf on a non-existent path rejects with PdfOpenError whose `code === 'pdf_open_failed'`"
    - Test "close() is idempotent: calling it twice resolves without throwing" — UNCONDITIONAL (Task 2 step 0 spike locked the implementation to guarantee this).
    - Stress harness: 5 iterations, logs JSON samples, computes spreadPct, **asserts `spreadPct <= 20`** (BLOCKER-4 fix). CI wraps in `continue-on-error: true` (Phase 2 only); the local harness gate is binding.
  </behavior>
  <action>
    1. Create `src/extract/extract.test.ts` (style anchor: `src/ast/schema.test.ts`). Imports from `./index.js`. Includes describe blocks for `openPdf`, `PdfHandle.getRawPage`, `PdfHandle.renderPage`, `PdfHandle.getRawText`, `PdfHandle.extractDocumentMetadata`, `PdfHandle.close`, `error classes` (≥ 7 describes). The close-idempotency test is UNCONDITIONAL:

       ```typescript
       describe("PdfHandle.close", () => {
         it("is idempotent: a second call does not throw", async () => {
           const pdf = await openPdf(CLEAN);
           await pdf.close();
           // Locked behavior — see Task 2 step 0 spike output recorded in pdf-handle.ts.
           // If pdfjs's destroy() was not idempotent, pdf-handle.ts wraps with a #closed guard.
           // Either way, this assertion is the binding contract.
           await expect(pdf.close()).resolves.not.toThrow();
         });
       });
       ```

       Use the encrypted fixture path constant and assert via `.rejects.toMatchObject({ name, code })`. Use the PNG magic hex `"89504e470d0a1a0a"` as a literal substring assertion via `buf.subarray(0,8).toString("hex")`. Metadata test asserts only allowed keys via `for (const k of Object.keys(meta)) expect(allowed.has(k)).toBe(true)`. Error-class tests construct each class and assert `code` and `name`.

       NO conditional logic in any test based on pdfjs runtime behavior. Step-0 spike locks the behavior at implementation time.

    2. Create `tests/mem/stress.test.ts` (invoked via `pnpm test:mem`; NOT picked up by default vitest because `vitest.config.ts` includes only `src/**/*.test.ts`). The harness **must assert** spread bounds (BLOCKER-4 fix):

       ```typescript
       /**
        * 5-iteration RSS stress harness for EXT-06 (SC#2).
        * Invoked via `pnpm test:mem`. NOT a vitest test (file lives outside src/**).
        *
        * BLOCKER-4: the harness MUST be capable of failing locally. CI wraps this step
        * in `continue-on-error: true` for Phase 2 only (CONTEXT.md). Phase 7 removes the
        * wrapper. The local assertion stays binding regardless.
        *
        * Prerequisite: generate the fixture first via
        *   pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts
        */
       import path from "node:path";
       import { existsSync } from "node:fs";
       import { openPdf } from "../../src/extract/index.ts";
       import { strict as assert } from "node:assert";

       const FIXTURE = process.env.MEM_FIXTURE
         ?? path.resolve(import.meta.dirname, "../fixtures/pdf-scripts/.cache/synthetic-200p.pdf");

       if (!existsSync(FIXTURE)) {
         console.error(`Stress fixture missing at ${FIXTURE} — run: pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts`);
         process.exit(1);
       }

       const ITERATIONS = 5;
       const samples: number[] = [];

       for (let i = 0; i < ITERATIONS; i++) {
         if (globalThis.gc) globalThis.gc();
         const before = process.memoryUsage().rss;
         const pdf = await openPdf(FIXTURE);
         for (let n = 1; n <= pdf.numPages; n++) {
           const raw = await pdf.getRawPage(n);
           void raw.hasImages;
           if (n % 10 === 0) await pdf.renderPage(n, 200);
         }
         await pdf.close();
         if (globalThis.gc) globalThis.gc();
         const after = process.memoryUsage().rss;
         samples.push(after);
         console.log(JSON.stringify({ iteration: i, rss_before: before, rss_after: after }));
       }

       const min = Math.min(...samples);
       const max = Math.max(...samples);
       const sorted = samples.slice().sort((a, b) => a - b);
       const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
       const spreadPct = median > 0 ? ((max - min) / median) * 100 : 0;

       console.log(JSON.stringify({ samples, min, max, median, spreadPct }));

       // BLOCKER-4: binding local assertion. The CI workflow wrapper (continue-on-error: true
       // in Phase 2) decides whether this failure blocks the PR, but the harness itself
       // MUST be capable of failing.
       assert.ok(
         spreadPct <= 20,
         `RSS spread ${spreadPct.toFixed(2)}% exceeds 20% across ${ITERATIONS} iterations (samples: ${JSON.stringify(samples)})`
       );
       ```

       Note: we use `node:assert` (not `vitest.expect`) because this file runs under `node --import tsx`, NOT under vitest. The assertion is identical in effect — it throws on failure with a non-zero exit code.
  </action>
  <verify>
    <automated>pnpm vitest run src/extract/extract.test.ts --reporter=dot</automated>
  </verify>
  <acceptance_criteria>
    - `pnpm vitest run src/extract/extract.test.ts` exits 0 with all describe blocks reported and zero failures.
    - The test file contains a describe for each of: `openPdf`, `PdfHandle.getRawPage`, `PdfHandle.renderPage`, `PdfHandle.getRawText`, `PdfHandle.extractDocumentMetadata`, `PdfHandle.close`, `error classes` (`grep -cE '^describe\(' src/extract/extract.test.ts` ≥ 7).
    - PNG signature assertion is literal: `grep -q '89504e470d0a1a0a' src/extract/extract.test.ts`.
    - The close-idempotency test exists and is UNCONDITIONAL — no `if`/`try`/`catch` branching on pdfjs runtime: `grep -A 10 "PdfHandle.close" src/extract/extract.test.ts | grep -q "resolves.not.toThrow"`, and `awk '/describe\("PdfHandle.close"/,/^}\);$/' src/extract/extract.test.ts | grep -cE "try\s*\{|catch" | awk '{exit ($1==0)?0:1}'`.
    - Stress harness exists at `tests/mem/stress.test.ts` AND contains the binding spread assertion: `grep -q "spreadPct <= 20\|spreadPct &lt;= 20\|assert.ok" tests/mem/stress.test.ts` AND `grep -q "spread" tests/mem/stress.test.ts` AND `grep -q "20" tests/mem/stress.test.ts`. The forbidden Phase-2-log-only language MUST NOT be present: `! grep -q "Phase 2: log only" tests/mem/stress.test.ts` AND `! grep -q "Do NOT throw on spread" tests/mem/stress.test.ts`.
    - Stress harness is not picked up by default vitest: `pnpm vitest list 2>&1 | grep -c "tests/mem"` returns 0.
    - Running `pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts && pnpm test:mem` exits 0 when memory stays bounded and prints at least one JSON line containing `spreadPct`. If `spreadPct > 20`, the harness exits non-zero (verifiable manually by injecting a leak).
  </acceptance_criteria>
  <done>All extract unit tests green with unconditional close-idempotency assertion. Memory stress harness runnable, logs samples, and fails locally when spreadPct > 20.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| consumer → openPdf(path) | Untrusted file path crosses into Node fs.readFileSync |
| consumer → openPdf(Buffer/Uint8Array) | Untrusted PDF bytes parsed by pdfjs-dist |
| pdf-lib fixture script → committed encrypted PDF | Dev-only; runs at fixture-generation time |
| install tarball → consumer machine (DIST-04, but exercised here via deps) | Untrusted package contents at install time — out of scope this plan |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-01 | D (DoS — memory bomb) | `src/extract/pdf-handle.ts` getRawPage / renderPage on maliciously large PDFs | mitigate | Lifecycle discipline: `page.cleanup()` in every `finally`, `canvasFactory.destroy()` after every render, `pdf.close()` calls `pdfDocument.destroy()`. EXT-06 stress test asserts RSS spread ≤ 20% locally; CI wraps in continue-on-error for Phase 2. |
| T-02-02 | D (DoS — infinite loop) | pdfjs operator-list parsing in `raw-page.ts` | accept | pdfjs-dist is the parser; we do not add a custom timeout layer in Phase 2. Phase 5 orchestration will introduce a per-page timeout via RunContext's AbortSignal. |
| T-02-03 | E (Elevation — JS in PDF) | pdfjs-dist getDocument | mitigate | pdfjs-dist v5 has JavaScript execution disabled by default in `disableWorker:true` Node mode and does not execute embedded JS in our open path (no `enableScripting` flag set). We rely on the upstream library's default; documented in `pdfjs-loader.ts` header comment. |
| T-02-04 | T (Tampering — path traversal) | `openPdf(input: string)` when consumer passes user-supplied path | accept | Library API; path-traversal hardening is the consumer's responsibility (a Node library cannot meaningfully sandbox `fs.readFileSync`). Documented in JSDoc on `openPdf`: "Resolve and validate paths in your application layer; this function does not sanitize." |
| T-02-05 | I (Info disclosure — encrypted bypass) | PasswordException detection in `pdfjs-loader.ts` | mitigate | We do NOT supply a password via `onPassword`; encrypted PDFs always throw `PdfEncryptedError`. EXT-07 unit test asserts this. |
| T-02-06 | S/T (Supply chain — fixture pdf-lib) | dev-time fixture generation | accept | `pdf-lib` is devDep only, never imported from `src/`. Lint-equivalent enforcement: `grep -rE "from [\"']pdf-lib" src/` returns empty (verified by acceptance criteria above). |
</threat_model>

<verification>
- `pnpm typecheck` green (both `tsconfig.json` and `tsconfig.test.json`).
- `pnpm build` green (internal `src/extract/index.ts` barrel compiles; public re-export added by 02-03).
- `pnpm lint` green (no `any`, no `!`).
- `pnpm vitest run src/extract/extract.test.ts` green; close-idempotency is unconditional.
- `pnpm publint` green (no regression from Phase 1).
- `pnpm attw --pack` green.
- Single-pdfjs-import-site grep returns 0 violations.
- `src/index.ts` is unchanged by this plan (single-writer is 02-03).
- `pnpm test:mem` runs end-to-end after generating the 200-page fixture and asserts spreadPct ≤ 20 locally.
</verification>

<success_criteria>
1. `openPdf(path)` opens a real PDF via pdfjs v5 legacy + `@napi-rs/canvas`-backed CanvasFactory and exposes the full handle surface (EXT-01..05).
2. Encrypted fixture throws `PdfEncryptedError` (EXT-07); generic open failures throw `PdfOpenError`.
3. 5-iteration RSS stress harness runs cleanly end-to-end on a 200-page synthetic PDF and asserts `spreadPct <= 20` locally (EXT-06; CI is non-blocking in Phase 2).
4. `close()` is idempotent — locked unconditionally by the Task 2 step-0 spike (either pdfjs is natively idempotent or `#closed` guard makes it so).
5. `src/extract/` is internally consistent and built; the consumer-facing `import { openPdf, ... } from 'pdf-to-docx'` line is wired in Wave 3 by plan 02-03 (API-06 finalized there).
</success_criteria>

<output>
After completion, create `.planning/phases/02-extract-generate-parallel/02-01-SUMMARY.md` covering: files created, deps added, spike outcome (IDEMPOTENT vs NOT_IDEMPOTENT), fixture inventory, test counts, memory-stress numbers from the local run (samples + spreadPct), and any deferred items (e.g., custom CanvasFactory if needed).
</output>
