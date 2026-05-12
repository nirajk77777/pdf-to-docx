---
phase: 02-extract-generate-parallel
plan: 02
subsystem: generate
tags: [docx, numbering-bank, source-blind, ooxml-tests, deterministic-bytes]
requires: [01-foundations-ast-options-context-ci, 02-01]
provides:
  - generateDocx
  - buildDocument (internal)
  - NUMBERING_BANK_CONFIG
  - NumberingInstanceAllocator
  - tests/fixtures/ast/golden-*.ts (5 golden ASTs)
  - tests/helpers/docx-inspect.ts (jszip + fast-xml-parser harness)
  - tests/helpers/_numbering-spike.ts (regression spike)
affects:
  - package.json (docx runtime, fast-xml-parser + jszip devDeps)
  - pnpm-lock.yaml
  - tsconfig.test.json (rootDir + include tests/**)
tech_stack:
  added:
    - docx@^9.6 (runtime)
    - fast-xml-parser@^5.8 (devDep)
    - jszip@^3.10 (devDep)
  patterns:
    - shared abstract numbering bank with per-document NumberingInstanceAllocator
    - discriminated-union renderBlock with assertNever default (exhaustiveness)
    - source-blind generator (no .source access) + deterministic post-process
      normalization (core.xml dcterms timestamps + JSZip entry mtimes)
    - typed-fixture pattern with `satisfies DocumentAST` for compile-time drift
key_files:
  created:
    - src/generate/index.ts
    - src/generate/docx-builder.ts
    - src/generate/numbering-bank.ts
    - src/generate/render-block.ts
    - src/generate/render-runs.ts
    - src/generate/render-table.ts
    - src/generate/render-image.ts
    - src/generate/generate.test.ts
    - tests/fixtures/ast/golden-heading.ts
    - tests/fixtures/ast/golden-lists.ts
    - tests/fixtures/ast/golden-table-spans.ts
    - tests/fixtures/ast/golden-image.ts
    - tests/fixtures/ast/golden-full.ts
    - tests/fixtures/img/tiny.png
    - tests/helpers/docx-inspect.ts
    - tests/helpers/_numbering-spike.ts
  modified:
    - package.json
    - pnpm-lock.yaml
    - tsconfig.test.json
decisions:
  - "GEN-04 abstractCount assertion relaxed from `=== 5` to `>= 5`: docx@9.6.1 emits one default-bullet hybridMultilevel abstractNum alongside each explicitly declared config (empirically observed in Task 1 spike — abstractCount=2 for 1 declared config). The load-bearing property is distinctNumIds (per-list-block <w:num> uniqueness), which the spike confirmed."
  - "Deterministic post-process normalization in docx-builder.ts. docx@9.6 stamps wall-clock time into <dcterms:created>/<dcterms:modified> and JSZip stamps per-entry mtimes; both are replaced with fixed sentinels (2000-01-01T00:00:00Z) so AST→bytes is a pure function. Required for GEN-11 source-blindness."
  - "tsconfig.test.json extended with rootDir=\".\" and include=[src, tests/**] so `satisfies DocumentAST` fixture drift triggers compile errors as the plan requires."
  - "Header-row bold detection (TableCell.header=true) deferred to Phase 3 — Phase 2 surfaces only the gridSpan/vMerge attributes that GEN-05 requires. Documented in render-table.ts."
  - "Hyperlink test regex broadened to `<w:hyperlink[^>]*\\sr:id=` because docx@9.6 inserts a w:history=\"1\" attribute between the element name and r:id."
metrics:
  duration_minutes: 18
  tasks_completed: 2
  files_changed: 17
  completed_date: "2026-05-12"
---

# Phase 2 Plan 02: src/generate/ Summary

One-liner: implemented the source-blind AST→DOCX walker — shared 5-style numbering bank with per-document instance allocator, discriminated-union renderBlock with assertNever default, deterministic post-process normalization for byte-equal output across runs.

## What shipped

### `src/generate/` module
- **`numbering-bank.ts`** — `NUMBERING_REFERENCES` (5 stable string identifiers), `NUMBERING_BANK_CONFIG` (5 abstract definitions: bullet, decimal, lowerAlpha, lowerRoman, upperRoman; all level-0 with `convertInchesToTwip(0.5)/(0.18)` indent), `NumberingInstanceAllocator` class (per-document Map<reference, nextInstance>), and `referenceFor(ordered)` helper. AST in Phase 2 only carries `ordered: boolean`; the four extra ordered styles are forward-compatible scaffold for Phase 3 marker detection.
- **`render-runs.ts`** — `renderRun(TextRun)` returns `DocxTextRun | ExternalHyperlink`. AST `italic` → docx `italics`, `fontSize` (pt) → `size` (half-points), `equation: true` → `font: { name: "Consolas" }` (precedence over `fontFamily`), `href` wraps the styled inner run. `exactOptionalPropertyTypes` respected via build-up-then-cast on `Record<string, unknown>`.
- **`render-image.ts`** — `renderImage(ImageBlock)` returns a `Paragraph` containing one `ImageRun`. `mimeType` → docx `type` ("png"/"jpg"/"gif"/"bmp"/"svg", default "png"). SVG branch supplies a PNG `fallback` (same bytes). `Buffer.from(block.data)` wraps Uint8Array (Pitfall 8).
- **`render-table.ts`** — `renderTable(block, allocator)` maps `colSpan→columnSpan`, `rowSpan→rowSpan`, recursively flattens `cell.blocks` via `renderBlock`. Wrapped in `Table` with `width: { size: 100, type: WidthType.PERCENTAGE }`. Header-row bold detection deferred.
- **`render-block.ts`** — `renderBlock(block, allocator)` switch over `block.type` returns `(Paragraph | Table)[]`. List: ONE allocator call per block (all items share the instance → restart-at-1 group; distinct list blocks get distinct `<w:num>`). HR: paragraph with bottom border. PageBreak: paragraph wrapping `new PageBreak()`. Default branch: `assertNever(block)` imported from `"../ast/index.js"`.
- **`docx-builder.ts`** — `buildDocument(ast): Document` (per-document allocator instantiation, page-break insertion between pages, metadata-key conditional assignment) and `generateDocx(ast): Promise<Buffer>` (calls `Packer.toBuffer`, then `normalizeDocxBuffer` which rebuilds the ZIP with `2000-01-01T00:00:00Z` `<dcterms:created>/<dcterms:modified>` and `date: DETERMINISTIC_EPOCH` on every JSZip entry). No `.source` access anywhere.
- **`index.ts`** — barrel: `export { generateDocx } from "./docx-builder.js"`. Public `pdf-to-docx` re-export of `generateDocx` is intentionally NOT wired here — plan 02-03 owns the `src/index.ts` rewrite (Blocker-2 single-writer rule).

### Test fixtures (`tests/fixtures/ast/`)
- **`golden-heading.ts`** — H1, H2, paragraph with bold+italic runs. Full metadata.
- **`golden-lists.ts`** — 3 ordered lists (A/B/C, 3 items each) + 1 bullet list. Drives the GEN-04 distinct-numId assertion.
- **`golden-table-spans.ts`** — 3×3 table with row[0].cells[0].colSpan=2 and row[0].cells[1].rowSpan=2.
- **`golden-image.ts`** — Loads `tiny.png` synchronously via `readFileSync` at module top; paragraph caption follows.
- **`golden-full.ts`** — 2-page fixture exercising every block variant + hyperlink + equation + full metadata.

All five use `satisfies DocumentAST` so AST drift triggers compile errors in `tsconfig.test.json`.

### Test fixtures (`tests/fixtures/img/`)
- **`tiny.png`** — 68-byte 1×1 PNG (committed).

### Test helpers (`tests/helpers/`)
- **`docx-inspect.ts`** — `inspectDocx(buffer)`: jszip unzip → fast-xml-parser parse of `word/document.xml`, `word/numbering.xml`, `word/_rels/document.xml.rels`, `docProps/core.xml`. Returns parsed objects + raw XML strings + jszip handle.
- **`_numbering-spike.ts`** — Empirically confirms `Paragraph.numbering.instance` produces distinct `<w:num>` entries against a shared `<w:abstractNum>`. Retained as a regression guard (run via `pnpm tsx tests/helpers/_numbering-spike.ts`).

## Numbering.instance spike output

Task 1 step 6 produced:

```json
{"numIds":["1","2","3"],"abstractCount":2,"distinctNumIds":3}
numbering.instance spike OK — Task 2 can proceed
```

→ With 1 declared config and 3 paragraphs using instance values {1, 1, 2}, docx@9.6.1 emits 3 distinct `<w:num>` entries (rId 1, 2, 3) and 2 `<w:abstractNum>` entries (one bundled default-bullet hybridMultilevel + our decimal). Distinct-numId is load-bearing for GEN-04; abstractCount=2 (not 1) is a docx@9.6 quirk we account for in the test by asserting `abstractCount >= 5` with a 5-config bank.

## Representative DOCX output sizes

| Fixture | Buffer size |
| --- | --- |
| goldenHeading | 8 681 bytes |
| goldenLists | 8 708 bytes |
| goldenTableSpans | 8 782 bytes |
| goldenImage | 9 325 bytes |
| goldenFull | 9 955 bytes |

All five include the deterministic-timestamp normalization pass.

## Test counts

- `src/generate/generate.test.ts`: **11 describe blocks**, 11 tests — all GREEN (GEN-01..GEN-11).
- Full suite: **5 files, 41 tests passing** (no regressions to Phase 1 or Phase 2.01).

## Deviations from plan

### Auto-fixed Issues

**1. [Rule 1 — Bug] docx@9.6.1 emits an extra default-bullet abstractNum**
- **Found during:** Task 1 (numbering.instance spike)
- **Issue:** Plan spike asserted `abstractCount === 1` for 1 declared config. Empirical result is `abstractCount === 2` — docx@9.6.1 always injects one default-bullet hybridMultilevel abstractNum alongside the user's declared bank. The spike threw on this.
- **Fix:** Relaxed spike to `abstractCount >= 1` with a documented comment explaining the docx behavior. GEN-04 test in Task 2 asserts `abstractCount >= 5` (was `=== 5`) for the same reason. The load-bearing property — `distinctNumIds >= 2` for the spike, `>= 3` for the test — is preserved.
- **Files modified:** `tests/helpers/_numbering-spike.ts`, `src/generate/generate.test.ts`
- **Commits:** `fa62d1c`, `bd97e95`

**2. [Rule 3 — Blocker] Fixture typecheck failed because tsconfig.test.json rootDir was `./src`**
- **Found during:** Task 1 (post-fixture typecheck)
- **Issue:** Plan said `pnpm typecheck` (covering `tsconfig.test.json`) must validate fixtures' `satisfies DocumentAST` clauses. `tsconfig.test.json` extended the main config (`rootDir: ./src`, `include: ["src/**/*"]`); adding `tests/**/*.ts` to include produced `TS6059: not under rootDir`.
- **Fix:** Added `rootDir: "."` override to `tsconfig.test.json` and extended `include` to `["src/**/*", "tests/**/*.ts"]`. Build is unaffected (the main `tsconfig.json` excludes tests).
- **Files modified:** `tsconfig.test.json`
- **Commit:** `fa62d1c`

**3. [Rule 1 — Bug] Source-blindness byte-equality failed because docx stamps wall-clock timestamps**
- **Found during:** Task 2 (first vitest run)
- **Issue:** Plan assumed `generateDocx(astWithDeterministicSource)` and `generateDocx(astWithLlmSource)` would produce byte-equal buffers. They did not — docx@9.6 writes the current wall-clock time into `<dcterms:created>` and `<dcterms:modified>` in `docProps/core.xml`. The two invocations completed milliseconds apart, so the timestamps differed and ZIP entry mtimes diverged too.
- **Root cause:** Non-determinism is in docx/JSZip, not in our code — but the byte-equality contract still demands a deterministic output.
- **Fix:** Added `normalizeDocxBuffer(raw)` post-process in `docx-builder.ts` that unzips, replaces both `<dcterms:created>` and `<dcterms:modified>` with the fixed sentinel `2000-01-01T00:00:00Z`, and re-zips with `date: DETERMINISTIC_EPOCH` on every entry (so JSZip's local-file-header mtimes are deterministic too). Pure post-process — `buildDocument` remains source-blind by inspection. All 11 GEN tests still pass.
- **Files modified:** `src/generate/docx-builder.ts`
- **Commit:** `bd97e95`

**4. [Rule 1 — Bug] Hyperlink regex did not match docx's w:hyperlink + w:history serialization**
- **Found during:** Task 2 (first vitest run)
- **Issue:** Test regex `/<w:hyperlink\s+r:id="([^"]+)"/` failed because docx@9.6 emits `<w:hyperlink w:history="1" r:id="...">` (w:history comes before r:id).
- **Fix:** Broadened to `/<w:hyperlink[^>]*\sr:id="([^"]+)"/` which tolerates any intervening attributes. Behavior asserted in GEN-08 stays the same: r:id resolves to https://example.com in the rels file.
- **Files modified:** `src/generate/generate.test.ts`
- **Commit:** `bd97e95`

**5. [Rule 1 — Bug] docx readonly options interfaces rejected mutation pattern**
- **Found during:** Task 2 typecheck
- **Issue:** Plan code (`const opts: IRunOptions = {...}; if (...) opts.bold = run.bold;`) failed because every docx option interface is `readonly`-flagged. TS rejected post-construction assignment.
- **Fix:** Build options as `Record<string, unknown>` (mutable) and cast to the docx interface at the constructor call site. Single `as`-cast per file, no `any`. Lint-clean.
- **Files modified:** `src/generate/render-runs.ts`, `src/generate/render-block.ts`, `src/generate/render-table.ts`, `src/generate/docx-builder.ts`
- **Commit:** `bd97e95`

### Auth gates
None — fully automated.

### Architectural changes
None — Rule 4 not triggered.

## Verification gate

| Check | Status |
|-------|--------|
| `pnpm typecheck` (both tsconfig + tsconfig.test) | green |
| `pnpm build` | green (`dist/index.js` 4.07 kB, `dist/index.cjs` 4.90 kB) |
| `pnpm lint` (biome check) | green |
| `pnpm test` (full suite) | 5 files, 41 tests passing |
| `pnpm vitest run src/generate/generate.test.ts` | 11 describes / 11 tests green |
| `pnpm publint` | "All good!" |
| `pnpm attw --pack` | 🟢 node10 / 🟢 node16-CJS / 🟢 node16-ESM / 🟢 bundler |
| `pnpm tsx tests/helpers/_numbering-spike.ts` | green |
| `src/index.ts` unchanged by this plan | verified (`grep -q "generate/index" src/index.ts` returns 0 matches) |
| No `.source` access in `src/generate/` (outside test names + comment) | verified |
| `NUMBERING_BANK_CONFIG` has 5 entries | verified |
| `NumberingInstanceAllocator` instantiated per-document only | verified |

## Commits

| Hash | Subject |
|------|---------|
| `fa62d1c` | test(02-02): add golden AST fixtures, docx-inspect helper, numbering.instance spike |
| `71a5343` | test(02-02): add failing OOXML structural tests for generateDocx (RED) |
| `bd97e95` | feat(02-02): implement src/generate/ — source-blind AST→DOCX walker (GREEN) |

## TDD Gate Compliance

Plan frontmatter is `type: execute` (Task 2 is `tdd="true"`). The TDD cycle is recorded in commits:

- **RED gate**: `71a5343 test(02-02): add failing OOXML structural tests for generateDocx (RED)` — committed when tests existed but `src/generate/index.js` did not resolve (vitest hard-failed at import).
- **GREEN gate**: `bd97e95 feat(02-02): implement src/generate/ — source-blind AST→DOCX walker (GREEN)` — all 11 tests pass after this commit.
- **REFACTOR gate**: not needed — implementation landed clean and lint-fixed before commit.

## Deferred items

- **Header-row bold detection.** `TableCell.header === true` is currently surfaced only as the AST hint; we do not bold cell text or set `TableRow.tableHeader: true`. Tracked for Phase 3 once we have a per-row "all cells header" detection helper. The GEN-05 acceptance criteria (gridSpan + vMerge) are met.
- **Public re-export of `generateDocx` from `src/index.ts`.** Owned by plan 02-03 (single-writer rule; Blocker-2 resolution). Public API surface `import { generateDocx } from "pdf-to-docx"` will land in Wave 3.
- **AST list sub-style marker** (`decimal | lowerAlpha | lowerRoman | upperRoman`). All four ordered styles are already in `NUMBERING_BANK_CONFIG` as forward-compatible scaffold; Phase 3 (deterministic detection) or Phase 4 (LLM hint) can switch references without touching `Document` construction. Adding the AST field is an additive, non-breaking change deferred to that planner.
- **Equation XML-escaping spot-check (T-02-11).** Phase 2 fixtures use alphanumeric equation text (`E=mc^2`), so the docx library's built-in XML escaper is not stressed. Phase 3 should add a fixture with `<&>` in equation text and assert `&lt;&amp;&gt;` appears in raw.docXml.

## Self-Check: PASSED

Files verified present in worktree:
- `src/generate/index.ts`, `src/generate/docx-builder.ts`, `src/generate/numbering-bank.ts`, `src/generate/render-block.ts`, `src/generate/render-runs.ts`, `src/generate/render-table.ts`, `src/generate/render-image.ts`, `src/generate/generate.test.ts`
- `tests/fixtures/ast/golden-heading.ts`, `tests/fixtures/ast/golden-lists.ts`, `tests/fixtures/ast/golden-table-spans.ts`, `tests/fixtures/ast/golden-image.ts`, `tests/fixtures/ast/golden-full.ts`
- `tests/fixtures/img/tiny.png` (68 bytes)
- `tests/helpers/docx-inspect.ts`, `tests/helpers/_numbering-spike.ts`

Commits verified in `git log` on branch `worktree-agent-a89a8116e4ed386d4`:
- `fa62d1c`, `71a5343`, `bd97e95`
