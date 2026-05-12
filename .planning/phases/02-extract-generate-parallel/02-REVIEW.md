---
phase: 02-extract-generate-parallel
reviewed: 2026-05-12T00:00:00Z
depth: standard
files_reviewed: 41
files_reviewed_list:
  - src/extract/errors.ts
  - src/extract/extract.test.ts
  - src/extract/index.ts
  - src/extract/pdf-handle.ts
  - src/extract/pdfjs-loader.ts
  - src/extract/rasterize.ts
  - src/extract/raw-page.ts
  - src/generate/docx-builder.ts
  - src/generate/generate.test.ts
  - src/generate/index.ts
  - src/generate/numbering-bank.ts
  - src/generate/render-block.ts
  - src/generate/render-image.ts
  - src/generate/render-runs.ts
  - src/generate/render-table.ts
  - src/index.ts
  - tests/fixtures/ast/golden-full.ts
  - tests/fixtures/ast/golden-heading.ts
  - tests/fixtures/ast/golden-image.ts
  - tests/fixtures/ast/golden-lists.ts
  - tests/fixtures/ast/golden-table-spans.ts
  - tests/fixtures/pdf-scripts/make-200-page.ts
  - tests/fixtures/pdf-scripts/make-clean-single-column.ts
  - tests/fixtures/pdf-scripts/make-encrypted.ts
  - tests/helpers/_numbering-spike.ts
  - tests/helpers/docx-inspect.ts
  - tests/install-matrix/cjs/smoke.cjs
  - tests/install-matrix/cjs/tiny-ast.cjs
  - tests/install-matrix/esm/index.ts
  - tests/install-matrix/esm/smoke.mjs
  - tests/install-matrix/esm/tiny-ast.mjs
  - tests/install-matrix/nextjs/app/api/convert/route.ts
  - tests/install-matrix/nextjs/next.config.mjs
  - tests/install-matrix/nextjs/smoke.sh
  - tests/mem/stress.test.ts
  - scripts/install-matrix.sh
  - .github/workflows/install-matrix.yml
  - .github/workflows/mem-stress.yml
  - package.json
  - tsconfig.test.json
  - tests/install-matrix/esm/tsconfig.json
  - tests/install-matrix/nextjs/tsconfig.json
findings:
  blocker: 2
  warning: 7
  info: 5
  total: 14
status: issues_found
---

# Phase 02: Code Review Report

**Reviewed:** 2026-05-12
**Depth:** standard
**Files Reviewed:** 41
**Status:** issues_found

## Summary

Phase 02 ships `src/extract/` (sole `pdfjs-dist` consumer, encrypted-PDF detection, per-page resource discipline), `src/generate/` (source-blind AST → DOCX walker with shared numbering bank and deterministic ZIP normalization), the public `src/index.ts` barrel, and an install-matrix proof-of-life across CJS / ESM / Next.js consumers plus two GitHub Actions workflows.

Code is generally careful (good lifecycle discipline in `PdfHandle`, exhaustive `assertNever` in `renderBlock`, source-blindness invariant tested by GEN-11). However, two correctness bugs land in `render-image.ts` and `render-runs.ts`, the SVG fallback uses raw SVG bytes as PNG (broken fallback), and `docx-builder.ts` has a determinism risk (no fixed JSZip compression level) plus a documented-vs-actual page-break behavior mismatch. The encrypted-PDF fixture cryptography is bespoke; bug surface is moderate but contained to fixture generation. Several minor `instanceof`/buffer-sharing issues and partially-implemented type unions are also called out.

## Blocker Issues

### BL-01: SVG fallback contains raw SVG bytes, not a PNG

