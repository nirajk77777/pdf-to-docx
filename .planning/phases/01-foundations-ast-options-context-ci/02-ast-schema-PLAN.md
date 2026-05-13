---
phase: 01-foundations-ast-options-context-ci
plan: 02
type: execute
wave: 2
depends_on: ["01"]
files_modified:
  - src/ast/types.ts
  - src/ast/schema.ts
  - src/ast/index.ts
  - src/ast/types.test.ts
  - src/ast/schema.test.ts
  - src/index.ts
autonomous: true
requirements:
  - AST-01
  - AST-02
  - AST-03
  - AST-04
must_haves:
  truths:
    - "Block, TextRun, PageContent, DocumentAST are exported from src/ast/ as TypeScript discriminated unions"
    - "Block is a discriminated union over the literal `type` field covering heading|paragraph|list|table|image|pageBreak|horizontalRule"
    - "TypeScript exhaustiveness check fires when a new Block variant is added to the union but not to a switch — proven by a compile-fail fixture"
    - "A single Zod v4 schema (in src/ast/schema.ts) mirrors the AST"
    - "TypeScript types in src/ast/types.ts are derived from the Zod schema via z.infer<typeof Schema> — single source of truth"
    - "z.toJSONSchema(BlockSchema) is callable and returns a JSON Schema object; the LCD-compliance transformation (no oneOf/anyOf/$ref/recursive cycles) lands in Phase 4 when the LLM tool-use schema is wired"
    - "src/index.ts re-exports the AST surface so consumers import from the package root"
  artifacts:
    - path: "src/ast/schema.ts"
      provides: "Zod v4 schemas for TextRun, Block, PageContent, DocumentAST, DocumentMetadata"
      contains: "z.object"
    - path: "src/ast/types.ts"
      provides: "TypeScript types derived via z.infer; assertNever exhaustiveness helper"
      contains: "z.infer"
    - path: "src/ast/index.ts"
      provides: "Barrel re-exporting types + schemas"
      min_lines: 5
    - path: "src/ast/schema.test.ts"
      provides: "Zod schema parses valid fixtures; rejects invalid ones; toJSONSchema is callable"
      contains: "describe"
    - path: "src/ast/types.test.ts"
      provides: "Type-level test using @ts-expect-error to prove exhaustiveness check fires"
      contains: "@ts-expect-error"
    - path: "src/index.ts"
      provides: "Public entrypoint re-exports the AST"
      contains: "from \"./ast/index.js\""
  key_links:
    - from: "src/ast/types.ts"
      to: "src/ast/schema.ts"
      via: "z.infer<typeof BlockSchema>"
      pattern: "z\\.infer"
    - from: "src/ast/schema.ts (BlockSchema)"
      to: "future LLM tool-use JSON Schema in Phase 4"
      via: "z.toJSONSchema()"
      pattern: "toJSONSchema"
    - from: "src/index.ts"
      to: "src/ast/index.ts"
      via: "barrel re-export"
      pattern: "export.*ast"
---

<objective>
Freeze the shared semantic AST that every downstream module depends on: `Block`, `TextRun`, `PageContent`, `DocumentAST`, `DocumentMetadata`. The schema is defined ONCE in Zod v4 and TypeScript types are derived from it via `z.infer`. This satisfies AST-01 through AST-04.

Purpose: This AST is the only contract between the extract/deterministic/LLM/generate pipelines. If its shape changes after this phase, the entire downstream graph churns. Lock it now, exactly to the shapes in plan.md (lines 114-138), augmented with the AST-01/AST-02 fields in REQUIREMENTS.md.

Output: A typed, runtime-validated, JSON-Schema-emittable AST module under `src/ast/` re-exported from `src/index.ts`. LCD-compliant JSON Schema emission for the LLM path is intentionally deferred to Phase 4 (where the tool-use plumbing lives); Phase 1 only asserts that `z.toJSONSchema` is callable on the schema.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/REQUIREMENTS.md
@./CLAUDE.md
@plan.md
</context>

<interfaces>
<!-- Exact AST shapes the executor must implement, copied verbatim from plan.md lines 117-138 and refined by REQUIREMENTS.md AST-01..03. -->

From plan.md (lines 117-138), the AST shape is:

```ts
type Block =
  | { type: "heading"; level: 1..6; runs: TextRun[]; alignment? }
  | { type: "paragraph"; runs: TextRun[]; alignment?; indent? }
  | { type: "list"; ordered: boolean; items: { runs: TextRun[]; level: number }[] }
  | { type: "table"; rows: { cells: { blocks: Block[]; colSpan?; rowSpan?; header? }[] }[]; caption? }
  | { type: "image"; data: Buffer; mimeType: string; widthPt?; heightPt?; caption? }
  | { type: "pageBreak" } | { type: "horizontalRule" };

type TextRun = {
  text: string;
  bold?; italic?; underline?; strike?; superscript?; subscript?;
  fontSize?; fontFamily?; color?; equation?: boolean;
};

type PageContent = {
  pageNumber: number;
  blocks: Block[];
  source: "deterministic" | "llm";
  confidence: number;  // 0..1
  notes?: string[];
};
```

From REQUIREMENTS.md AST-02, `TextRun` also includes `href` (hyperlink) — not in plan.md's quick sketch but required for DET-08 + GEN-08. Add it.

From REQUIREMENTS.md AST-03, `DocumentAST` is `{ pages, metadata }`. `DocumentMetadata` shape comes from EXT-05: `{ title?, author?, subject?, keywords?, creator? }` (all optional strings, plus a `keywords?: string[]` since PDF keywords are conventionally comma-separated).

`alignment` values: `"left" | "center" | "right" | "justify"`.
</interfaces>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Define the Zod v4 schema as the single source of truth</name>
  <files>src/ast/schema.ts, src/ast/schema.test.ts</files>
  <read_first>
    - plan.md (lines 114-140 — the Shared AST section)
    - .planning/REQUIREMENTS.md (AST-01, AST-02, AST-03, AST-04 lines 16-19)
    - ./CLAUDE.md (the Zod entry in the Supporting Libraries table — explains why one Zod schema + z.toJSONSchema is the pattern)
    - package.json (confirm zod ^4.4.0 is installed)
  </read_first>
  <behavior>
    - Test 1: A valid heading block parses successfully: `{ type: "heading", level: 2, runs: [{ text: "Hello", bold: true }] }`
    - Test 2: A heading with level 7 is rejected (level must be 1..6)
    - Test 3: A valid paragraph with alignment "center" and indent 1 parses
    - Test 4: A valid ordered list parses: `{ type: "list", ordered: true, items: [{ runs: [{ text: "one" }], level: 0 }] }`
    - Test 5: A valid table with colSpan/rowSpan parses (and table cells can contain nested blocks — recursion works)
    - Test 6: A valid image with a Buffer data field parses
    - Test 7: A pageBreak block parses with no other fields
    - Test 8: An invalid `type: "unknown"` discriminator is rejected
    - Test 9: A TextRun with `href: "https://example.com"` parses (AST-02 hyperlink requirement)
    - Test 10: A TextRun with all formatting flags (bold, italic, underline, strike, superscript, subscript, equation) parses
    - Test 11: A valid PageContent with `source: "deterministic"` and `confidence: 0.95` parses; `confidence: 1.5` is rejected
    - Test 12: A valid DocumentAST with metadata { title: "x", keywords: ["a","b"] } parses
    - Test 13: `z.toJSONSchema(BlockSchema)` is callable and returns a non-null object. (LCD-compliance — no oneOf/anyOf/$ref/recursive cycles — is a Phase 4 concern that lands when the LLM tool-use schema is wired. Phase 1 only asserts callability + a non-null return.)
  </behavior>
  <action>
Create `src/ast/schema.ts` with the following exact structure. The discriminated union uses `z.discriminatedUnion("type", [...])` so every Block variant is a flat `z.object({ type: z.literal("..."), ...fields })`. For the recursive Table case (cells contain Block[]), use `z.lazy(() => z.array(BlockSchema))` ONLY inside `TableCellSchema.blocks` — that is the canonical Zod 4 recursive pattern that still lets `z.discriminatedUnion` see each Block variant as a `z.ZodObject` for static discriminator inference.

