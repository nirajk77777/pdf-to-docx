# Phase 2: Extract + Generate (parallel) — Pattern Map

**Mapped:** 2026-05-12
**Phase directory:** `.planning/phases/02-extract-generate-parallel/`
**Plans:** `02-01-extract`, `02-02-generate`, `02-03-publish-scaffold`

**Files classified:** 36
**Analogs found:** 19 / 36 (greenfield modules dominate; remainder reference closest stylistic predecessor)

---

## Greenfield Notice

Phase 2 introduces the *first* `extract/` and `generate/` modules. There is **no in-codebase predecessor** for pdfjs-dist consumers, `@napi-rs/canvas` glue, `docx` library callers, OOXML zip inspection, install-matrix fixtures, or 200-page memory-stress harnesses. The closest stylistic predecessor for **all** new `src/**` modules is **`src/ast/`** (Phase 1 — frozen). That module establishes the project's conventions for:

- Barrel `index.ts` re-exporting selected symbols only
- Zod schema as single source of truth + types in a separate `types.ts` derived via `z.infer`
- Compile-time `assertNever` exhaustiveness check at discriminator default branches
- Co-located `*.test.ts` files
- Strict TS settings (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `isolatedModules`) — already enforced by `tsconfig.json`
- Biome lint floor: no `any`, no non-null `!`, double quotes, semi, 2-space, line 100

`tsdown.config.ts`, `vitest.config.ts`, `package.json` exports map, `.github/workflows/ci.yml`, and `.github/workflows/engine-floor.yml` (all Phase 1) are the analogs for the publish-scaffold work in plan 02-03.

---

## File Classification

### Plan 02-01: `src/extract/`

| New File | Role | Data Flow | Closest Analog | Match Quality |
|----------|------|-----------|----------------|---------------|
| `src/extract/index.ts` | barrel | re-export | `src/ast/index.ts` | exact (barrel style) |
| `src/extract/pdfjs-loader.ts` | adapter (pdfjs wrapper) | one-shot load | none in codebase | greenfield (no analog) |
| `src/extract/pdf-handle.ts` | class / resource handle | request-response + lifecycle | none | greenfield |
| `src/extract/raw-page.ts` | transform | pdfjs page → RawPage | none | greenfield |
| `src/extract/rasterize.ts` | adapter (canvas) | request-response (page → PNG Buffer) | none | greenfield |
| `src/extract/canvas-factory.ts` (optional) | adapter (pdfjs factory) | callback API | none | greenfield |
| `src/extract/errors.ts` | typed-error module | sync throw | none (pattern shown in CONTEXT.md) | greenfield — pattern dictated by CONTEXT.md §"Typed errors" |
| `src/extract/extract.test.ts` | unit test | vitest | `src/ast/schema.test.ts` | exact (style) |

### Plan 02-02: `src/generate/`

| New File | Role | Data Flow | Closest Analog | Match Quality |
|----------|------|-----------|----------------|---------------|
| `src/generate/index.ts` | barrel | re-export | `src/ast/index.ts` | exact |
| `src/generate/docx-builder.ts` | service (AST → Document) | transform | none | greenfield |
| `src/generate/numbering-bank.ts` | static config + allocator class | stateful counter | none | greenfield |
| `src/generate/render-block.ts` | dispatch (discriminated union) | transform | `src/ast/types.test.ts` (the exhaustiveness switch demo) | partial — same switch + `assertNever` shape |
| `src/generate/render-runs.ts` | transform | TextRun → docx TextRun | none | greenfield |
| `src/generate/render-table.ts` | transform (recursive) | TableBlock → docx Table | none | greenfield |
| `src/generate/render-image.ts` | transform | ImageBlock → ImageRun | none | greenfield |
| `src/generate/generate.test.ts` | unit + OOXML inspection test | vitest | `src/ast/schema.test.ts` | partial (vitest style only; OOXML is novel) |

### Plan 02-03: publish-scaffold + shared

