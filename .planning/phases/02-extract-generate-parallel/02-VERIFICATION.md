---
phase: 02-extract-generate-parallel
verified: 2026-05-12T19:05:00Z
status: human_needed
score: 27/27 must-haves verified
overrides_applied: 0
human_verification:
  - test: "Open generated DOCX from goldenFull fixture in Microsoft Word desktop"
    expected: "Headings, paragraphs, three+ ordered lists with distinct restart-at-1 numbering, tables with col/row span, image, hyperlinks, page breaks, equation in Consolas, and document metadata all render correctly"
    why_human: "ROADMAP.md SC#3 explicitly requires verification in Microsoft Word desktop AND Word Online; OOXML structural assertions confirm the bytes are right, but visual rendering across Word implementations cannot be programmatically verified"
  - test: "Open generated DOCX from goldenFull fixture in Microsoft Word Online"
    expected: "Same rendering parity as desktop — especially the shared-numbering-bank discipline (no Word 'renumber everything' footgun) and table spans"
    why_human: "Word Online has historically diverged from desktop on numbering/table rendering; SC#3 requires both. Cannot be verified via jszip/XML inspection alone."
---

# Phase 2: Extract + Generate (parallel) — Verification Report

**Phase Goal:** Given a real PDF in, structured per-page layout comes out; given an AST in, a valid DOCX file comes out — both verified independently against fixtures.

**Verified:** 2026-05-12T19:05:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (merged from ROADMAP SC + plan must_haves)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | `openPdf(path)` yields per-page `RawPage` with text items, drawing ops, hasImages, plus 200 DPI PNG rasterization via pdfjs-dist v5 legacy + @napi-rs/canvas CanvasFactory | VERIFIED | `src/extract/pdf-handle.ts` exposes full surface; `pdfjs-loader.ts` imports from `pdfjs-dist/legacy/build/pdf.mjs`; `rasterize.ts` uses `pdfDocument.canvasFactory`; extract.test.ts asserts PNG magic `89504e470d0a1a0a` and 41/41 tests pass |
| 2 | Encrypted PDFs surface typed error (no silent zero pages) | VERIFIED | `errors.ts` defines `PdfEncryptedError` with `readonly code = "pdf_encrypted"`; test asserts `.rejects.toMatchObject({ name, code })` on encrypted fixture |
| 3 | 5-iteration RSS stress harness asserts spreadPct ≤ 20 | VERIFIED | `tests/mem/stress.test.ts` contains `assert.ok(spreadPct <= 20, ...)` (binding local assertion); CI wraps with `continue-on-error: true` in mem-stress.yml |
| 4 | `generateDocx(ast)` produces DOCX with headings, lists (3+ ordered), tables (span), images, hyperlinks, page breaks, equation, metadata | VERIFIED | 11 describe blocks in `src/generate/generate.test.ts`, golden-lists.ts has 3 `ordered: true` blocks; OOXML structural assertions via jszip+fast-xml-parser; all tests pass |
| 5 | Generator is source-blind — flipping `PageContent.source` produces byte-identical output | VERIFIED | `generate.test.ts` uses `Buffer.compare` byte-equality check; no `.source` access in `src/generate/**` |
| 6 | Dual ESM+CJS publish works in CJS / ESM / Next.js consumer projects | VERIFIED | `tests/install-matrix/{cjs,esm,nextjs}/` fixtures + `scripts/install-matrix.sh`; ran successfully end-to-end during phase execution; CI workflow `install-matrix.yml` with matrix `[cjs, esm, nextjs]` |
| 7 | `close()` is idempotent | VERIFIED | `pdf-handle.ts` uses `#closed` guard; spike result recorded as comment above `close()`; unconditional test in extract.test.ts |
| 8 | `src/index.ts` re-exports extract + generate barrels | VERIFIED | `src/index.ts` contains exactly 3 `export * from` lines: ast, extract, generate |
| 9 | publint and attw remain green | VERIFIED | `pnpm publint` → "All good!"; `pnpm attw --pack` → 🟢 node10, node16 (CJS/ESM), bundler |