**Important Zod 4 typing constraints (read carefully — these are why the schema is written the way it is):**
- `z.discriminatedUnion` requires each member to be a `z.ZodObject` so the discriminator literal can be inferred. Do NOT annotate any union member (including `TableBlockSchema`) with `z.ZodType<...>` — that erases the `ZodObject` shape and the union will fail at construction time.
- Only the top-level `BlockSchema` carries the `z.ZodType<BlockInput>` annotation. That annotation terminates TS inference for the recursive `z.lazy(() => z.array(BlockSchema))` reference inside `TableCellSchema.blocks`.
- `TableCellSchema` keeps its `z.ZodType<...>` annotation because its `blocks` field is the lazy site; the annotation gives TS a concrete shape to bind to.
- Use `z.url()` (Zod 4 top-level URL schema) for the `href` field, NOT `z.string().url()` (deprecated in Zod 4).

```ts
import { z } from "zod";

export const AlignmentSchema = z.enum(["left", "center", "right", "justify"]);

export const TextRunSchema = z.object({
  text: z.string(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  strike: z.boolean().optional(),
  superscript: z.boolean().optional(),
  subscript: z.boolean().optional(),
  fontSize: z.number().positive().optional(),
  fontFamily: z.string().optional(),
  color: z.string().optional(),
  equation: z.boolean().optional(),
  href: z.url().optional(),
});

export const HeadingBlockSchema = z.object({
  type: z.literal("heading"),
  level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]),
  runs: z.array(TextRunSchema),
  alignment: AlignmentSchema.optional(),
});

export const ParagraphBlockSchema = z.object({
  type: z.literal("paragraph"),
  runs: z.array(TextRunSchema),
  alignment: AlignmentSchema.optional(),
  indent: z.number().int().nonnegative().optional(),
});

export const ListItemSchema = z.object({
  runs: z.array(TextRunSchema),
  level: z.number().int().nonnegative(),
});

export const ListBlockSchema = z.object({
  type: z.literal("list"),
  ordered: z.boolean(),
  items: z.array(ListItemSchema),
});

// Image: `data` is Buffer at runtime. Zod cannot reflect Node Buffer directly into JSON Schema cleanly,
// so we model it as `z.instanceof(Uint8Array)` (Buffer extends Uint8Array). For LLM tool-use JSON Schema,
// the LLM path produces images via separate channels (it returns a reference, not the bytes), but the
// in-memory AST always has the bytes. JSON Schema emission for the image variant intentionally degrades
// to a base64 string representation — that's a Phase 4 LCD-transformer concern.
export const ImageBlockSchema = z.object({
  type: z.literal("image"),
  data: z.instanceof(Uint8Array),
  mimeType: z.string(),
  widthPt: z.number().positive().optional(),
  heightPt: z.number().positive().optional(),
  caption: z.string().optional(),
});

export const PageBreakBlockSchema = z.object({
  type: z.literal("pageBreak"),
});

export const HorizontalRuleBlockSchema = z.object({
  type: z.literal("horizontalRule"),
});

// Table is recursive: a cell contains Block[]. Use `z.lazy` to break the cycle, but ONLY at the cell.blocks
// site — NOT at the union-member level. TableBlockSchema must remain a `z.ZodObject` so it can participate
// in `z.discriminatedUnion("type", [...])` (which requires ZodObject members for static discriminator
// inference). Annotating TableBlockSchema as `z.ZodType<TableBlockInput>` would erase the ZodObject shape
// and break the union at construction time — do not add that annotation.

type BlockInput =
  | z.infer<typeof HeadingBlockSchema>
  | z.infer<typeof ParagraphBlockSchema>
  | z.infer<typeof ListBlockSchema>
  | z.infer<typeof ImageBlockSchema>
  | z.infer<typeof PageBreakBlockSchema>
  | z.infer<typeof HorizontalRuleBlockSchema>
  | TableBlockInput;

type TableBlockInput = {
  type: "table";
  rows: { cells: { blocks: BlockInput[]; colSpan?: number; rowSpan?: number; header?: boolean }[] }[];
  caption?: string;
};

export const TableCellSchema: z.ZodType<{
  blocks: BlockInput[];
  colSpan?: number;
  rowSpan?: number;
  header?: boolean;
}> = z.object({
  blocks: z.lazy(() => z.array(BlockSchema)),
  colSpan: z.number().int().positive().optional(),
  rowSpan: z.number().int().positive().optional(),
  header: z.boolean().optional(),
});

export const TableRowSchema = z.object({
  cells: z.array(TableCellSchema),
});

// NOTE: TableBlockSchema is intentionally NOT annotated with z.ZodType<TableBlockInput>.
// z.discriminatedUnion requires ZodObject members for static discriminator inference; a ZodType
// annotation erases the ZodObject shape and the union construction would fail. The recursion is
// already broken at TableCellSchema.blocks via z.lazy, which is all Zod needs.
export const TableBlockSchema = z.object({
  type: z.literal("table"),
  rows: z.array(TableRowSchema),
  caption: z.string().optional(),
});

export const BlockSchema: z.ZodType<BlockInput> = z.discriminatedUnion("type", [
  HeadingBlockSchema,
  ParagraphBlockSchema,
  ListBlockSchema,
  TableBlockSchema,
  ImageBlockSchema,
  PageBreakBlockSchema,
  HorizontalRuleBlockSchema,
]);

export const PageContentSchema = z.object({
  pageNumber: z.number().int().positive(),
  blocks: z.array(BlockSchema),
  source: z.enum(["deterministic", "llm"]),
  confidence: z.number().min(0).max(1),
  notes: z.array(z.string()).optional(),
});

export const DocumentMetadataSchema = z.object({
  title: z.string().optional(),
  author: z.string().optional(),
  subject: z.string().optional(),
  keywords: z.array(z.string()).optional(),
  creator: z.string().optional(),
});

export const DocumentASTSchema = z.object({
  pages: z.array(PageContentSchema),
  metadata: DocumentMetadataSchema,
});
```

