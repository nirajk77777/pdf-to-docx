import { z } from "zod";

export const AlignmentSchema = z.enum(["left", "center", "right", "justify"]);

export const ListStyleSchema = z.enum([
  "bullet",
  "decimal",
  "lowerAlpha",
  "lowerRoman",
  "upperRoman",
]);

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
  href: z.url({ protocol: /^https?$/ }).optional(),
});

export const HeadingBlockSchema = z.object({
  type: z.literal("heading"),
  level: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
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
  listStyle: ListStyleSchema.optional(),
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
  rows: {
    cells: {
      blocks: BlockInput[];
      colSpan?: number | undefined;
      rowSpan?: number | undefined;
      header?: boolean | undefined;
    }[];
  }[];
  caption?: string | undefined;
};

export const TableCellSchema: z.ZodType<{
  blocks: BlockInput[];
  colSpan?: number | undefined;
  rowSpan?: number | undefined;
  header?: boolean | undefined;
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

// Compile-time assertion: fails to compile if TableBlockSchema's inferred type diverges from TableBlockInput.
// This enforces that the manual TableBlockInput type stays in sync with the Zod schema.
true satisfies z.infer<typeof TableBlockSchema> extends TableBlockInput
  ? TableBlockInput extends z.infer<typeof TableBlockSchema>
    ? true
    : never
  : never;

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
