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
  ListStyleSchema,
  PageBreakBlockSchema,
  PageContentSchema,
  ParagraphBlockSchema,
  TableBlockSchema,
  TableCellSchema,
  TableRowSchema,
  TextRunSchema,
} from "./schema.js";

export type Alignment = z.infer<typeof AlignmentSchema>;
export type ListStyle = z.infer<typeof ListStyleSchema>;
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
