---
phase: 02-extract-generate-parallel
plan: 02
type: execute
wave: 2
depends_on:
  - 02-01
files_modified:
  - src/generate/index.ts
  - src/generate/docx-builder.ts
  - src/generate/numbering-bank.ts
  - src/generate/render-block.ts
  - src/generate/render-runs.ts
  - src/generate/render-table.ts
  - src/generate/render-image.ts
  - src/generate/generate.test.ts
  - package.json
  - pnpm-lock.yaml
  - tests/fixtures/ast/golden-heading.ts
  - tests/fixtures/ast/golden-lists.ts
  - tests/fixtures/ast/golden-table-spans.ts
  - tests/fixtures/ast/golden-image.ts
  - tests/fixtures/ast/golden-full.ts
  - tests/fixtures/img/tiny.png
  - tests/helpers/docx-inspect.ts
autonomous: true
requirements:
  - GEN-01
  - GEN-02
  - GEN-03
  - GEN-04
  - GEN-05
  - GEN-06
  - GEN-07
  - GEN-08
  - GEN-09
  - GEN-10
  - GEN-11
  - API-06
must_haves:
  truths:
    - "generateDocx(ast) returns a Buffer that begins with the ZIP local-file-header magic (50 4B 03 04)"
    - "Heading blocks produce paragraph entries with Heading1..Heading6 pStyle"
    - "Paragraph blocks honor AST alignment (left/center/right/justify) on the paragraph properties"
    - "All five abstract numbering definitions exist exactly once in word/numbering.xml (bullet, decimal, lowerAlpha, lowerRoman, upperRoman)"
    - "Three or more ordered list blocks emit three or more distinct concrete num instances referencing the same decimal abstractNum"
    - "Table cells expose colSpan via gridSpan and rowSpan via vMerge in tcPr"
    - "Image blocks emit a w:drawing with a wp:inline and a corresponding image relationship in word/_rels/document.xml.rels"
    - "Page break blocks emit a w:br with w:type=page inside a w:r"
    - "Hyperlinks emit a w:hyperlink referencing a relationship resolvable via document.xml.rels"
    - "Equation TextRuns emit a w:rFonts ascii=Consolas property"
    - "Document metadata populates docProps/core.xml dc:title, dc:creator, dc:subject, cp:keywords"
    - "Generator output is byte-identical when the same AST is run with PageContent.source flipped between deterministic and llm"
    - "src/generate/index.ts barrel exports generateDocx (consumed by 02-03's src/index.ts rewrite)"
  artifacts:
    - path: "src/generate/numbering-bank.ts"
      provides: "NUMBERING_BANK config (5 abstract definitions) + NumberingInstanceAllocator per-document counter"
      contains: "NUMBERING_BANK"
    - path: "src/generate/docx-builder.ts"
      provides: "Top-level Document assembly + metadata + sections; entry from generateDocx"
      contains: "new Document"
    - path: "src/generate/render-block.ts"
      provides: "Discriminated-union dispatch over Block.type using assertNever"
      contains: "assertNever"
    - path: "src/generate/render-runs.ts"
      provides: "TextRun mapper (bold/italic/href/equation/super/sub)"
    - path: "src/generate/render-table.ts"
      provides: "TableBlock mapper (colSpan->columnSpan, rowSpan->rowSpan)"
    - path: "src/generate/render-image.ts"
      provides: "ImageBlock mapper to ImageRun inside Paragraph"
    - path: "src/generate/generate.test.ts"
      provides: "Unit tests covering GEN-01..11 via OOXML structural assertions + byte-equality source-blindness check"
    - path: "tests/helpers/docx-inspect.ts"
      provides: "jszip + fast-xml-parser harness returning parsed document.xml, numbering.xml, rels, core.xml"
      contains: "JSZip"
    - path: "tests/fixtures/ast/golden-lists.ts"
      provides: "Hand-built AST exercising all 5 numbering styles with at least 3 ordered list blocks"
    - path: "tests/fixtures/img/tiny.png"
      provides: "Tiny committed PNG for ImageBlock fixtures"
  key_links:
    - from: "src/generate/index.ts"
      to: "src/generate/docx-builder.ts"
      via: "export { generateDocx } from './docx-builder.js'"
      pattern: "export \\{ generateDocx"
    - from: "src/generate/docx-builder.ts"
      to: "src/generate/numbering-bank.ts"
      via: "numbering: NUMBERING_BANK in new Document"
      pattern: "NUMBERING_BANK"
    - from: "src/generate/render-block.ts"
      to: "src/ast/index.js"
      via: "import { assertNever, type Block } from ../ast/index.js"
      pattern: "assertNever"
    - from: "src/generate/generate.test.ts"
      to: "tests/helpers/docx-inspect.ts"
      via: "import { inspectDocx }"
      pattern: "inspectDocx"
---