| New / Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---------------------|------|-----------|----------------|---------------|
| `src/index.ts` (modified) | public barrel | re-export | `src/index.ts` (current) | exact (extend existing) |
| `package.json` (modified) | manifest | config | `package.json` (current) | exact (extend existing) |
| `tsdown.config.ts` (modified or unchanged) | build config | config | `tsdown.config.ts` (current) | exact |
| `.github/workflows/ci.yml` (modified) | CI matrix | config | `.github/workflows/ci.yml` (current) | exact (extend job graph) |
| `.github/workflows/install-matrix.yml` (new, optional split) | CI job | config | `.github/workflows/engine-floor.yml` | role-match (separate-workflow style) |
| `tests/install-matrix/cjs/package.json` | fixture manifest | config | none | greenfield |
| `tests/install-matrix/cjs/smoke.cjs` | fixture smoke script | CLI exec | `src/smoke.test.ts` | partial (smoke-test naming only) |
| `tests/install-matrix/esm/package.json` | fixture manifest | config | none | greenfield |
| `tests/install-matrix/esm/smoke.mjs` | fixture smoke script | CLI exec | `src/smoke.test.ts` | partial |
| `tests/install-matrix/nextjs/package.json` | fixture manifest | config | none | greenfield |
| `tests/install-matrix/nextjs/next.config.mjs` | framework config | config | none | greenfield |
| `tests/install-matrix/nextjs/app/api/convert/route.ts` | Next route handler | request-response | none | greenfield |
| `tests/install-matrix/nextjs/smoke.sh` | CI helper | shell | none | greenfield |
| `tests/install-matrix/_shared/tiny-ast.ts` | shared fixture | data | hand-built AST (none in repo) | greenfield |
| `tests/install-matrix/README.md` | docs | docs | none | greenfield |
| `tests/fixtures/pdf/MANIFEST.md` | docs (provenance) | docs | none | greenfield |
| `tests/fixtures/pdf/clean-single-column.pdf` | binary fixture | data | none | greenfield (vendored) |
| `tests/fixtures/pdf/encrypted-known-password.pdf` | binary fixture | data | none | greenfield (vendored) |
| `tests/fixtures/pdf-scripts/make-200-page.ts` | dev script (fixture generator) | one-shot | none | greenfield |
| `tests/fixtures/pdf-scripts/make-encrypted.ts` | dev script | one-shot | none | greenfield |
| `tests/fixtures/ast/golden-*.ts` (heading, lists, table-spans, image, full) | fixture (typed data) | data | `src/ast/types.test.ts` (types imported from `./index.js`) | role-match (consumes AST types) |
| `tests/fixtures/img/tiny.png` | binary fixture | data | none | greenfield (vendored) |
| `tests/helpers/docx-inspect.ts` | test helper | transform (zip+xml → JS) | none | greenfield |
| `tests/mem/stress.test.ts` | stress script | iterative measurement | none | greenfield |
| `.gitignore` (modified) | config | config | `.gitignore` (current) | exact (extend) |

---

## Shared Patterns (apply across all new files)

These come from the *existing* Phase 1 codebase and are non-negotiable for everything Phase 2 writes.

### S1. Barrel `index.ts` style

**Source:** `src/ast/index.ts` (lines 1-20)
**Apply to:** `src/extract/index.ts`, `src/generate/index.ts`, modified `src/index.ts`

```typescript
export * from "./schema.js";
export type {
  Alignment,
  Block,
  DocumentAST,
  // ...explicit list, alphabetized
} from "./types.js";
export { assertNever } from "./types.js";
```

Rules extracted:
- `.js` extension on every relative import (NodeNext resolver + `verbatimModuleSyntax`)
- `export type { ... }` for type-only re-exports; values via plain `export`
- Alphabetized identifiers inside the brace list
- One blank line between the value re-export and the type re-export blocks (if both present)

### S2. Strict TS settings

**Source:** `tsconfig.json` (whole file)
**Apply to:** every new `.ts` file

Constraints already enforced:
- `noUncheckedIndexedAccess: true` — array/record access yields `T | undefined`; handle the undefined case
- `exactOptionalPropertyTypes: true` — never assign `undefined` to a missing optional; either include the key with a value or omit it
- `noImplicitOverride: true`
- `verbatimModuleSyntax: true` — must write `import type { X }` for types
- `isolatedModules: true` — no const-enums, no namespace tricks

### S3. Biome lint floor

**Source:** `biome.json` (lines 14-20)
**Apply to:** every new `.ts`/`.tsx`/`.mjs`/`.cjs`

```json
"linter": {
  "rules": {
    "recommended": true,
    "style": { "noNonNullAssertion": "warn" },
    "suspicious": { "noExplicitAny": "error" }
  }
}
```

- **No `any`** — `noExplicitAny` is an *error*. Use `unknown` and narrow.
- **No `!` non-null** — warning, avoid. Use `if (x === undefined) throw …` or early return.
- Double quotes, 2-space, trailing commas, semicolons, line width 100.

### S4. Co-located vitest tests

**Source:** `src/ast/schema.test.ts` (lines 1-3), `vitest.config.ts` (`include: ["src/**/*.test.ts"]`)
**Apply to:** `src/extract/extract.test.ts`, `src/generate/generate.test.ts`