**File:** `src/generate/render-image.ts:36-46`
**Issue:** When `block.mimeType === "image/svg+xml"`, the code emits an `ImageRun` with `type: "svg"` and a fallback of `{ type: "png", data: Buffer.from(block.data) }`. `block.data` here is the SVG XML bytes — not PNG bytes. The fallback is declared as `type: "png"` so any consumer (older Word, image extractor, validator that opens the fallback rId) will either fail to decode or produce a broken image. The inline comment even acknowledges this is "the svg payload" reused, but the typed contract said PNG. A renderer that selects the fallback (e.g. Word ≤ 2016, libreoffice's compatibility path) will read what it thinks is a PNG and crash or render nothing.
**Fix:** Either require the AST to carry a separate `block.fallback` (PNG buffer) and pass it through, or pre-rasterize the SVG to PNG before construction. As a minimum stopgap, refuse SVG in v1 (throw a descriptive error) since there is no faithful PNG to fall back to. Recommended:

```ts
if (type === "svg") {
  throw new Error(
    "image/svg+xml is not supported in v1: dolanmiu/docx requires a real PNG fallback, " +
      "which the AST does not currently carry. Rasterize SVG to PNG upstream.",
  );
}
```

### BL-02: `renderRun` writes `opts.underline = undefined` when `run.underline === false`

**File:** `src/generate/render-runs.ts:20`
**Issue:** The file's stated invariant (header comment, lines 3-5) is: "keys are only added to the docx options object when the corresponding AST field is defined." Line 20 violates it:

```ts
if (run.underline !== undefined) opts.underline = run.underline ? {} : undefined;
```

When the AST sets `underline: false`, this sets `opts.underline = undefined`, which (a) still installs the property key on the options object (`'underline' in opts === true`), and (b) under `exactOptionalPropertyTypes: true`, assigning literal `undefined` is itself a type violation for properties that are not declared with `?: T | undefined`. More importantly it is *behaviorally wrong*: `docx`'s `IRunOptions.underline` accepts a config object; passing `undefined` may produce a different XML output than omitting the key (depending on `docx`'s defensive handling). This also undermines GEN-11 byte-equality: a det page with `underline: undefined` vs an llm page with `underline: false` would diverge.

**Fix:**

```ts
if (run.underline === true) opts.underline = {};
// (false / undefined: do not set the key at all)
```

If you ever need explicit "underline off", model it with a discriminated config object (`{ type: "none" }`) rather than an absent-key sentinel.

## Warnings

### WR-01: JSZip output not pinned to a fixed compression level — GEN-11 byte-equality is fragile

**File:** `src/generate/docx-builder.ts:99`
**Issue:** `outZip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" })` does not pin `compressionOptions.level`. JSZip's default level can vary across minor versions, and the DEFLATE byte stream is level-sensitive. If JSZip ever changes its default (or if it differs across `pako` versions in the dep tree), GEN-11 ("byte-equal output across runs / source flips") will silently start failing. The test currently passes because both buffers are produced by the same process, but cross-version determinism is not actually guaranteed.
**Fix:**

```ts
return outZip.generateAsync({
  type: "nodebuffer",
  compression: "DEFLATE",
  compressionOptions: { level: 6 },
});
```

Add a CI check that asserts byte-equality against a committed reference DOCX to detect future drift.

### WR-02: Multi-page break logic ignores `pageNumber` gaps; comment misdescribes behavior

**File:** `src/generate/docx-builder.ts:8-9, 28-40`
**Issue:** Header comment says "Between consecutive pages whose pageNumber differs, an explicit PageBreak is inserted IFF the previous page did not already end with an explicit pageBreak." The actual implementation inserts a break between every pair of *array-adjacent* pages, regardless of whether the gap is 1 or 7 in `pageNumber`. An AST with `pages[0].pageNumber = 1`, `pages[1].pageNumber = 5` (e.g. after a page-routing skip) gets one break instead of four. Either the comment is misleading, or the code is wrong. Pick one and align.
**Fix:** If the comment is the spec, replace the `hasNextPage` guard with `page.pageNumber !== nextPage.pageNumber - 1`-aware logic, inserting `nextPage.pageNumber - page.pageNumber` breaks. If the code is the spec, rewrite the comment to: "An explicit PageBreak is inserted between every pair of array-adjacent pages unless the prior page already ended with `{ type: 'pageBreak' }`."