<objective>
Build `src/generate/` — a source-blind, AST-only walker that emits valid DOCX via the `docx` (dolanmiu) library — and establish the shared abstract numbering bank discipline that prevents Word's "renumbers everything" footgun. The public-API re-export (`src/index.ts`) is wired by plan 02-03 in Wave 3; this plan only produces the `src/generate/` barrel and module.

**Wave note (BLOCKER-3 resolution):** This plan runs in Wave 2 (`depends_on: ["02-01"]`) — not in parallel with 02-01 — to sequence `package.json` / `pnpm-lock.yaml` mutations. See `02-CONTEXT.md` §"Plan decomposition" wave-sequencing addendum. Logical independence with 02-01 is preserved (no source-file overlap in `src/extract/` vs `src/generate/`).

Purpose: deliver SC#3 (real AST in → valid DOCX out with all variant coverage) and SC#4 (source-blindness — byte-equal output regardless of `PageContent.source`) from ROADMAP.md Phase 2; finalize the `generateDocx` half of API-06 (public re-export added by 02-03).

Output:
- `src/generate/**` module (builder, numbering bank + allocator, render-block dispatch, run/table/image mappers, tests, barrel)
- `tests/fixtures/ast/golden-*.ts` hand-built AST fixtures (5 canonical scenarios)
- `tests/fixtures/img/tiny.png` committed binary
- `tests/helpers/docx-inspect.ts` jszip + fast-xml-parser inspector
- `package.json` adds `docx@^9.6` (dep); `fast-xml-parser@^5.8`, `jszip@^3.10` (devDeps)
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
@.planning/phases/02-extract-generate-parallel/02-CONTEXT.md
@.planning/phases/02-extract-generate-parallel/02-RESEARCH.md
@.planning/phases/02-extract-generate-parallel/02-PATTERNS.md
@.planning/phases/02-extract-generate-parallel/02-VALIDATION.md
@.planning/phases/02-extract-generate-parallel/02-01-SUMMARY.md
@src/ast/index.ts
@src/ast/types.ts
@src/ast/schema.ts
@src/ast/types.test.ts
@src/index.ts
@package.json
@tsconfig.json
@biome.json

<interfaces>
AST contract (from src/ast/types.ts) — consumed by this plan:

```
Alignment = "left" | "center" | "right" | "justify"
TextRun:   text + optional bold/italic/underline/strike/superscript/subscript/fontSize/fontFamily/color/equation/href
HeadingBlock:    type=heading, level: 1..6, runs: TextRun[], alignment?
ParagraphBlock:  type=paragraph, runs, alignment?, indent?
ListItem:        runs, level (non-negative int)
ListBlock:       type=list, ordered: boolean, items: ListItem[]
ImageBlock:      type=image, data: Uint8Array, mimeType, widthPt?, heightPt?, caption?
PageBreakBlock:  type=pageBreak
HorizontalRuleBlock: type=horizontalRule
TableCell:       blocks: Block[], colSpan?, rowSpan?, header?
TableRow:        cells: TableCell[]
TableBlock:      type=table, rows: TableRow[], caption?
PageContent:     pageNumber, blocks, source: "deterministic"|"llm", confidence, notes?
DocumentMetadata: title?, author?, subject?, keywords?: string[], creator?
DocumentAST:     pages: PageContent[], metadata
assertNever(value: never): never
```

docx@^9.6 surface used:

```
import {
  Document, Packer, Paragraph, TextRun as DocxTextRun, HeadingLevel,
  AlignmentType, ExternalHyperlink, Table, TableRow, TableCell, WidthType,
  ImageRun, PageBreak, BorderStyle, LevelFormat, convertInchesToTwip,
} from "docx";

new Document({
  creator?, title?, description?, keywords?,
  numbering?: { config: Array<{ reference, levels: Array<{ level, format, text, alignment, style? }> }> },
  sections: Array<{ properties?, children: Array<Paragraph | Table> }>,
});
Packer.toBuffer(doc): Promise<Buffer>
new Paragraph({ children, heading?, alignment?, numbering?: { reference, level, instance? }, border? })
new ImageRun({ data: Buffer, transformation: { width, height }, type: "png"|"jpg"|"gif"|"bmp"|"svg" })
```
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1 (Wave 0 within plan): Golden AST fixtures + tiny.png + docx-inspect helper + numbering.instance spike</name>
  <files>tests/fixtures/ast/golden-heading.ts, tests/fixtures/ast/golden-lists.ts, tests/fixtures/ast/golden-table-spans.ts, tests/fixtures/ast/golden-image.ts, tests/fixtures/ast/golden-full.ts, tests/fixtures/img/tiny.png, tests/helpers/docx-inspect.ts, package.json, pnpm-lock.yaml</files>
  <read_first>
    - src/ast/types.ts (DocumentAST + Block variants)
    - src/ast/schema.ts (field constraints: TextRun.href is http(s); ListItem.level is non-negative int; HeadingBlock.level is 1-6)
    - src/ast/types.test.ts (style anchor: typed AST construction)
    - .planning/phases/02-extract-generate-parallel/02-RESEARCH.md sections on Minimal OOXML XPath/Structural Assertion Set and Validation Architecture
    - .planning/phases/02-extract-generate-parallel/02-RESEARCH.md §"Pattern 4 — Shared Numbering Bank" — locate citation of docx demo `29-numbered-lists.ts` and `numbering.md` confirming `Paragraph.numbering.instance` semantics
    - .planning/phases/02-extract-generate-parallel/02-CONTEXT.md Test fixtures (DOCX / hand-built ASTs)
    - .planning/phases/02-extract-generate-parallel/02-PATTERNS.md per-file entries for golden-*.ts and docx-inspect.ts
  </read_first>
  <action>
    1. Install devDeps: `pnpm add -D fast-xml-parser@^5.8 jszip@^3.10`. Also install runtime dep early so the spike (step 6) can use it: `pnpm add docx@^9.6`. Verify resolved versions and commit the lockfile.

    2. Create `tests/fixtures/img/tiny.png` — a 1x1 PNG. Generate via:
       `node -e "require('fs').mkdirSync('tests/fixtures/img',{recursive:true}); require('fs').writeFileSync('tests/fixtures/img/tiny.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=','base64'))"`.
       File size must be < 500 bytes. Commit the binary.

    3. Create `tests/helpers/docx-inspect.ts`. Exports `inspectDocx(buffer)` using `jszip` to unzip then `fast-xml-parser`'s `XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" })` to parse `word/document.xml`, `word/numbering.xml`, `word/_rels/document.xml.rels`, `docProps/core.xml`. Returns `{ document, numbering, rels, core, raw: { docXml, numXml, relsXml, coreXml }, zip }`. The helper deliberately returns BOTH parsed objects AND raw strings so tests can substring-assert when the parsed shape proves unwieldy.

    4. Create five typed AST fixtures under `tests/fixtures/ast/`. Each file is an ESM module that imports types from `"../../../src/ast/index.js"` and exports one named const using `satisfies DocumentAST` (not `as`) so AST drift triggers compile errors.

       - `golden-heading.ts` exports `goldenHeading`: 1 page, blocks = [H1 "Title", H2 "Subtitle", paragraph with mixed bold+italic runs]; metadata `{ title: "Heading Test", creator: "pdf-to-docx", subject: "fixture", keywords: ["heading","test"] }`.

       - `golden-lists.ts` exports `goldenLists`: 1 page exercising ALL 5 numbering scenarios AND at least 3 ordered list blocks (GEN-04 requires distinct concrete num instances). Structure: ordered list A (3 items) -> ordered list B (3 items) -> ordered list C (3 items) -> bullet list (2 items). All ordered blocks use `ordered: true` (the AST does not carry a sub-style today; the bank is forward-compatible scaffold). Metadata `{ title: "Lists Test", creator: "pdf-to-docx" }`.

       - `golden-table-spans.ts` exports `goldenTableSpans`: 1 page with one table, 3 rows x 3 columns; row[0].cells[0] has `colSpan: 2`, row[0].cells[1] has `rowSpan: 2`, other cells normal. Each cell contains one paragraph block with one TextRun.

       - `golden-image.ts` exports `goldenImage`: 1 page; first block is an image block reading bytes synchronously via `data: new Uint8Array(readFileSync(path.resolve(import.meta.dirname, "../img/tiny.png")))`, `mimeType: "image/png"`, `widthPt: 48`, `heightPt: 48`. Second block: paragraph caption.

       - `golden-full.ts` exports `goldenFull`: 2 pages exercising every variant. Page 1: heading H1, paragraph with one TextRun carrying `href: "https://example.com"`, three ordered list blocks + one bullet list (copy structure from goldenLists), table with the same spans pattern as goldenTableSpans, image block (same as goldenImage), `pageBreak` block, `horizontalRule` block, paragraph with one TextRun set `equation: true` and `text: "E=mc^2"`. Page 2: single paragraph "Page 2 content". Metadata `{ title: "Full Test", creator: "pdf-to-docx", subject: "all variants", keywords: ["full","golden"] }`.

       Exported const names match files in camelCase: `goldenHeading`, `goldenLists`, `goldenTableSpans`, `goldenImage`, `goldenFull`.

    5. Run `pnpm typecheck` (covers `tsconfig.test.json`) to confirm fixtures satisfy the AST contract.

    6. **WARNING-6 mitigation — numbering.instance spike.** The shared-numbering-bank pattern (Task 2) relies on `Paragraph.numbering.instance` producing distinct `<w:num>` entries in `word/numbering.xml` for each unique instance value, all pointing at the same `<w:abstractNum>`. RESEARCH.md §"Pattern 4 — Shared Numbering Bank" cites the docx demo `29-numbered-lists.ts` and `docs/numbering.md` as the source of this behavior. Before implementing the full allocator in Task 2, run this spike inline (committed temporarily under `tests/helpers/_numbering-spike.ts`, deleted before commit OR retained as a regression check — your call):

       ```typescript
       import { Document, Paragraph, TextRun, Packer, LevelFormat, AlignmentType } from "docx";
       import JSZip from "jszip";

       const doc = new Document({
         numbering: { config: [{
           reference: "p2d-decimal",
           levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START }],
         }]},
         sections: [{ children: [
           new Paragraph({ children: [new TextRun("A1")], numbering: { reference: "p2d-decimal", level: 0, instance: 1 } }),
           new Paragraph({ children: [new TextRun("A2")], numbering: { reference: "p2d-decimal", level: 0, instance: 1 } }),
           new Paragraph({ children: [new TextRun("B1")], numbering: { reference: "p2d-decimal", level: 0, instance: 2 } }),
         ]}],
       });
       const buf = await Packer.toBuffer(doc);
       const zip = await JSZip.loadAsync(buf);
       const numXml = await zip.file("word/numbering.xml")!.async("string");
       const numIds = [...numXml.matchAll(/<w:num\s+w:numId="(\d+)"/g)].map(m => m[1]);
       const abstractCount = (numXml.match(/<w:abstractNum[\s>]/g) || []).length;
       console.log(JSON.stringify({ numIds, abstractCount, distinctNumIds: new Set(numIds).size }));
       if (new Set(numIds).size < 2) throw new Error("numbering.instance does NOT produce distinct <w:num> entries — Task 2 plan is unsound");
       if (abstractCount !== 1) throw new Error(`expected 1 abstractNum, got ${abstractCount}`);
       console.log("numbering.instance spike OK — Task 2 can proceed");
       ```

       Run: `pnpm tsx tests/helpers/_numbering-spike.ts`. The spike MUST exit 0 and print "spike OK". If it fails, STOP and report — Task 2's shared-bank pattern is unsound and needs a redesign before proceeding. Record the spike output (the JSON line) in the eventual SUMMARY.md.
  </action>
  <verify>
    <automated>pnpm typecheck &amp;&amp; test -f tests/fixtures/img/tiny.png &amp;&amp; [ $(wc -c &lt; tests/fixtures/img/tiny.png) -lt 500 ] &amp;&amp; for f in golden-heading golden-lists golden-table-spans golden-image golden-full; do test -f "tests/fixtures/ast/$f.ts" || exit 1; done &amp;&amp; grep -q JSZip tests/helpers/docx-inspect.ts &amp;&amp; grep -q XMLParser tests/helpers/docx-inspect.ts &amp;&amp; pnpm tsx tests/helpers/_numbering-spike.ts</automated>
  </verify>
  <acceptance_criteria>
    - `pnpm typecheck` exits 0 (proves all five fixtures satisfy `DocumentAST` via `satisfies`).
    - `tests/fixtures/img/tiny.png` exists and is under 500 bytes (`[ $(wc -c < tests/fixtures/img/tiny.png) -lt 500 ]`).
    - All five `tests/fixtures/ast/golden-*.ts` files exist.
    - Each fixture uses `satisfies DocumentAST` (`grep -l "satisfies DocumentAST" tests/fixtures/ast/golden-*.ts | wc -l` == 5).
    - `golden-lists.ts` contains at least 3 ordered list blocks (`grep -c "ordered: true" tests/fixtures/ast/golden-lists.ts` >= 3).
    - `tests/helpers/docx-inspect.ts` imports `JSZip` and uses `XMLParser` from `fast-xml-parser`.
    - `package.json` `devDependencies` includes `fast-xml-parser` and `jszip`; `dependencies` includes `docx`.
    - **Numbering.instance spike passed**: `pnpm tsx tests/helpers/_numbering-spike.ts` exits 0 and prints the JSON line with `distinctNumIds: 2` and `abstractCount: 1`. This empirically confirms RESEARCH.md §"Pattern 4" before Task 2 commits to the allocator pattern.
  </acceptance_criteria>
  <done>Wave 0 fixtures + inspector committed and typechecking; docx numbering.instance behavior empirically confirmed via spike.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Implement src/generate/ module (numbering-bank, render-*, docx-builder, barrel) + tests</name>
  <files>src/generate/index.ts, src/generate/numbering-bank.ts, src/generate/docx-builder.ts, src/generate/render-block.ts, src/generate/render-runs.ts, src/generate/render-table.ts, src/generate/render-image.ts, src/generate/generate.test.ts</files>
  <read_first>
    - src/ast/index.ts (barrel S1 style; `assertNever` is imported from here)
    - src/ast/types.ts (every Block variant + TextRun fields)
    - src/ast/types.test.ts (exhaustiveness switch shape — Pattern S4 analog for render-block.ts)
    - .planning/phases/02-extract-generate-parallel/02-RESEARCH.md §"Pattern 4 — Shared Numbering Bank" (the canonical reference cited in Task 1's spike; confirms `Paragraph.numbering.instance` produces distinct `<w:num>` entries), §"Pattern 5" (tables), §"Pattern 6" (hyperlinks), §"Pattern 7" (page break + HR), §"Pattern 8" (image), §"Pitfall 2" (renumbering), §"Pitfall 7" (exhaustiveness), §"Pitfall 8" (Buffer.from on Uint8Array)
    - .planning/phases/02-extract-generate-parallel/02-PATTERNS.md per-file entries S1..S8
    - tests/fixtures/ast/golden-*.ts (the test inputs — from Task 1)
    - tests/helpers/docx-inspect.ts (the test verifier — from Task 1)
    - tests/helpers/_numbering-spike.ts (the empirical confirmation from Task 1 — WARNING-6 mitigation)
    - src/index.ts (read-only — DO NOT modify; the public re-export is wired by plan 02-03)
    - tsconfig.json (verbatimModuleSyntax, exactOptionalPropertyTypes, noUncheckedIndexedAccess)
    - biome.json (no `any`, no `!`)
  </read_first>
  <behavior>
    - generateDocx(goldenHeading) returns a Buffer starting with bytes `[0x50, 0x4B, 0x03, 0x04]` (ZIP magic).
    - Inspecting the buffer shows the H1 paragraph carries `w:pStyle w:val="Heading1"` and H2 carries `Heading2`.
    - Inspecting generateDocx(goldenLists) shows the numbering.xml contains exactly 5 `<w:abstractNum>` elements and at least 3 distinct `<w:num>` elements whose `<w:abstractNumId w:val>` points to the decimal abstractNum.
    - Inspecting generateDocx(goldenTableSpans) shows at least one `<w:gridSpan w:val="2">` and at least one `<w:vMerge>` (with or without `w:val="restart"`).
    - Inspecting generateDocx(goldenImage) shows at least one `<w:drawing>` element in document.xml AND a relationship of type ending `/image` in the rels.
    - Inspecting generateDocx(goldenFull) shows: a `<w:br w:type="page"/>`, a `<w:hyperlink>` whose `r:id` resolves in rels, a `<w:rFonts w:ascii="Consolas">` somewhere on the equation run, and the bottom border on a horizontalRule paragraph.
    - Inspecting docProps/core.xml from generateDocx(goldenFull) contains the exact title, creator, subject, and keywords strings from the AST metadata.
    - Source-blindness: generateDocx(astWithDeterministicSource) and generateDocx(astWithLlmSource) on the SAME ast produce byte-equal buffers (`Buffer.compare === 0`).
    - render-block.ts default branch calls `assertNever(block)`; removing a Block case must produce a TypeScript compile error.
  </behavior>
  <action>
    Note on numbering.instance: Task 1's spike (WARNING-6) empirically confirmed via the docx@^9.6 binary that `Paragraph.numbering.instance` produces distinct `<w:num>` entries against a single `<w:abstractNum>` (RESEARCH.md §"Pattern 4 — Shared Numbering Bank" cites the docx demo `29-numbered-lists.ts` and `docs/numbering.md`; the spike output in Task 1's verify is the project-local proof). Proceed with the allocator pattern below.

    1. **docx@^9.6 was already installed in Task 1 step 1.** Confirm: `node -e "const v=require('docx/package.json').version; if(!v.startsWith('9.6'))process.exit(1)"`. (No new install needed in this task.)

    2. Create `src/generate/numbering-bank.ts`. Export:
       - A frozen const `NUMBERING_REFERENCES` mapping logical names to stable reference strings (verbatim, public-stable for v1):
         ```
         export const NUMBERING_REFERENCES = {
           bullet:      "p2d-bullet",
           decimal:     "p2d-decimal",
           lowerAlpha:  "p2d-lower-alpha",
           lowerRoman:  "p2d-lower-roman",
           upperRoman:  "p2d-upper-roman",
         } as const;
         ```
       - Const `NUMBERING_BANK_CONFIG` of shape `{ config: [...] }` containing exactly 5 entries, one per reference above. Use `LevelFormat.BULLET` for bullet (text `"•"`) and `LevelFormat.DECIMAL` / `LOWER_LETTER` / `LOWER_ROMAN` / `UPPER_ROMAN` (text `"%1."`) for the four ordered styles. All five use level 0 only with `style.paragraph.indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.18) }` and `alignment: AlignmentType.START`.
       - Class `NumberingInstanceAllocator` with a private `Map<string, number>` and method `allocate(reference: string): number` that returns 1, 2, 3, ... for each successive call against the same reference. Instances are PER-DOCUMENT — the class is instantiated inside `generateDocx`, NEVER module-level (would leak state across documents). This is the pattern Task 1's spike confirmed produces distinct `<w:num>` entries (RESEARCH.md §"Pattern 4").
       - Helper `referenceFor(ordered: boolean): string` that returns `NUMBERING_REFERENCES.decimal` when `ordered === true` and `NUMBERING_REFERENCES.bullet` otherwise. The forward-compatible alpha/roman references are defined but unused in Phase 2 (Phase 3/4 will switch on a future AST sub-marker without changing this file).

    3. Create `src/generate/render-runs.ts`. Export `renderRun(run: TextRun): DocxTextRun | ExternalHyperlink`:
       - Build `new DocxTextRun({ text, bold?, italics?, underline?, strike?, superScript?, subScript?, size?, font?, color? })`. Map AST `italic` to docx `italics` (docx uses the plural form). For `fontSize` (AST in pt) pass directly to docx `size` in half-points: docx expects half-points so multiply by 2 (`size: Math.round(run.fontSize * 2)`).
       - When `run.equation === true`, set `font: { name: "Consolas" }` (docx accepts string or object; use the object form so `name` is queryable later) and do NOT also parse LaTeX — emit `run.text` verbatim per CONTEXT.md.
       - When `run.href` is present, wrap the resulting DocxTextRun in `new ExternalHyperlink({ link: run.href, children: [innerRun] })` and return the hyperlink. The inner run keeps the formatting; the `href` is consumed.
       - When `run.equation` AND `run.href` are both set, the hyperlink wraps the monospace run (precedence: equation styling first, hyperlink wraps).
       - Respect `exactOptionalPropertyTypes`: build the DocxTextRun options object conditionally — only include a key when the corresponding AST field is defined.

    4. Create `src/generate/render-table.ts`. Export `renderTable(block: TableBlock, allocator: NumberingInstanceAllocator): Table`:
       - Map AST `colSpan -> columnSpan`, `rowSpan -> rowSpan` on docx `TableCell`.
       - Cell `children` is the result of `cell.blocks.flatMap(b => renderBlock(b, allocator))` — recursive dispatch via render-block. Filter out cell children that are `Table` instances if needed (docx allows nested tables; pass through).
       - Wrap the whole thing in `new Table({ rows: ..., width: { size: 100, type: WidthType.PERCENTAGE } })`.
       - When `cell.header === true`, wrap each TextRun child in a bold style by flagging an option on the recursive call (Phase 2 simple approach: if header, set `bold: true` on each generated DocxTextRun inside this cell via a post-processing pass; if simpler, defer header-bold to a Phase 3 follow-up and surface only the gridSpan/vMerge attributes in Phase 2). Document the choice in a code comment.

    5. Create `src/generate/render-image.ts`. Export `renderImage(block: ImageBlock): Paragraph`:
       - Map `mimeType` to docx `type`: `image/jpeg|image/jpg -> "jpg"`, `image/png -> "png"`, `image/gif -> "gif"`, `image/bmp -> "bmp"`, `image/svg+xml -> "svg"`, otherwise default `"png"`.
       - Use `data: Buffer.from(block.data)` (Pitfall 8 — Buffer wrap is mandatory; docx typings narrow Uint8Array).
       - `transformation: { width: block.widthPt ?? 400, height: block.heightPt ?? 300 }`.
       - Return `new Paragraph({ children: [new ImageRun({ data, transformation, type })] })`.

    6. Create `src/generate/render-block.ts`. Export `renderBlock(block: Block, allocator: NumberingInstanceAllocator): (Paragraph | Table)[]`:
       ```
       switch (block.type) {
         case "heading":         return [Paragraph({ heading: HeadingLevel.HEADING_${level}, alignment, children: block.runs.map(renderRun) })]
         case "paragraph":       return [Paragraph({ alignment, indent: { left: block.indent }, children: block.runs.map(renderRun) })]
         case "list":            return block.items.map(item => Paragraph({ children: item.runs.map(renderRun), numbering: { reference: referenceFor(block.ordered), level: item.level, instance: allocatedInstanceForThisBlock } }))
         case "table":           return [renderTable(block, allocator)]
         case "image":           return [renderImage(block)]
         case "pageBreak":       return [Paragraph({ children: [new PageBreak()] })]
         case "horizontalRule":  return [Paragraph({ border: { bottom: { color: "auto", space: 1, style: BorderStyle.SINGLE, size: 6 } } })]
         default:                return assertNever(block);
       }
       ```
       For `list`: call `allocator.allocate(reference)` ONCE per list block (NOT per item) so all items of one list share one concrete instance — that is what makes that list its own restart-at-1 group. Distinct list blocks each get a distinct instance. Task 1's spike (`tests/helpers/_numbering-spike.ts`) is the empirical proof this produces distinct `<w:num>` entries.
       Map heading `level` via `const HEADING_BY_LEVEL = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, ...6: HeadingLevel.HEADING_6 } as const`.
       Map AST `alignment` via `const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED } as const`.
       `assertNever` is imported from `"../ast/index.js"`. The `default` branch MUST be present even though TypeScript proves it unreachable — this is the Phase 1 exhaustiveness discipline (Pitfall 7).

    7. Create `src/generate/docx-builder.ts`. Export `buildDocument(ast: DocumentAST): Document` and `generateDocx(ast: DocumentAST): Promise<Buffer>`:
       - Instantiate `const allocator = new NumberingInstanceAllocator()` — per-document, NOT module-level.
       - Walk pages in order; for each page flatten `page.blocks.flatMap(b => renderBlock(b, allocator))`. Between consecutive pages whose `pageNumber` differs, insert an explicit `new Paragraph({ children: [new PageBreak()] })` IF the previous page did not end with an explicit `pageBreak` block (this keeps `pages[]` semantically meaningful in the DOCX).
       - Construct `new Document({ creator, title, description: subject, keywords: keywords?.join(", "), numbering: NUMBERING_BANK_CONFIG, sections: [{ properties: {}, children: [...all blocks] }] })`. Only include metadata keys when defined (exactOptionalPropertyTypes).
       - Crucial: the `Document` constructor MUST NOT receive `PageContent.source` in any form. Verify by code inspection — no reference to `.source` exists in this file. (Source-blindness enforced by GEN-11 byte-equality test.)
       - `export async function generateDocx(ast: DocumentAST): Promise<Buffer> { const doc = buildDocument(ast); return Packer.toBuffer(doc); }`.

    8. Create `src/generate/index.ts` barrel:
       ```
       export { generateDocx } from "./docx-builder.js";
       ```

    9. **DO NOT modify `src/index.ts`.** That file is owned by plan 02-03 (single-writer per CONTEXT.md wave-sequencing addendum). Acceptance criteria below verify this plan does not touch `src/index.ts`.

    10. Create `src/generate/generate.test.ts` (style anchor: `src/ast/schema.test.ts`):
       - Import `goldenHeading`, `goldenLists`, `goldenTableSpans`, `goldenImage`, `goldenFull` from `"../../tests/fixtures/ast/*.js"`.
       - Import `inspectDocx` from `"../../tests/helpers/docx-inspect.js"`.
       - Import `{ generateDocx }` from `"./index.js"`.
       - Eleven `describe` blocks, one per GEN-01..GEN-11. (Full describe bodies omitted here for brevity — same as the previous revision of this plan: ZIP magic, headings, alignment, numbering bank (5 abstractNum + ≥3 distinct numId), table spans (gridSpan + vMerge), image (w:drawing + image rel), page break (w:br w:type=page), hyperlinks (w:hyperlink + resolvable r:id pointing at example.com), equation (rFonts ascii=Consolas), metadata (core.xml contains title/creator/subject/keywords), source-blindness (Buffer.compare === 0 when flipping PageContent.source).)

       Notes for regex-against-XML: this is normally an anti-pattern, but for shipped-DOCX inspection where we own both sides, substring assertions against `raw.docXml` (already extracted by jszip) are robust and explicit. The `fast-xml-parser` object form is available via `insp.document`/`insp.numbering` for tests that find regex unwieldy.
  </action>
  <verify>
    <automated>pnpm vitest run src/generate/generate.test.ts --reporter=dot &amp;&amp; pnpm typecheck &amp;&amp; pnpm build &amp;&amp; pnpm lint</automated>
  </verify>
  <acceptance_criteria>
    - `pnpm vitest run src/generate/generate.test.ts` exits 0 with all 11 describe blocks reporting passing tests (`grep -cE '^describe\(' src/generate/generate.test.ts` >= 11).
    - `pnpm typecheck` exits 0.
    - `pnpm build` exits 0. Note: `src/index.ts` still only re-exports the AST barrel at this point — public exposure of `generateDocx` is finalized by 02-03 in Wave 3.
    - `pnpm lint` exits 0 (no `any`, no `!`).
    - **`src/index.ts` is unchanged by this plan** — `grep -q "generate/index" src/index.ts` returns FALSE.
    - `package.json.dependencies['docx']` is present (installed in Task 1 step 1).
    - `src/generate/render-block.ts` calls `assertNever` in its default branch (`grep -q "return assertNever(block)" src/generate/render-block.ts`).
    - `src/generate/render-block.ts` imports `assertNever` from `../ast/index.js` (`grep -q "from \"../ast/index.js\"" src/generate/render-block.ts`).
    - `NUMBERING_BANK_CONFIG.config` has exactly 5 entries — literal `grep -c 'reference: "p2d-' src/generate/numbering-bank.ts` >= 5.
    - `NumberingInstanceAllocator` is instantiated INSIDE `buildDocument`, not at module scope (`grep -E '^const\s+\w+\s*=\s*new NumberingInstanceAllocator' src/generate/numbering-bank.ts | wc -l` returns 0; `grep -q "new NumberingInstanceAllocator" src/generate/docx-builder.ts`).
    - Source-blindness: the test described above passes (the verify command covers this).
    - Static check: no `.source` access in `src/generate/**` outside of comments (`grep -rn "\\.source" src/generate/ | grep -v ':\s*//'` returns no matches that reference `PageContent.source` access).
  </acceptance_criteria>
  <done>Build, typecheck, lint, all 11 generate test describes green. Source-blindness byte-equality test green. `src/index.ts` unchanged.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| consumer-supplied AST -> generateDocx | Untrusted AST (e.g., from Phase 4 LLM output) crosses into our serializer |