```typescript
import { describe, expect, it } from "vitest";
import { z } from "zod"; // only if needed
import { /* ... */ } from "./schema.js"; // local relative imports use .js
```

- Tests live next to source files in `src/**`, **not** under `tests/`.
- `tests/` is reserved for fixtures, install-matrix, helpers, mem stress (per RESEARCH.md §"Recommended Project Structure"). `vitest.config.ts` does **not** pick up `tests/**` — anything there must be invoked explicitly.
- `describe("Subject", () => { it("does X", ...) })`; named describe blocks reflect the symbol under test.

### S5. Phase 1 commit / GSD discipline

**Source:** project CLAUDE.md ("No AI co-author trailers"; GSD workflow enforcement) + `.planning/phases/01-foundations-ast-options-context-ci/01-VERIFICATION.md` reference
**Apply to:** every commit in Phase 2

- Plain commit messages, no `Co-Authored-By: Claude`.
- Edits funneled through `/gsd-execute-phase`.

### S6. Typed-error class style

**Source:** CONTEXT.md (lines 63-69) — pattern *declared* but no in-code example yet
**Apply to:** `src/extract/errors.ts`, eventually `src/llm/errors.ts` (Phase 4)

```typescript
export class PdfEncryptedError extends Error {
  readonly code = "pdf_encrypted" as const;
  constructor(message?: string) {
    super(message ?? "PDF is password-protected");
    this.name = "PdfEncryptedError";
  }
}
```

Rules:
- Discriminating `readonly code` literal field with `as const`
- Override `this.name` to the class name (so `err.name === "PdfEncryptedError"` works for downstream branching)
- Default-message argument optional
- Wrap underlying causes via the standard `{ cause: err }` second arg (Node 22 stable): `super(msg, { cause: err })`
- Throw — do not return `Result<T,E>` style

### S7. CI matrix style

**Source:** `.github/workflows/ci.yml` (lines 1-58)
**Apply to:** any new workflow file in `.github/workflows/`

- Pin third-party actions by **commit SHA**, not tag (see lines 27, 31, 37 — `actions/checkout@11bd71...`, `pnpm/action-setup@fe02b3...`, `actions/setup-node@39370e...`).
- `concurrency` block to cancel in-flight runs.
- `permissions: contents: read` minimum.
- `fail-fast: false` on matrix builds.
- pnpm `9.15.0` + Node `22, 24` matrix; cache: `pnpm`.

### S8. CLAUDE.md "What NOT to Use" boundary

**Source:** project CLAUDE.md
**Apply to:** every new dependency choice

- `pdf-lib` is allowed **only in devDependencies** for fixture generation — never imported from `src/`.
- `@google/generative-ai` is banned; not relevant to Phase 2 but listed for consistency.
- No `canvas` (Automattic), `puppeteer`, `tesseract`, `node-fetch`, `dotenv` (as runtime dep), `pdf-parse`, `pdf-lib` in `src/`.

---

## Per-File Pattern Assignments

### `src/extract/index.ts` (barrel)

**Analog:** `src/ast/index.ts` — exact match.

**Excerpt to copy** (`src/ast/index.ts` lines 1-20):
```typescript
export * from "./schema.js";
export type {
  Alignment, /* ... */
} from "./types.js";
export { assertNever } from "./types.js";
```

**Apply:** export `openPdf` (value) and types `PdfHandle`, `RawPage`, `RawTextItem`, `DrawingOp`, `PdfEncryptedError`, `PdfOpenError`. Keep alphabetized; `export type { ... }` for pure types, plain `export` for the error classes and `openPdf` function.

---

### `src/extract/pdfjs-loader.ts` (adapter, greenfield)

**No in-codebase analog.** Use RESEARCH.md §"Pattern 1: pdfjs-dist v5 Legacy Build in Node" (lines 316-368) verbatim as the starting point.

Key rules:
- Single import site for `pdfjs-dist` in the whole repo (RESEARCH.md §"Pitfall 1", line 729-734). No other `src/` file may `import from "pdfjs-dist/..."`.
- Import path: `"pdfjs-dist/legacy/build/pdf.mjs"` only.
- `disableWorker: true` on `getDocument`.
- Catch `PasswordException` (detect via `err.name === "PasswordException"`) → throw `PdfEncryptedError`. All other open failures → `PdfOpenError` with `{ cause: err }`.

**Style overlay from `src/ast/`:** strict types (no `any`); narrow `unknown` with type predicates rather than casts.

---

### `src/extract/pdf-handle.ts` (resource handle class, greenfield)

**No analog.** Construction shape derived from RESEARCH.md and CONTEXT.md.