### WR-03: `pdfjs-loader.toUint8Array` aliases the caller's Buffer

**File:** `src/extract/pdfjs-loader.ts:30-33`
**Issue:** For `Buffer` and `Uint8Array` inputs, the function returns a view over the caller's backing `ArrayBuffer`. pdfjs's documented contract (and v5 implementation in `display/api.js`) is that the data buffer should be treated as owned/transferred — pdfjs may mutate it internally for security/parsing. The caller who passes a Buffer they later read or reuse may observe corruption. Combined with the lack of a defensive copy, this is a footgun for library consumers.
**Fix:** Copy on entry:

```ts
if (input instanceof Buffer) {
  return new Uint8Array(input); // copies
}
if (input instanceof Uint8Array) {
  return new Uint8Array(input); // copies
}
```

Document the change in the README. The cost is one extra allocation per `openPdf`, negligible vs the parse cost.

### WR-04: `DrawingOp.kind` declares `"line"` but `extractRawPage` never emits one

**File:** `src/extract/raw-page.ts:26, 114-126`
**Issue:** Type union declares `kind: "rect" | "line"` but the extraction loop only collects `OPS.rectangle`. Phase 3 will route on `drawingOps` and reasonably expect both kinds; the silent "no lines" gap is a bug-by-omission. The header comment says "best-effort minimal rect/line subset" — the line half is missing. Downstream code that branches on `kind === "line"` will silently take the wrong path on real PDFs.
**Fix:** Either implement line detection (track `OPS.moveTo` / `OPS.lineTo` pairs, emit a `line` `DrawingOp` for each finished stroke), or shrink the type to `kind: "rect"` until Phase 3 implements it. The current state misleads downstream consumers.

### WR-05: `make-encrypted.ts` uses signed `permissions = -4` but writes via `writeInt32LE` — endianness/sign mismatch risk

**File:** `tests/fixtures/pdf-scripts/make-encrypted.ts:53-54, 123-124, 173-174`
**Issue:** The PDF spec (§7.6.3.2) describes `/P` as a 32-bit signed integer written in big-endian byte order **into the encryption key derivation MD5**, but the integer literal in the `/Encrypt` dict is written textually as a decimal (here `-4`). The current code does `permsBuf.writeInt32LE(permissions, 0)` and feeds that into MD5 — pdf.js Standard Security Handler V1/R2 expects little-endian for the key-derivation input, which matches. However, the `${permissions}` interpolation in the trailer dict writes `-4` (correct). Subtle: ensure consumers won't trip if pdfjs ever switches to big-endian in this codepath. This is a fixture-only file, so the risk surface is small, but if pdfjs ever rejects this fixture as malformed the EXT-07 test will silently start matching `pdf_open_failed` instead of `pdf_encrypted` and the test will still pass (because it only asserts on the encrypted-error class, never on the dual-failure mode).
**Fix:** Add an assertion in `extract.test.ts` that the encrypted fixture loads far enough to *detect* `/Encrypt` (i.e. that the rejection cause is specifically `PasswordException`, not a generic parse error). Currently the test only checks `name === "PdfEncryptedError"`, which would also be thrown if the loader path changed.

### WR-06: `extract.test.ts` close-idempotency test depends on pdfjs internals, no negative case

**File:** `src/extract/extract.test.ts:89-99`
**Issue:** The test asserts that `pdf.close()` called twice "does not throw". That contract is currently held by pdfjs itself (the spike comment notes "IDEMPOTENT"). There is no defensive `#closed` guard in `PdfHandle`, so the day pdfjs ever changes `destroy()` to reject on a second call, this test will start failing and consumers will start seeing unhandled rejections. The plan-of-record says no guard is needed; the test passes today; but the project has zero protection against the upstream regression.
**Fix:** Add a `#closed: boolean` flag inside `PdfHandle` that early-returns from `close()` after the first successful destroy. Cheap insurance against an upstream dependency change.

```ts
#closed = false;
async close(): Promise<void> {
  if (this.#closed) return;
  this.#closed = true;
  await this.pdfDocument.destroy();
}
```

