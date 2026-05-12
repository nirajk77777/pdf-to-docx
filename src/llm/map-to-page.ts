/**
 * Map Zod-validated LCD blocks (LlmBlock[]) to AST PageContent.
 *
 * 1:1 translator. The LCD schema (src/llm/schema.ts) was authored so each
 * variant maps to exactly one AST Block variant. The only translations are
 * kebab→camel for the singletons and lifting the flat LlmCell to a single-
 * paragraph AST TableCell. No parsing or validation here; LlmToolInput.parse
 * has already run in convertPage().
 *
 * Confidence is fixed at 0.85 per CONTEXT.md §"LLM-emitted PageContent shape".
 */
import type { Block, PageContent, TableCell } from "../ast/index.js";
import { assertNever } from "../ast/index.js";
import type { LlmBlockInput, LlmCellInput, LlmToolInput } from "./schema.js";

function mapCell(c: LlmCellInput): TableCell {
  const cell: TableCell = {
    blocks: [{ type: "paragraph", runs: c.runs }],
  };
  if (c.colSpan !== undefined) cell.colSpan = c.colSpan;
  if (c.rowSpan !== undefined) cell.rowSpan = c.rowSpan;
  return cell;
}

function mapBlock(b: LlmBlockInput): Block {
  switch (b.type) {
    case "heading":
      // LCD level is z.number().int().min(1).max(6) — narrow to the AST literal union.
      return {
        type: "heading",
        level: b.level as 1 | 2 | 3 | 4 | 5 | 6,
        runs: b.runs,
      };
    case "paragraph": {
      const out: Block = { type: "paragraph", runs: b.runs };
      if (b.alignment !== undefined) {
        (out as { alignment?: "left" | "center" | "right" }).alignment = b.alignment;
      }
      return out;
    }
    case "list":
      return {
        type: "list",
        ordered: b.listStyle !== "bullet",
        listStyle: b.listStyle,
        items: b.items.map((it) => ({ runs: it.runs, level: 0 })),
      };
    case "table":
      return {
        type: "table",
        rows: b.rows.map((r) => ({ cells: r.cells.map(mapCell) })),
      };
    case "image": {
      const out: Block = {
        type: "image",
        data: new Uint8Array(),
        mimeType: "image/png",
      };
      if (b.alt !== undefined) (out as { caption?: string }).caption = b.alt;
      return out;
    }
    case "page-break":
      return { type: "pageBreak" };
    case "horizontal-rule":
      return { type: "horizontalRule" };
    default:
      return assertNever(b);
  }
}

export function mapLlmBlocksToPageContent(
  blocks: LlmToolInput["blocks"],
  pageNumber: number,
): PageContent {
  return {
    pageNumber,
    blocks: blocks.map(mapBlock),
    source: "llm" as const,
    confidence: 0.85,
  };
}