**Score:** 9/9 truths verified (covers all 5 ROADMAP SC + merged plan must_haves)

### Required Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `src/extract/pdfjs-loader.ts` | VERIFIED | 88 lines; imports `pdfjs-dist/legacy/build/pdf.mjs`; single pdfjs import site (grep confirms 0 violations elsewhere in src/) |
| `src/extract/pdf-handle.ts` | VERIFIED | 104 lines; PdfHandle class with all 6 methods (numPages, getRawPage, renderPage, getRawText, extractDocumentMetadata, close); #closed guard present |
| `src/extract/raw-page.ts` | VERIFIED | 137 lines; exports RawTextItem/DrawingOp/RawPage; uses OPS from pdfjs-loader |
| `src/extract/rasterize.ts` | VERIFIED | 56 lines; uses `pdfDocument.canvasFactory.create` + `toBuffer("image/png")` |
| `src/extract/errors.ts` | VERIFIED | Both error classes with `readonly code` literals and `this.name` set |
| `src/extract/index.ts` | VERIFIED | Barrel exports openPdf, PdfHandle, errors, RawPage types |
| `src/extract/extract.test.ts` | VERIFIED | 7 describe blocks; PNG magic literal; unconditional close idempotency test |
| `src/generate/numbering-bank.ts` | VERIFIED | 5 references defined (bullet, decimal, lowerAlpha, lowerRoman, upperRoman); NumberingInstanceAllocator class; not instantiated at module scope |
| `src/generate/docx-builder.ts` | VERIFIED | 118 lines; `new NumberingInstanceAllocator()` instantiated inside buildDocument; no `.source` access |
| `src/generate/render-block.ts` | VERIFIED | 110 lines; calls `assertNever(block)` in default branch |
| `src/generate/render-runs.ts` | VERIFIED | 47 lines |
| `src/generate/render-table.ts` | VERIFIED | 30 lines |
| `src/generate/render-image.ts` | VERIFIED | 55 lines |
| `src/generate/generate.test.ts` | VERIFIED | 11 describe blocks (one per GEN-01..11) |
| `src/generate/index.ts` | VERIFIED | Exports generateDocx |
| `tests/fixtures/pdf/MANIFEST.md` | VERIFIED | Both PDFs listed |
| `tests/fixtures/pdf/clean-single-column.pdf` | VERIFIED | Committed |
| `tests/fixtures/pdf/encrypted-known-password.pdf` | VERIFIED | Committed |
| `tests/fixtures/ast/golden-*.ts` | VERIFIED | All 5 fixtures present (heading, lists, table-spans, image, full) |
| `tests/fixtures/img/tiny.png` | VERIFIED | Committed |
| `tests/helpers/docx-inspect.ts` | VERIFIED | jszip + XMLParser harness |
| `tests/mem/stress.test.ts` | VERIFIED | Binding `assert.ok(spreadPct <= 20, ...)`; NOT in vitest default include |
| `tests/install-matrix/{cjs,esm,nextjs}/` | VERIFIED | All fixtures with package.json + smoke scripts + ESM tsconfig.json + index.ts for tsc --noEmit |
| `scripts/install-matrix.sh` | VERIFIED | Executable; contains `tsc --noEmit` in esm case |
| `.github/workflows/install-matrix.yml` | VERIFIED | Matrix `fixture: [cjs, esm, nextjs]`; `needs: build-tarball`; `tsc --noEmit`; all third-party uses pinned by 40-char SHA (grep confirms 0 unpinned) |
| `.github/workflows/mem-stress.yml` | VERIFIED | `continue-on-error: true` wrapping `pnpm test:mem` |
| `package.json` deps | VERIFIED | runtime: pdfjs-dist@^5.7, @napi-rs/canvas@^1.0, docx@^9.6; dev: pdf-lib@^1.17, jszip@^3.10, fast-xml-parser@^5.8; scripts test:mem + test:install-matrix |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `src/index.ts` | `extract/index.js`, `generate/index.js` | `export * from "./..."` | WIRED | Both lines present in single-writer rewrite |
| `src/extract/index.ts` | `pdf-handle.js` | `export { openPdf, PdfHandle }` | WIRED | |
| `src/extract/pdfjs-loader.ts` | `pdfjs-dist/legacy/build/pdf.mjs` | `import { getDocument }` | WIRED | Single import site enforced (0 violations) |
| `src/extract/rasterize.ts` | `pdf-handle.ts` | `pdfDocument.canvasFactory` | WIRED | |
| `src/extract/pdf-handle.ts` | `errors.ts` | throws PdfEncryptedError/PdfOpenError | WIRED | Via pdfjs-loader rejection mapping |
| `src/generate/index.ts` | `docx-builder.js` | `export { generateDocx }` | WIRED | |
| `src/generate/docx-builder.ts` | `numbering-bank.ts` | `NUMBERING_BANK_CONFIG`, `new NumberingInstanceAllocator()` | WIRED | |
| `src/generate/render-block.ts` | `ast/index.js` | `import { assertNever }` | WIRED | |
| `src/generate/generate.test.ts` | `docx-inspect.ts` | `import { inspectDocx }` | WIRED | |
| `install-matrix.yml` | fixtures | matrix strategy | WIRED | All three fixtures matrixed |
| `install-matrix/cjs/smoke.cjs` | tarball | `require("pdf-to-docx")` | WIRED | Smoke executed locally during phase execution |
| `install-matrix/esm/index.ts` | dist/index.d.ts | typed `import { generateDocx, openPdf }` | WIRED | `tsc --noEmit` in orchestration |