### WR-07: Install-matrix CJS fixture writes `out.docx` into the working tree (gitignored, but unreviewable)

**File:** `tests/install-matrix/cjs/smoke.cjs:17`, `tests/install-matrix/esm/smoke.mjs:26`
**Issue:** Both smokes call `fs.writeFileSync("out.docx", buf)` in their working directory. The path is relative to `process.cwd()` (which is the fixture dir at CI time, but the local shell when run by a developer outside the script). A dev running `node tests/install-matrix/esm/smoke.mjs` from repo root would drop `out.docx` at the repo root — and the `.gitignore` only excludes `tests/install-matrix/*/out.docx`, not a top-level `out.docx`. Minor UX paper cut; harmless but noisy.
**Fix:** Anchor relative to the script: `path.join(import.meta.dirname, "out.docx")` (ESM) or `path.join(__dirname, "out.docx")` (CJS). Also extend `.gitignore` with a top-level `/out.docx`.

## Info

### IN-01: `make-encrypted.ts` reimplements RC4; replace with `node:crypto` cipher

**File:** `tests/fixtures/pdf-scripts/make-encrypted.ts:75-98`
**Issue:** The hand-rolled `rc4()` function is correct as far as I read it, but RC4 is a built-in cipher in `node:crypto` (`createCipheriv("rc4", key, "")` historically, though deprecated). For a fixture this is fine and the comment acknowledges "not for production crypto," but the bespoke implementation is one more thing to audit/maintain. Consider documenting the test that verifies pdfjs accepts the output (i.e. a check that `EXT-07` would have failed before this fixture existed).

### IN-02: `getRawText` joins items with `" "` — may double-space already-spaced text

**File:** `src/extract/pdf-handle.ts:59`
**Issue:** pdfjs `getTextContent().items` already contains explicit space items in many PDFs. Joining all `str` values with `" "` will produce `"hello   world"` for some inputs. This text is used for validation/recall calculations (per CONTEXT.md), and an inflated character count could skew the length-ratio threshold. Phase 7 (validation) will need to normalize whitespace anyway, so document the contract here.
**Fix:** Either join with `""` and trust pdfjs's spacing, or collapse runs of whitespace before returning. Add a comment noting which choice was made and why.

### IN-03: `render-image.ts` silently coerces unknown mime types to PNG

**File:** `src/generate/render-image.ts:23-25`
**Issue:** Default branch returns `"png"` for any mime type not in the switch (e.g. `image/webp`, `image/tiff`). If `block.data` is actually WebP bytes, the DOCX will declare PNG and Word will refuse to render. Better to throw or surface a typed error so the caller knows their image was dropped.
**Fix:**

```ts
default:
  throw new Error(`Unsupported image mime type: ${mimeType}`);
```

(Or extend the AST to forbid unsupported mime types at the schema layer.)

### IN-04: `render-table.ts` hardcodes 100% width

**File:** `src/generate/render-table.ts:15`
**Issue:** Every table is rendered at `width: 100% percentage`. AST has no opt-out. Documented as deferred in SUMMARY, but consumers who need fixed-width tables (e.g. forms) cannot achieve it. Add a TODO marker linking to the Phase 3 followup, or extend `TableBlock` with an optional `width` field even if the renderer ignores it for v1, so future widening doesn't break the schema.

### IN-05: `stress.test.ts` reads `MEM_FIXTURE` env var without validation

**File:** `tests/mem/stress.test.ts:23-24`
**Issue:** If a user sets `MEM_FIXTURE=/etc/passwd` or any other non-PDF, the script will pass `existsSync` and then crash in pdfjs with an opaque error. Fine for a developer-only harness, but `process.env.MEM_FIXTURE ?? <default>` means an empty string env (`MEM_FIXTURE=`) bypasses the default because `??` does not coalesce `""`. Use `process.env.MEM_FIXTURE || <default>` or guard explicitly.

---

_Reviewed: 2026-05-12_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