Important notes:
- `z.discriminatedUnion("type", [...])` over `z.union([...])` for the Block union — the former gives cleaner JSON Schema output and faster runtime parsing, AND its members must be `z.ZodObject` (annotating any member with `z.ZodType<...>` breaks discriminator inference and the union throws at construction).
- The deliberate `z.union` use is in `HeadingBlockSchema.level` — a union of `z.literal(1)`..`z.literal(6)`. This is correct: `z.literal` union encodes a numeric enum cleanly into JSON Schema.
- `z.instanceof(Uint8Array)` for image data because Buffer extends Uint8Array in Node; Zod parses Buffers correctly through this. The LCD JSON Schema for the LLM path (Phase 4) will substitute a base64 string representation — that's a Phase 4 concern, not Phase 1.
- The Table forward-declaration via `BlockInput`/`TableBlockInput` plus `z.lazy(() => z.array(BlockSchema))` is the canonical Zod recursive-AST pattern. `BlockSchema` carries the `z.ZodType<BlockInput>` annotation to terminate TS inference at the recursion boundary. `TableCellSchema` carries a structural `z.ZodType<...>` because its `blocks` field is the lazy site. NO other schema gets a `z.ZodType` annotation.
- Use `z.url()` (Zod 4 top-level) for `href`, NOT `z.string().url()` (deprecated in Zod 4).
- The Phase 1 test for `z.toJSONSchema` only asserts callability. The full LCD transformation (no oneOf/anyOf/$ref/recursive cycles) lands in Phase 4 when the LLM tool-use schema plumbing is wired.

Create `src/ast/schema.test.ts` covering all 13 behaviors above. Use these exact fixtures:

```ts
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  BlockSchema,
  DocumentASTSchema,
  PageContentSchema,
  TextRunSchema,
} from "./schema.js";

describe("TextRunSchema", () => {
  it("accepts a plain text run", () => {
    expect(TextRunSchema.parse({ text: "hello" })).toEqual({ text: "hello" });
  });
  it("accepts all formatting flags including href", () => {
    const run = {
      text: "x",
      bold: true, italic: true, underline: true, strike: true,
      superscript: true, subscript: true, equation: true,
      href: "https://example.com",
    };
    expect(TextRunSchema.parse(run)).toEqual(run);
  });
});

describe("BlockSchema (discriminated union)", () => {
  it("parses a heading", () => {
    const b = { type: "heading", level: 2, runs: [{ text: "Hi", bold: true }] };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("rejects heading level 7", () => {
    expect(() => BlockSchema.parse({ type: "heading", level: 7, runs: [] })).toThrow();
  });
  it("parses a paragraph with alignment and indent", () => {
    const b = { type: "paragraph", runs: [{ text: "x" }], alignment: "center", indent: 1 };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses an ordered list", () => {
    const b = {
      type: "list",
      ordered: true,
      items: [{ runs: [{ text: "one" }], level: 0 }],
    };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses a table with nested blocks and span", () => {
    const b = {
      type: "table",
      rows: [{
        cells: [{
          blocks: [{ type: "paragraph", runs: [{ text: "cell" }] }],
          colSpan: 2, rowSpan: 1, header: true,
        }],
      }],
    };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses an image with Buffer-like data", () => {
    const b = { type: "image", data: new Uint8Array([1, 2, 3]), mimeType: "image/png" };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses a pageBreak", () => {
    expect(BlockSchema.parse({ type: "pageBreak" })).toEqual({ type: "pageBreak" });
  });
  it("parses a horizontalRule", () => {
    expect(BlockSchema.parse({ type: "horizontalRule" })).toEqual({ type: "horizontalRule" });
  });
  it("rejects an unknown type discriminator", () => {
    expect(() => BlockSchema.parse({ type: "unknown" })).toThrow();
  });
});

describe("PageContentSchema", () => {
  it("accepts a valid page content", () => {
    const p = {
      pageNumber: 1,
      blocks: [{ type: "paragraph", runs: [{ text: "hi" }] }],
      source: "deterministic" as const,
      confidence: 0.95,
    };
    expect(PageContentSchema.parse(p)).toEqual(p);
  });
  it("rejects confidence > 1", () => {
    expect(() =>
      PageContentSchema.parse({
        pageNumber: 1, blocks: [], source: "llm", confidence: 1.5,
      })
    ).toThrow();
  });
});

describe("DocumentASTSchema", () => {
  it("accepts pages + metadata", () => {
    const doc = {
      pages: [],
      metadata: { title: "T", keywords: ["a", "b"] },
    };
    expect(DocumentASTSchema.parse(doc)).toEqual(doc);
  });
});

describe("z.toJSONSchema(BlockSchema) — callability (LCD transformation deferred to Phase 4)", () => {
  it("is callable and returns a non-null object", () => {
    // Phase 1 asserts callability only. Phase 4 will add an LCD transformer that strips
    // oneOf/anyOf/$ref/recursive cycles so the schema is acceptable to the LLM tool-use APIs.
    const schema = z.toJSONSchema(BlockSchema);
    expect(schema).toBeTruthy();
    expect(typeof schema).toBe("object");
    expect(schema).not.toBeNull();
  });
});
```