### Data-Flow Trace (Level 4)

Generate side (AST → DOCX bytes): traced. `generateDocx(ast)` walks pages → renderBlock → docx primitives → Packer.toBuffer → Buffer. Buffer.compare byte-equality test confirms data flows source-blindly. Tests assert non-empty output starting with ZIP magic.

Extract side (PDF bytes → RawPage): traced. `openPdf` → `loadPdfDocument` (Uint8Array normalization) → pdfjs `getDocument` → PDFDocumentProxy → `extractRawPage` produces real text items from `getTextContent` + drawing ops from `getOperatorList`. Tests assert `items.length > 0` and non-empty `getRawText`.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Typecheck | `pnpm typecheck` | exit 0 | PASS |
| Lint | `pnpm lint` | exit 0, 54 files checked, 0 fixes | PASS |
| Unit tests | `pnpm test` | 5 files / 41/41 tests passing | PASS |
| Build | `pnpm build` | dist/index.{js,cjs,d.ts,d.cts} emitted | PASS |
| publint | `pnpm publint` | "All good!" | PASS |
| attw | `pnpm attw --pack` | 🟢 node10, node16 CJS, node16 ESM, bundler | PASS |
| Exposed public surface | `grep -cE "(generateDocx\|openPdf\|PdfEncryptedError\|PdfOpenError\|DocumentAST)" dist/index.d.ts` | 7 (≥5 required) | PASS |
| Install-matrix (per context) | `pnpm test:install-matrix` | Reported green during phase execution (CJS smoke + ESM tsc --noEmit + smoke + Next.js build) | PASS (per phase context — local env requires npm_config_cache override; CI is canonical) |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| EXT-01 | 02-01 | openPdf via pdfjs v5 legacy + CanvasFactory | SATISFIED | pdfjs-loader.ts + pdf-handle.ts; tests pass |
| EXT-02 | 02-01 | getRawPage with text items + drawing ops + hasImages | SATISFIED | raw-page.ts contains "hasImages"; tests assert items[].text |
| EXT-03 | 02-01 | renderPage to PNG Buffer @ DPI | SATISFIED | rasterize.ts; PNG-magic test |
| EXT-04 | 02-01 | getRawText returns concatenated text | SATISFIED | pdf-handle.ts; non-empty assertion test |
| EXT-05 | 02-01 | extractDocumentMetadata reads PDF info | SATISFIED | pdf-handle.ts maps Title/Author/Subject/Creator/Keywords |
| EXT-06 | 02-01 | Resource lifecycle + 5-iter RSS stress | SATISFIED | page.cleanup() in finally; stress harness with spreadPct ≤ 20 assertion |
| EXT-07 | 02-01 | Encrypted = typed error | SATISFIED | PdfEncryptedError; test asserts on encrypted fixture |
| GEN-01 | 02-02 | generateDocx walks DocumentAST | SATISFIED | docx-builder.ts |
| GEN-02 | 02-02 | Heading → HeadingLevel.HEADING_N | SATISFIED | render-block.ts + golden-heading test |
| GEN-03 | 02-02 | Paragraph with alignment | SATISFIED | render-block.ts |
| GEN-04 | 02-02 | Shared abstract numbering bank, distinct instances | SATISFIED | numbering-bank.ts (5 styles) + 3 ordered list test |
| GEN-05 | 02-02 | Table with col/row span | SATISFIED | render-table.ts; gridSpan/vMerge test |
| GEN-06 | 02-02 | Image → ImageRun | SATISFIED | render-image.ts; w:drawing test |
| GEN-07 | 02-02 | PageBreak + HR | SATISFIED | render-block.ts |
| GEN-08 | 02-02 | Hyperlinks via ExternalHyperlink | SATISFIED | render-runs.ts; w:hyperlink test |
| GEN-09 | 02-02 | Equations as monospace LaTeX | SATISFIED | render-runs.ts (Consolas); rFonts test |
| GEN-10 | 02-02 | DocumentMetadata to docProps/core.xml | SATISFIED | docx-builder.ts metadata wiring; core.xml test |
| GEN-11 | 02-02 | Source-blind generator | SATISFIED | Buffer.compare byte-equality test; no `.source` access in src/generate |
| API-06 | 02-01, 02-02, 02-03 | Dual ESM+CJS publish; attw + publint green | SATISFIED | attw 🟢 all targets; publint "All good!" |
| DIST-04 | 02-03 | Install-matrix CJS/ESM/Next.js | SATISFIED | Three fixtures + workflow; smoke green |