Shape:
```typescript
export class PdfHandle {
  constructor(private readonly pdfDocument: PDFDocumentProxy) {}
  get numPages(): number { return this.pdfDocument.numPages; }
  async getRawPage(n: number): Promise<RawPage> { /* delegates to raw-page.ts */ }
  async renderPage(n: number, dpi = 200): Promise<Buffer> { /* delegates to rasterize.ts */ }
  async getRawText(n: number): Promise<string> { /* uses page.getTextContent */ }
  async extractDocumentMetadata(): Promise<DocumentMetadata> { /* uses pdfDocument.getMetadata */ }
  async close(): Promise<void> { await this.pdfDocument.destroy(); }
}
```

**Lifecycle discipline** (RESEARCH.md §"Pitfall 3", lines 743-748): every internal page acquisition wraps `getPage(n) → fn(page) → page.cleanup()` in a `try/finally`. `close()` is idempotent and always calls `destroy()`.

**Style overlay:** `verbatimModuleSyntax` requires `import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs"`. `DocumentMetadata` type comes from `../ast/index.js`.

---

### `src/extract/raw-page.ts` (transform, greenfield)

**No analog.** Follow RESEARCH.md §"Pattern 3: RawPage Extraction" (lines 443-480).

Key rules:
- Use `OPS` enum from pdfjs — never literal op codes.
- `RawPage` is a *new exported type*; define it locally and re-export from `index.ts`. Use a Zod schema if it crosses an API boundary that benefits from runtime validation; otherwise a plain `type` is acceptable (matches Phase 1's split between `schema.ts` and `types.ts`).
- Position derived from `transform[4]` (x) and `transform[5]` (y).

---

### `src/extract/rasterize.ts` (adapter, greenfield)

**No analog.** Follow RESEARCH.md §"Pattern 2: CanvasFactory Integration" — OPTION A (lines 386-399).

Key rules:
- Use `pdfDocument.canvasFactory` (pdfjs's built-in) — do **not** instantiate `NodeCanvasFactory` ourselves unless we override behavior.
- DPI → scale: `viewport = page.getViewport({ scale: dpi / 72 })`.
- After render: `canvasFactory.destroy({ canvas, context })` then `page.cleanup()` in a `finally` block.
- Return `Buffer` from `canvas.toBuffer("image/png")`.

---

### `src/extract/canvas-factory.ts` (optional override, greenfield)

**Only create this file if memory-stress instrumentation demands a custom factory.** RESEARCH.md §"Pattern 2 OPTION B" (lines 401-436) shows the shape. Default plan is to omit this file in Phase 2.

---

### `src/extract/errors.ts` (typed-error module, greenfield)

**Pattern source:** CONTEXT.md lines 63-72 (shared pattern S6 above).

Classes to export:
- `PdfEncryptedError` (`code = "pdf_encrypted"`)
- `PdfOpenError` (`code = "pdf_open_failed"`)

Both extend `Error`, set `this.name`, expose `readonly code` literal.

---

### `src/extract/extract.test.ts` (vitest)

**Analog:** `src/ast/schema.test.ts` — exact style match.

**Imports excerpt** (`src/ast/schema.test.ts` lines 1-3):
```typescript
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { BlockSchema, DocumentASTSchema, PageContentSchema, TextRunSchema } from "./schema.js";
```

**`describe`/`it` style** (`src/ast/schema.test.ts` lines 5-23):
```typescript
describe("TextRunSchema", () => {
  it("accepts a plain text run", () => {
    expect(TextRunSchema.parse({ text: "hello" })).toEqual({ text: "hello" });
  });
});
```

**Apply:** one `describe` per public method on `PdfHandle` (`openPdf`, `getRawPage`, `renderPage`, `getRawText`, `metadata`, `encrypted`). Per-test fixture path read with `path.resolve(__dirname, "../../tests/fixtures/pdf/...")` — but note `__dirname` is unavailable under NodeNext ESM; use `import.meta.dirname` (Node 22 stable).

**Error-throw assertion style** (`src/ast/schema.test.ts` lines 30-32):
```typescript
it("rejects heading level 7", () => {
  expect(() => BlockSchema.parse({ type: "heading", level: 7, runs: [] })).toThrow();
});
```

For typed errors, assert both type and `code`:
```typescript
await expect(openPdf("tests/fixtures/pdf/encrypted-known-password.pdf"))
  .rejects.toMatchObject({ name: "PdfEncryptedError", code: "pdf_encrypted" });
```

---

### `src/generate/index.ts` (barrel)

**Analog:** `src/ast/index.ts` — exact.

**Apply:** export `generateDocx` value plus any public input-shape types. Plan 02-02 should keep this surface minimal — only what `src/index.ts` re-exports.

---

### `src/generate/docx-builder.ts` (service, greenfield)

**No analog.** Follow RESEARCH.md §"Pattern 4" (lines 482-590) for `Document` assembly.

Style rules carried from Phase 1:
- One default export is **not** the convention here — use named exports. (`src/ast/` has only named exports.)
- Top-level config (`NUMBERING_BANK`) lives in a dedicated module (`numbering-bank.ts`) — do not inline.
- All `docx` library types imported with `import { Document, Paragraph, ... } from "docx"` (value imports; the library re-exports value-and-type from same name).

---

### `src/generate/numbering-bank.ts` (config + allocator, greenfield)

**No analog.** Pattern from RESEARCH.md §"Pattern 4" lines 498-557.

Constraints:
- Export `NUMBERING_BANK` as a frozen const (use `as const satisfies …` to keep the literal types).
- `NumberingInstanceAllocator` class is **per-document**; instantiate in `docx-builder.ts`, never module-level (would leak counter state across docs).
- Reference identifiers: `p2d-decimal`, `p2d-lower-alpha`, `p2d-lower-roman`, `p2d-upper-roman`, `p2d-bullet` (verbatim from RESEARCH.md). Treat these as public-stable strings for the lifetime of v1.

---

### `src/generate/render-block.ts` (dispatch, partial analog)

**Analog:** `src/ast/types.test.ts` lines 9-30 (the complete switch over `Block.type` + `assertNever`).

**Excerpt to copy** (`src/ast/types.test.ts` lines 10-30):
```typescript
function render(b: Block): string {
  switch (b.type) {
    case "heading":         return "h";
    case "paragraph":       return "p";
    case "list":            return "l";
    case "table":           return "t";
    case "image":           return "i";
    case "pageBreak":       return "pb";
    case "horizontalRule":  return "hr";
    default:                return assertNever(b);
  }
}
```

**Apply:** the real `renderBlock` returns `docx` `Paragraph[] | Table` (some blocks emit multiple Paragraphs, e.g., list expands to N paragraphs). The `default: return assertNever(b)` line is **mandatory** — adding a new `Block` variant in Phase 1's schema must fire a compile error here in Phase 2.

`assertNever` is imported from `../ast/index.js` — do not redefine.

---

### `src/generate/render-runs.ts` (transform, greenfield)

**No analog.** Reads `TextRun` from `../ast/index.js`. Maps each formatting flag (`bold`, `italic`, etc.) and `href` (→ `ExternalHyperlink`) and `equation` (→ `font: "Consolas"`, RESEARCH.md §"Pattern" GEN-09).

Style rule: when `TextRun.equation === true`, *do not* also try to parse LaTeX. Emit plain text with the monospace font. CONTEXT.md is explicit.

---

### `src/generate/render-table.ts` (transform, greenfield)

**No analog.** Follow RESEARCH.md §"Pattern 5" (lines 598-625).

Note: `TableBlockSchema` is intentionally **not** annotated `z.ZodType<TableBlockInput>` for discriminator inference reasons documented in `src/ast/schema.ts` lines 118-126. The render code reads the inferred `TableBlock` type; that compile-time `satisfies` assertion in `schema.ts` lines 130-134 guarantees the structure.

Mapping: `cell.colSpan → columnSpan`, `cell.rowSpan → rowSpan` (docx prop names) — see assertion table in RESEARCH.md §"Minimal OOXML XPath" rows for `gridSpan` / `vMerge` expectations.

---

### `src/generate/render-image.ts` (transform, greenfield)

**No analog.** Follow RESEARCH.md §"Pattern 8" (lines 666-693).

Constraint: `ImageBlock.data` is `Uint8Array` (per `src/ast/schema.ts` line 59). docx `ImageRun` accepts `Buffer | Uint8Array`; pass through. Optional dims (`widthPt`/`heightPt`) translate from points to docx EMU only if both are present — match `exactOptionalPropertyTypes`.

---

### `src/generate/generate.test.ts` (vitest + OOXML inspection)

**Analog (style):** `src/ast/schema.test.ts`.

**Imports excerpt to mimic:**
```typescript
import { describe, expect, it } from "vitest";
import { generateDocx } from "./index.js";
import { inspectDocx } from "../../tests/helpers/docx-inspect.js"; // see entry below
import { goldenLists } from "../../tests/fixtures/ast/golden-lists.js";
```

**Source-blindness assertion** (RESEARCH.md SC#4):
```typescript
const a = await generateDocx({ ...ast, pages: ast.pages.map(p => ({ ...p, source: "deterministic" as const })) });
const b = await generateDocx({ ...ast, pages: ast.pages.map(p => ({ ...p, source: "llm" as const })) });
expect(Buffer.compare(a, b)).toBe(0);
```

**Note path traversal:** `vitest.config.ts` only `include`s `src/**/*.test.ts`. Importing fixtures from `tests/fixtures/ast/*.ts` works because Vitest compiles them on demand; just ensure the relative-path `.js` extension is correct under NodeNext.

---

### `src/index.ts` (modified)

**Current state** (`src/index.ts` lines 1-5):
```typescript
// Public library entrypoint for pdf-to-docx.
// Phase 1 ships the shared AST contract.
// Downstream phases append: extract, triage, deterministic, llm, validate, generate, convert.

export * from "./ast/index.js";
```

**Apply:** append two lines, matching the comment's plan. Final form:
```typescript
export * from "./ast/index.js";
export * from "./extract/index.js";
export * from "./generate/index.js";
```

Order matters for tree-shake stability; keep ast first (existing consumers).

---

### `package.json` (modified)

**Current state** is exact analog. Add to `dependencies`: `pdfjs-dist`, `@napi-rs/canvas`, `docx`. Add to `devDependencies`: `fast-xml-parser`, `jszip`, `pdf-lib`, plus Next.js peer test deps if needed. Add scripts:
- `"test:mem": "node --expose-gc --import tsx tests/mem/stress.test.ts"`
- `"test:install-matrix": "<orchestration script or call into CI yaml>"`

**Exports map** (`package.json` lines 14-25) already correct — do not modify the structure.

---

### `tsdown.config.ts` (likely unchanged)

**Current state** (`tsdown.config.ts` lines 1-13) emits ESM+CJS + `.d.ts`/`.d.cts`. Verify (via `attw --pack` + `publint` in CI, already wired) that adding `src/extract/` and `src/generate/` does not change the public dist surface — `entry: ["src/index.ts"]` is single-entry, so all submodule code is reachable via the barrel.

If `pdfjs-dist` triggers bundling problems (it shouldn't with `target: "node22"` + ESM output), add it to an `external` array — but only after observing the failure.

---

### `.github/workflows/ci.yml` (modified)

**Analog:** itself. Append (or chain) a job for install-matrix; depend on `build`. Mirror the existing job's pin-by-SHA action style (lines 27-43).

Sketch:
```yaml
install-matrix:
  name: install-matrix-${{ matrix.fixture }}
  needs: build
  runs-on: ubuntu-latest
  strategy:
    matrix:
      fixture: [cjs, esm, nextjs]
  steps:
    - uses: actions/checkout@<sha>
    - uses: actions/setup-node@<sha>
      with: { node-version: 22 }
    - run: pnpm install --frozen-lockfile
    - run: pnpm pack
    - run: cd tests/install-matrix/${{ matrix.fixture }} && npm install ../../../pdf-to-docx-*.tgz && node smoke.<ext>
```

Memory stress is **non-blocking** in Phase 2 (CONTEXT.md line 105): `continue-on-error: true` on that job; upload `samples` JSON as artifact.

---

### `.github/workflows/install-matrix.yml` (optional split)

**Analog:** `.github/workflows/engine-floor.yml` — same shape (separate workflow, separate concurrency group, `permissions: contents: read`, pin-by-SHA). Use this style if keeping install-matrix in `ci.yml` makes the file unwieldy. Plan 02-03 chooses.

---

### `tests/install-matrix/_shared/tiny-ast.ts`

**No analog.** A `const tinyAst: DocumentAST = { ... }` literal that exercises the absolute minimum: one page, one paragraph block, one TextRun. Import `DocumentAST` type from `"pdf-to-docx"` (the installed tarball) inside each `smoke.{cjs,mjs,ts}` script — **not** from a relative `../../../../src/` path, since the install-matrix's whole point is to consume the package as a stranger.

The shared `tiny-ast.ts` itself can use the installed package's types via tsconfig `paths` mapping, **or** be duplicated into each fixture (preferred — eliminates path coupling). Plan 02-03 decides.

---

### `tests/install-matrix/cjs/smoke.cjs`

**No analog.** Shape:
```javascript
const { generateDocx } = require("pdf-to-docx");
const fs = require("node:fs");

(async () => {
  const ast = require("./tiny-ast.cjs"); // duplicated, plain CJS module
  const buffer = await generateDocx(ast);
  fs.writeFileSync("out.docx", buffer);
  console.log("CJS smoke ok:", buffer.length);
})().catch((e) => { console.error(e); process.exit(1); });
```

Asserts the `require()` import condition + CJS types resolve.

---

### `tests/install-matrix/esm/smoke.mjs`

**No analog.** Mirror of CJS but with `import { generateDocx, openPdf } from "pdf-to-docx"` and top-level `await`. Asserts the `import` condition.

---

### `tests/install-matrix/nextjs/{...}`

**No analog.** RESEARCH.md §"Install-Matrix Fixture Design" (lines 874-905). `next.config.mjs` must include:
```javascript
export default {
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
};
```
to prevent Next from trying to bundle native canvas binaries into a serverless function. `smoke.sh` runs `npx next build` only — server is not started.

---

### `tests/fixtures/pdf/MANIFEST.md`

**No analog.** Required per-file fields (CONTEXT.md line 82):
- Filename
- Origin URL
- License (e.g., "US Government public domain", "CC-BY-4.0 arXiv 2401.xxxxx", "CC0 Project Gutenberg", "synthetic")
- What it tests (which requirement ID — `EXT-01`, `EXT-07`, etc.)
- One-line provenance

Format: a markdown table.

---

### `tests/fixtures/pdf/*.pdf` (vendored binaries)

**No analog.** Binary fixtures. Two committed in Phase 2:
- `clean-single-column.pdf` — license-clean real PDF (CDC / NIST / GAO; one short document)
- `encrypted-known-password.pdf` — synthetic, generated by `make-encrypted.ts`

Additional license-clean fixtures may be added during Wave 0 of plan 02-01 as the corpus grows; each entry must appear in MANIFEST.md.

---

### `tests/fixtures/pdf-scripts/make-200-page.ts`

**No analog.** RESEARCH.md §"Memory Stress Methodology" lines 947-975 is the literal template. Use `pdf-lib` (devDep only). Output to `tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf` (gitignored).

---

### `tests/fixtures/pdf-scripts/make-encrypted.ts`

**No analog.** RESEARCH.md notes (lines 977-985) that `pdf-lib@1.17` may lack encryption — Plan 02-01 must verify and either (a) use `pdf-lib`, or (b) shell out to `qpdf`. Output is small enough to commit (CONTEXT.md decision).

---

### `tests/fixtures/ast/golden-*.ts`

**Analog (role):** `src/ast/types.test.ts` lines 1-2 — same import style for AST types from the public AST module.

**Excerpt to mimic** (`src/ast/types.test.ts` lines 1-2):
```typescript
import { describe, expect, it } from "vitest";
import { assertNever, type Block } from "./index.js";
```

For a fixture file, drop the `describe/it` part and just export a typed const:
```typescript
import type { DocumentAST } from "../../../src/ast/index.js";

export const goldenHeading: DocumentAST = {
  pages: [{
    pageNumber: 1,
    blocks: [{ type: "heading", level: 1, runs: [{ text: "Title" }] }],
    source: "deterministic",
    confidence: 1.0,
  }],
  metadata: { title: "Heading Test" },
};
```

Five canonical fixtures (per RESEARCH.md Wave 0 list, line 994): `golden-heading.ts`, `golden-lists.ts` (all five styles, ≥3 ordered lists for GEN-04), `golden-table-spans.ts`, `golden-image.ts`, `golden-full.ts`.

**Image fixture** loads bytes via `readFileSync` at module load (CONTEXT.md line 88).

---

### `tests/fixtures/img/tiny.png`

**No analog.** Tiny PNG (~100 bytes). Generate once, commit, never regenerate. Used by `golden-image.ts` and `golden-full.ts`.

---

### `tests/helpers/docx-inspect.ts`

**No analog.** RESEARCH.md §"Minimal OOXML XPath/Structural Assertion Set" lines 829-849 is the literal template:
```typescript
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";

export async function inspectDocx(buffer: Buffer) { /* ... */ }
```

Plus assertion helpers per row of the XPath table (lines 851-864) — `assertHeading`, `assertNumPr`, `assertHyperlinkResolves`, etc. Each helper takes the parsed JS object and a small descriptor; throws on mismatch with a useful message.

---

### `tests/mem/stress.test.ts`

**No analog.** RESEARCH.md §"Memory Stress Methodology" lines 909-945 is the literal template. Filename ends `.test.ts` but is **not** picked up by the default vitest run (`vitest.config.ts` includes only `src/**/*.test.ts`); invocation is via `pnpm test:mem` (a `node --expose-gc --import tsx tests/mem/stress.test.ts` script).

Phase 2 logs + writes artifact; **does not** throw on threshold violation (CONTEXT.md line 105).

---

### `.gitignore` (modified)

Add:
```
tests/fixtures/pdf-scripts/.cache/
*.tgz
```
Existing `.gitignore` already excludes `node_modules` and `dist`.

---

## No Analog Found — explicit list

The following files have **no in-codebase predecessor**; the planner should reference RESEARCH.md sections directly rather than chase a non-existent analog.

| File | Reason | Reference |
|------|--------|-----------|
| `src/extract/pdfjs-loader.ts` | First pdfjs consumer in codebase | RESEARCH.md §"Pattern 1" |
| `src/extract/pdf-handle.ts` | First resource-handle class | RESEARCH.md §"Pitfall 3" |
| `src/extract/raw-page.ts` | First pdfjs page-data transform | RESEARCH.md §"Pattern 3" |
| `src/extract/rasterize.ts` | First canvas consumer | RESEARCH.md §"Pattern 2 OPTION A" |
| `src/extract/canvas-factory.ts` (optional) | Custom factory only if needed | RESEARCH.md §"Pattern 2 OPTION B" |
| `src/extract/errors.ts` | Typed-error pattern declared in CONTEXT.md but no instance yet | CONTEXT.md lines 63-72 |
| `src/generate/docx-builder.ts` | First docx library consumer | RESEARCH.md §"Pattern 4" + GEN-10 |
| `src/generate/numbering-bank.ts` | THE Phase 2 discipline; novel | RESEARCH.md §"Pattern 4" lines 498-557 |
| `src/generate/render-runs.ts` | First TextRun mapper | RESEARCH.md GEN-08, GEN-09 |
| `src/generate/render-table.ts` | First table mapper | RESEARCH.md §"Pattern 5" |
| `src/generate/render-image.ts` | First image mapper | RESEARCH.md §"Pattern 8" |
| All `tests/install-matrix/**` | First install-matrix in repo | RESEARCH.md §"Install-Matrix Fixture Design" |
| All `tests/fixtures/pdf/**` | First binary fixtures | CONTEXT.md §"Test fixtures (PDFs)" |
| All `tests/fixtures/pdf-scripts/*` | First dev scripts | RESEARCH.md §"Memory Stress Methodology" |
| `tests/fixtures/img/tiny.png` | First binary fixture | n/a |
| `tests/helpers/docx-inspect.ts` | First OOXML inspector | RESEARCH.md §"Minimal OOXML XPath…" |
| `tests/mem/stress.test.ts` | First memory-stress harness | RESEARCH.md §"Memory Stress Methodology" |

For each, the **stylistic** anchors remain: barrel re-export style (S1), strict TS (S2), Biome lint (S3), vitest layout (S4), typed-error class style (S6), CI matrix style (S7), CLAUDE.md dependency boundary (S8).

---

## Cross-Plan Dependency Notes (for the planner)

- Plans **02-01** and **02-02** must not edit the same file. Shared touch-point is `src/index.ts` (modified by 02-03 after both finish).
- Plan **02-03**'s install-matrix consumes the *published-shape* of both `openPdf` and `generateDocx`. Sequencing: 02-01 + 02-02 in parallel → 02-03 after.
- `tests/fixtures/ast/golden-*.ts` is owned by 02-02 (the generator tests need them). 02-01's tests need only PDF fixtures, not AST fixtures.
- `tests/helpers/docx-inspect.ts` is owned by 02-02; 02-01 has no DOCX touch.
- `pnpm test:mem` script and its 200-page generator are owned by 02-01 (extract is the subject under test).
- `package.json` adds: 02-01 brings `pdfjs-dist` + `@napi-rs/canvas`; 02-02 brings `docx` + `fast-xml-parser` + `jszip` + `pdf-lib` (dev); 02-03 brings the install-matrix scripts. Coordinate via a single PR or careful merge ordering.

---

## Metadata

**Analog search scope:** entire `src/`, `tests/`, `.github/workflows/`, root config files.
**Files scanned (read in full):** `src/index.ts`, `src/ast/index.ts`, `src/ast/schema.ts`, `src/ast/types.ts`, `src/ast/schema.test.ts`, `src/ast/types.test.ts`, `src/smoke.test.ts`, `package.json`, `tsconfig.json`, `tsconfig.test.json`, `tsdown.config.ts`, `vitest.config.ts`, `biome.json`, `.github/workflows/ci.yml`, `.github/workflows/engine-floor.yml`, `.planning/phases/02-extract-generate-parallel/02-CONTEXT.md`, `.planning/phases/02-extract-generate-parallel/02-RESEARCH.md` (targeted ranges).
**Pattern extraction date:** 2026-05-12.