Run `pnpm test`. ALL 13+ tests must pass. If `z.toJSONSchema` is unavailable on the installed zod version, the package is wrong — re-verify `zod` is `^4.4.0` in package.json (z.toJSONSchema landed in Zod 4).
  </action>
  <verify>
    <automated>pnpm test -- src/ast/schema.test.ts</automated>
  </verify>
  <acceptance_criteria>
    - `src/ast/schema.ts` and `src/ast/schema.test.ts` exist
    - `grep -q 'z.discriminatedUnion("type"' src/ast/schema.ts` exits 0
    - `grep -q 'z.literal("heading")' src/ast/schema.ts` exits 0
    - `grep -q 'z.literal("paragraph")' src/ast/schema.ts` exits 0
    - `grep -q 'z.literal("list")' src/ast/schema.ts` exits 0
    - `grep -q 'z.literal("table")' src/ast/schema.ts` exits 0
    - `grep -q 'z.literal("image")' src/ast/schema.ts` exits 0
    - `grep -q 'z.literal("pageBreak")' src/ast/schema.ts` exits 0
    - `grep -q 'z.literal("horizontalRule")' src/ast/schema.ts` exits 0
    - `grep -q 'href: z.url()' src/ast/schema.ts` exits 0 (Zod 4 z.url, not deprecated z.string().url() — AST-02)
    - `! grep -q 'z.string().url()' src/ast/schema.ts` (deprecated API absent)
    - `grep -q 'z.lazy' src/ast/schema.ts` exits 0 (recursive table at TableCellSchema.blocks)
    - `! grep -q 'TableBlockSchema:\s*z.ZodType' src/ast/schema.ts` (TableBlockSchema must NOT have a z.ZodType annotation — that breaks z.discriminatedUnion member inference)
    - `grep -q 'BlockSchema:\s*z.ZodType<BlockInput>' src/ast/schema.ts` exits 0 (top-level annotation only)
    - Block discriminator union members are flat z.objects — verified by `grep -c '^export const \w*BlockSchema = z.object' src/ast/schema.ts` >= 6 (Heading, Paragraph, List, Image, PageBreak, HorizontalRule, Table)
    - `grep -c '^export const ' src/ast/schema.ts` shows >= 12 (TextRun, Alignment, Heading, Paragraph, ListItem, List, Image, PageBreak, HorizontalRule, TableCell, TableRow, Table, Block, PageContent, DocumentMetadata, DocumentAST)
    - `pnpm test -- src/ast/schema.test.ts` exits 0 with all tests passing
  </acceptance_criteria>
  <done>Zod v4 schema for the full AST exists, all variants parse round-trip, invalid inputs are rejected, `z.toJSONSchema` is callable and returns an object (LCD transformation deferred to Phase 4), and the schema file is the single source of truth. `TableBlockSchema` is a plain `z.ZodObject` (no `z.ZodType<...>` annotation) so the discriminated union constructs without error.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Derive TypeScript types from the schema and prove exhaustiveness</name>
  <files>src/ast/types.ts, src/ast/types.test.ts, src/ast/index.ts, src/index.ts</files>
  <read_first>
    - src/ast/schema.ts (Task 1)
    - .planning/REQUIREMENTS.md (AST-01: discriminated union with exhaustiveness)
    - .planning/ROADMAP.md (Phase 1 Success Criteria #1)
  </read_first>
  <behavior>
    - Test 1: An `assertNever` exhaustiveness helper exists and forces a type error when a switch fails to cover a variant
    - Test 2: `Block`, `TextRun`, `PageContent`, `DocumentAST`, `DocumentMetadata`, `Alignment` are all exported from `src/ast/index.ts`
    - Test 3 (compile-fail fixture): An incomplete switch over `Block.type` triggers a `@ts-expect-error` — proving exhaustiveness fires on missing variants
    - Test 4: Same surface is re-exported from `src/index.ts` (consumers `import { Block } from "pdf-to-docx"`)
  </behavior>
  <action>
Create `src/ast/types.ts` deriving all types from the Zod schemas via `z.infer`. This is the AST-04 contract: schema is the source, types follow.

```ts
import type { z } from "zod";
import type {
  AlignmentSchema,
  BlockSchema,
  DocumentASTSchema,
  DocumentMetadataSchema,
  HeadingBlockSchema,
  HorizontalRuleBlockSchema,
  ImageBlockSchema,
  ListBlockSchema,
  ListItemSchema,
  PageBreakBlockSchema,
  PageContentSchema,
  ParagraphBlockSchema,
  TableBlockSchema,
  TableCellSchema,
  TableRowSchema,
  TextRunSchema,
} from "./schema.js";

export type Alignment = z.infer<typeof AlignmentSchema>;
export type TextRun = z.infer<typeof TextRunSchema>;
export type HeadingBlock = z.infer<typeof HeadingBlockSchema>;
export type ParagraphBlock = z.infer<typeof ParagraphBlockSchema>;
export type ListItem = z.infer<typeof ListItemSchema>;
export type ListBlock = z.infer<typeof ListBlockSchema>;
export type ImageBlock = z.infer<typeof ImageBlockSchema>;
export type PageBreakBlock = z.infer<typeof PageBreakBlockSchema>;
export type HorizontalRuleBlock = z.infer<typeof HorizontalRuleBlockSchema>;
export type TableCell = z.infer<typeof TableCellSchema>;
export type TableRow = z.infer<typeof TableRowSchema>;
export type TableBlock = z.infer<typeof TableBlockSchema>;
export type Block = z.infer<typeof BlockSchema>;
export type PageContent = z.infer<typeof PageContentSchema>;
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>;
export type DocumentAST = z.infer<typeof DocumentASTSchema>;

/**
 * Exhaustiveness helper. Place in the `default` branch of a switch over Block["type"]
 * (or any other discriminated union) to make TypeScript fail at compile time if a new
 * variant is added and a consumer forgets to handle it.
 *
 * Example:
 *   function renderBlock(b: Block) {
 *     switch (b.type) {
 *       case "heading":         return ...;
 *       case "paragraph":       return ...;
 *       case "list":            return ...;
 *       case "table":           return ...;
 *       case "image":           return ...;
 *       case "pageBreak":       return ...;
 *       case "horizontalRule":  return ...;
 *       default:                return assertNever(b);
 *     }
 *   }
 */
export function assertNever(value: never): never {
  throw new Error(`Unhandled discriminated union variant: ${JSON.stringify(value)}`);
}
```

Create `src/ast/index.ts` as a barrel:

```ts
export * from "./schema.js";
export type {
  Alignment,
  Block,
  DocumentAST,
  DocumentMetadata,
  HeadingBlock,
  HorizontalRuleBlock,
  ImageBlock,
  ListBlock,
  ListItem,
  PageBreakBlock,
  PageContent,
  ParagraphBlock,
  TableBlock,
  TableCell,
  TableRow,
  TextRun,
} from "./types.js";
export { assertNever } from "./types.js";
```

Update `src/index.ts` (currently `export {};`) to:

```ts
// Public library entrypoint for pdf-to-docx.
// Phase 1 ships the shared AST contract.
// Downstream phases append: extract, triage, deterministic, llm, validate, generate, convert.

export * from "./ast/index.js";
```

Create `src/ast/types.test.ts` with the exhaustiveness proof. This file is a TYPE TEST — its job is to make `tsc --noEmit` fail if exhaustiveness regresses. Use `@ts-expect-error` to invert the polarity:

```ts
import { describe, expect, it } from "vitest";
import { assertNever, type Block } from "./index.js";

describe("AST exhaustiveness (compile-time)", () => {
  it("assertNever throws at runtime", () => {
    expect(() => assertNever({} as never)).toThrow();
  });

  it("a complete switch over Block.type compiles", () => {
    function render(b: Block): string {
      switch (b.type) {
        case "heading":        return "h";
        case "paragraph":      return "p";
        case "list":           return "l";
        case "table":          return "t";
        case "image":          return "i";
        case "pageBreak":      return "pb";
        case "horizontalRule": return "hr";
        default:               return assertNever(b);
      }
    }
    expect(render({ type: "pageBreak" })).toBe("pb");
  });

  it("an INCOMPLETE switch is a type error (@ts-expect-error proves the check fires)", () => {
    function renderIncomplete(b: Block): string {
      switch (b.type) {
        case "heading":   return "h";
        case "paragraph": return "p";
        // Missing: list, table, image, pageBreak, horizontalRule.
        // assertNever rejects the remaining union — this LINE must be a type error:
        // @ts-expect-error -- incomplete switch on Block discriminant; remaining variants are not `never`.
        default:          return assertNever(b);
      }
    }
    expect(renderIncomplete({ type: "heading", level: 1, runs: [] })).toBe("h");
  });
});
```

The `@ts-expect-error` comment is the load-bearing line: if a future developer accidentally narrows `Block` to never (e.g., by handling every variant), TypeScript will flag the now-unused `@ts-expect-error`, alerting them. Conversely, if `assertNever`'s `never` parameter slackens, the missing-variant case will compile without error and `@ts-expect-error` will also fire as unused — both directions are guarded.

Run `pnpm typecheck` then `pnpm test`. Both must pass. The `@ts-expect-error` MUST be required (if `tsc` reports it as "unused @ts-expect-error", the exhaustiveness check has regressed and the task is not done).
  </action>
  <verify>
    <automated>pnpm typecheck && pnpm test -- src/ast/types.test.ts && pnpm build</automated>
  </verify>
  <acceptance_criteria>
    - `src/ast/types.ts`, `src/ast/types.test.ts`, `src/ast/index.ts` exist
    - `grep -c 'z.infer' src/ast/types.ts` >= 16 (one per exported type)
    - `grep -q 'export function assertNever' src/ast/types.ts` exits 0
    - `grep -q "export \* from \"./ast/index.js\"" src/index.ts` exits 0
    - `grep -q '@ts-expect-error' src/ast/types.test.ts` exits 0
    - `pnpm typecheck` exits 0 (no type errors, no unused `@ts-expect-error`)
    - `pnpm test` exits 0 (all AST tests + smoke test green)
    - `pnpm build` exits 0 and `dist/index.d.ts` exports `Block`: `grep -q 'Block' dist/index.d.ts` exits 0
    - `pnpm build` produces a `dist/index.d.cts` that also exports `Block`: `grep -q 'Block' dist/index.d.cts` exits 0
  </acceptance_criteria>
  <done>Types are derived from the Zod schema (single source of truth), `assertNever` enforces exhaustiveness, the compile-fail fixture proves exhaustiveness fires, and the package builds with the AST exported in both ESM and CJS type declarations.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| LLM response → AST | Untrusted JSON from a vision LLM crosses into our type system in Phase 4 — Zod parses it before trust |
| Library consumer → AST construction | Programmatic consumers may hand-build ASTs and pass them to `generateDocx` in Phase 2 |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-01-06 | Tampering | LLM-supplied AST (future Phase 4 consumer) | mitigate | Schema is `z.discriminatedUnion` over `type` — Zod runtime-validates every variant; unknown variants are rejected. Phase 4 will `BlockSchema.parse(...)` on every tool response |
| T-01-07 | Information Disclosure | `href` accepts arbitrary URL strings | mitigate | `z.url()` rejects non-URL hyperlinks at the schema level — XSS via `javascript:` URLs is filtered before reaching the docx generator. Note: `z.url()` permits `http(s):` and other schemes; the generator (Phase 2) will additionally restrict to `http(s):` schemes |
| T-01-08 | Tampering | Image `data` field | accept | We accept Uint8Array bytes blindly — the docx library will reject malformed PNG/JPEG when embedding. PDF image extraction is trusted (our own pdfjs path). LLM-supplied images are out of scope for v1 (LLM returns text only, no embedded images) |
</threat_model>

<verification>
- `pnpm typecheck` passes with no errors and no "unused @ts-expect-error" warnings
- `pnpm test` runs all AST tests green
- `pnpm build` produces dist/index.js, dist/index.cjs, dist/index.d.ts, dist/index.d.cts each exporting `Block`, `TextRun`, `PageContent`, `DocumentAST`
- `pnpm publint && pnpm attw --pack` continue to pass (regression check from Plan 01)
</verification>

<success_criteria>
1. AST-01: `Block` discriminated union covers heading/paragraph/list/table/image/pageBreak/horizontalRule with the exact fields from plan.md + REQUIREMENTS.md.
2. AST-02: `TextRun` includes text/bold/italic/underline/strike/superscript/subscript/fontSize/fontFamily/color/equation/href.
3. AST-03: `PageContent { pageNumber, blocks, source, confidence, notes? }` and `DocumentAST { pages, metadata }` exported.
4. AST-04: A SINGLE Zod schema in `src/ast/schema.ts` is the source of truth; TypeScript types are derived via `z.infer`; `z.toJSONSchema` is callable (Phase 4 will add the LCD transformer that produces LLM tool schemas).
5. TypeScript exhaustiveness fires when a new Block variant is added — proven by the `@ts-expect-error` fixture.
6. Public surface is re-exported from `src/index.ts` so consumers `import { Block, BlockSchema } from "pdf-to-docx"`.
</success_criteria>

<output>
After completion, create `.planning/phases/01-foundations-ast-options-context-ci/01-02-SUMMARY.md` covering:
- Exact Block variants and TextRun fields shipped (with file:line refs)
- The exhaustiveness proof pattern (assertNever + @ts-expect-error fixture) — note this as the pattern downstream code must follow when consuming Block
- z.toJSONSchema output shape (paste a 20-line excerpt of the emitted JSON Schema for BlockSchema so Phase 4's LCD transformer has a concrete starting point)
- Public exports list from `src/index.ts` (run `grep '^export' dist/index.d.ts`)
- Note the deliberate typing pattern: only `BlockSchema` and `TableCellSchema` carry `z.ZodType<...>` annotations; `TableBlockSchema` does NOT (so it remains a `ZodObject` member of the discriminated union).
</output>
