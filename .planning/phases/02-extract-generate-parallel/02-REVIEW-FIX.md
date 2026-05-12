---
phase: 02-extract-generate-parallel
fixed_at: 2026-05-12T00:00:00Z
review_path: .planning/phases/02-extract-generate-parallel/02-REVIEW.md
iteration: 1
findings_in_scope: 9
fixed: 9
skipped: 0
status: all_fixed
---

# Phase 02: Code Review Fix Report

**Fixed at:** 2026-05-12
**Source review:** `.planning/phases/02-extract-generate-parallel/02-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 9 (2 Blocker + 7 Warning; Info skipped per scope)
- Fixed: 9
- Skipped: 0
- Verification per fix: `pnpm typecheck` + `pnpm test` (41 tests, all passing) after each change. `pnpm lint` (biome) run at the end — clean.

## Fixed Issues

### BL-01: SVG fallback contains raw SVG bytes, not a PNG

**Files modified:** `src/generate/render-image.ts`
**Commit:** `39fffde`
**Applied fix:** Replaced the broken `fallback: { type: "png", data: Buffer.from(block.data) }` (which fed SVG bytes as PNG) with a descriptive `throw new Error(...)` at the SVG branch. v1 will refuse `image/svg+xml` loudly rather than silently emit a DOCX with a corrupt fallback rId. Note left in the source explaining the path forward (add `ImageBlock.fallback` PNG, or pre-rasterize upstream). No existing fixture/test exercises SVG.

### BL-02: `renderRun` writes `opts.underline = undefined` when `run.underline === false`

**Files modified:** `src/generate/render-runs.ts`
**Commit:** `1128234`
**Applied fix:** Changed `if (run.underline !== undefined) opts.underline = run.underline ? {} : undefined;` to `if (run.underline === true) opts.underline = {};`. The key is now never installed for `false`/`undefined`, restoring the file's stated `exactOptionalPropertyTypes` invariant and protecting GEN-11 byte-equality from a det-vs-llm `underline: undefined` vs `underline: false` divergence.

### WR-01: JSZip output not pinned to a fixed compression level

**Files modified:** `src/generate/docx-builder.ts`
**Commit:** `0dcc3cf`
**Applied fix:** Added `compressionOptions: { level: 6 }` to the `outZip.generateAsync(...)` call so DEFLATE output is reproducible across JSZip / pako minor versions.

**Note on WR-02:** This commit also includes the WR-02 fix (clarifying the header comment in `docx-builder.ts` to match the actual array-adjacent page-break behavior). Both edits landed in the same file and were committed together under the WR-01 message. The header comment now correctly documents that the implementation inserts one break per array-adjacent page pair regardless of `pageNumber` gap, and flags pageNumber-gap-aware breaks as a future change. No behavior change.

### WR-02: Multi-page break logic ignores `pageNumber` gaps; comment misdescribes behavior

**Files modified:** `src/generate/docx-builder.ts`
**Commit:** `0dcc3cf` (bundled with WR-01 — same file, atomic file-level commit)
**Applied fix:** Rewrote the header comment in `docx-builder.ts` to match the actual implementation: "An explicit PageBreak is inserted between every pair of array-adjacent pages unless the prior page already ended with a `{ type: 'pageBreak' }` block." Kept the v1 behavior (array-adjacent, not gap-aware) to avoid disturbing GEN-11 byte equality and existing snapshot/structural tests; pageNumber-gap-aware breaks left as a documented Phase 3 follow-up.

### WR-03: `pdfjs-loader.toUint8Array` aliases the caller's Buffer

**Files modified:** `src/extract/pdfjs-loader.ts`
**Commit:** `ae2162c`
**Applied fix:** Changed both the `Buffer` and `Uint8Array` branches of `toUint8Array` to `return new Uint8Array(input)` (which copies), eliminating the aliased-view footgun where pdfjs's internal buffer mutation could corrupt a consumer-owned Buffer/Uint8Array.

### WR-04: `DrawingOp.kind` declares `"line"` but `extractRawPage` never emits one

**Files modified:** `src/extract/raw-page.ts`
**Commit:** `0bb7452`
**Applied fix:** Narrowed `DrawingOp.kind` from `"rect" | "line"` to `"rect"` only, and updated the file-header comment to acknowledge line detection as a Phase 3 follow-up. No emitter code touched (it already only emits `"rect"`). The union will be widened in Phase 3 when `OPS.moveTo`/`OPS.lineTo` pairs are tracked. Verified no other call site branches on `kind === "line"`.

### WR-05: `make-encrypted.ts` fixture cryptography — no negative-case assertion in test

**Files modified:** `src/extract/extract.test.ts`
**Commit:** `de3e556`
**Applied fix:** Extended the "openPdf on the encrypted fixture rejects" test to also assert `caught.cause.name === "PasswordException"`. This catches the dual-failure mode where a future loader-path change or malformed fixture could downgrade the rejection from a real password challenge to a generic parse error while still passing the outer `PdfEncryptedError` check. Per fix guidance, the cause is captured in `pdfjs-loader.ts` (line 78: `throw new PdfEncryptedError(..., { cause: err })`).

### WR-06: `extract.test.ts` close-idempotency depends on pdfjs internals

**Files modified:** `src/extract/pdf-handle.ts`
**Commit:** `a6bf07e`
**Applied fix:** Added a `#closed = false` private field to `PdfHandle` and gated `close()` so a second call short-circuits without calling `pdfDocument.destroy()` again. Updated the inline comment to explain why the guard is now defensive rather than necessary today. The existing idempotency test in `extract.test.ts` continues to pass.

### WR-07: Install-matrix smoke fixtures write `out.docx` into CWD

**Files modified:** `tests/install-matrix/cjs/smoke.cjs`, `tests/install-matrix/esm/smoke.mjs`, `.gitignore`
**Commit:** `117c7f7`
**Applied fix:** Anchored `out.docx` to the script directory: `path.join(__dirname, "out.docx")` for the CJS smoke, `path.join(import.meta.dirname, "out.docx")` for the ESM smoke. Added `/out.docx` to `.gitignore` as a belt-and-suspenders for any future relative-write regression. Lint clean, types clean, all tests pass.

## Skipped Issues

None.

---

_Fixed: 2026-05-12_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