| ImageBlock.data (Uint8Array) -> docx ImageRun | Untrusted image bytes wrapped and embedded in DOCX |
| TextRun.href -> ExternalHyperlink Target | URL string forwarded into docx's hyperlink relationship |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-07 | T (Tampering — URL injection) | render-runs.ts ExternalHyperlink Target | mitigate | Zod's `TextRunSchema` already validates `href` as `z.url({ protocol: /^https?$/ })` (src/ast/schema.ts). Generator can trust the type because the AST is Zod-validated upstream (LLM path validates before mapping; deterministic path constructs hrefs from pdfjs link annotations which carry their own URI). |
| T-02-08 | D (DoS — huge image) | render-image.ts ImageRun data | accept | A consumer passing a 500 MB ImageBlock.data will OOM Node. Phase 2 does not impose a size cap; this is the consumer's responsibility. Documented in `generateDocx` JSDoc. |
| T-02-09 | I (Info disclosure — leaking source in DOCX) | docx-builder.ts | mitigate | GEN-11 byte-equality test enforces no branching on `PageContent.source`. Static check: `grep -rn "\\.source" src/generate/` returns no matches outside comments. |
| T-02-10 | S (Spoofing — hyperlink to javascript:) | TextRun.href | mitigate | Zod schema constraint `protocol: /^https?$/` rejects `javascript:`, `data:`, `file:` at AST construction. No generator-side recheck needed (validated upstream). |
| T-02-11 | T (Tampering — equation field escaping XML) | render-runs.ts equation path | mitigate | docx library serializes TextRun.text through its own XML escaper; we pass plain strings, never raw XML. Spot-check via a test that includes `<&>` in equation text and asserts `&lt;&amp;&gt;` appears in raw.docXml (deferred to Phase 3 if not covered by goldenFull — Phase 2 acceptable to skip if equation fixture text is alphanumeric). |
| T-02-12 | D (DoS — deeply nested table) | render-table.ts recursive renderBlock | accept | An AST with table cells containing tables containing tables can blow the call stack. Zod schema permits recursion; depth cap is a consumer concern in v1 (and Phase 4 LLM output is bounded by the LLM's output token limit). |
</threat_model>

<verification>
- `pnpm typecheck` green (both tsconfig and tsconfig.test).
- `pnpm build` green (internal `src/generate/index.ts` barrel compiles; public re-export added by 02-03).
- `pnpm lint` green (no `any`, no `!`).
- `pnpm vitest run src/generate/generate.test.ts` green with all 11 describe blocks.
- `pnpm publint` and `pnpm attw --pack` continue to pass.
- Source-blindness byte-equality assertion passes.
- `src/index.ts` is unchanged by this plan (single-writer is 02-03).
- numbering.instance behavior empirically confirmed in Task 1 spike.
</verification>

<success_criteria>
1. `generateDocx(goldenFull)` produces a Buffer whose unzipped contents satisfy all OOXML structural assertions for headings, alignment, numbering bank (5 abstractNum, >=3 distinct num), table spans (gridSpan + vMerge), images (drawing + relationship), page breaks, hyperlinks (with resolvable r:id), equations (Consolas font), and document metadata.
2. Generator is source-blind: flipping `PageContent.source` between `deterministic` and `llm` yields byte-identical output.
3. `src/generate/index.ts` exports `generateDocx`; the public `import { generateDocx } from "pdf-to-docx"` line is wired by 02-03 in Wave 3 (API-06 finalized there).
4. `assertNever` discipline preserved: adding a new Block variant in Phase 1 schema would fire a TS compile error in `render-block.ts`.
</success_criteria>

<output>
After completion, create `.planning/phases/02-extract-generate-parallel/02-02-SUMMARY.md` covering: files created, deps added, golden fixture inventory, numbering.instance spike output (the JSON line), test counts, byte size of representative DOCX outputs, and any deferred items (e.g., header-row bold detection).
</output>