All 20 declared requirement IDs SATISFIED. No orphaned requirements (REQUIREMENTS.md Phase 2 mapping matches the declared set exactly).

### Anti-Patterns Found

None blocking. Source files are substantive (extract: 545 lines incl. tests; generate: 634 lines incl. tests). No TODO/FIXME/placeholder strings detected in scanned src/extract/ or src/generate/ files. The review-fix commits (39fffde..117c7f7) addressed 2 Blockers + 7 Warnings prior to this verification.

### Human Verification Required

See frontmatter `human_verification`. The two items are inherently human-only:

1. **Microsoft Word desktop rendering of goldenFull DOCX** — ROADMAP SC#3 explicit requirement. OOXML structural correctness is verified programmatically, but visual rendering parity (especially for shared numbering bank, table spans, hyperlinks, and image positioning) needs human eyes in real Word.
2. **Microsoft Word Online rendering of goldenFull DOCX** — ROADMAP SC#3 also requires Word Online. Historically diverges from desktop on numbering reset behavior — the very thing the shared-bank discipline is designed to fix. Must be visually confirmed.

### Gaps Summary

No programmatically detectable gaps. All ROADMAP SC, plan must_haves, key links, requirement IDs, and quality gates (typecheck/lint/test/build/publint/attw) are green. Phase-execution context documents the install-matrix gauntlet (CJS smoke / ESM tsc --noEmit + smoke / Next.js next build) ran end-to-end successfully, and the in-tree CI workflows are SHA-pinned and matrix-configured to run on every PR going forward.

The only remaining verification is the two human-eye DOCX-rendering checks against Microsoft Word desktop and Word Online (SC#3), which cannot be automated.

---

_Verified: 2026-05-12T19:05:00Z_
_Verifier: Claude (gsd-verifier)_
