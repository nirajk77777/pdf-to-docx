// Discriminated-union dispatch over Block.type — the structural core of the
// generator. Every Block variant produces 0..n top-level Paragraph|Table
// nodes for the section's `children` array.
//
// The `default` branch calls `assertNever` (Pitfall 7 — exhaustiveness
// discipline). Removing a Block case from the AST schema must produce a TS
// compile error here.

import {
  AlignmentType,
  BorderStyle,
  type Paragraph as DocxParagraph,
  type Table as DocxTable,
  HeadingLevel,
  type IParagraphOptions,
  PageBreak,
  Paragraph,
} from "docx";
import type {
  Alignment as ASTAlignment,
  Block,
  HeadingBlock,
  ListBlock,
  ParagraphBlock,
} from "../ast/index.js";
import { assertNever } from "../ast/index.js";
import { type NumberingInstanceAllocator, referenceFor } from "./numbering-bank.js";
import { renderImage } from "./render-image.js";
import { renderRun } from "./render-runs.js";
import { renderTable } from "./render-table.js";

const HEADING_BY_LEVEL: Record<
  1 | 2 | 3 | 4 | 5 | 6,
  (typeof HeadingLevel)[keyof typeof HeadingLevel]
> = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
  5: HeadingLevel.HEADING_5,
  6: HeadingLevel.HEADING_6,
};

const ALIGN: Record<ASTAlignment, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};

function renderHeading(block: HeadingBlock): DocxParagraph {
  const opts: Record<string, unknown> = {
    heading: HEADING_BY_LEVEL[block.level],
    children: block.runs.map(renderRun),
  };
  if (block.alignment !== undefined) opts.alignment = ALIGN[block.alignment];
  return new Paragraph(opts as IParagraphOptions);
}

function renderParagraph(block: ParagraphBlock): DocxParagraph {
  const opts: Record<string, unknown> = { children: block.runs.map(renderRun) };
  if (block.alignment !== undefined) opts.alignment = ALIGN[block.alignment];
  if (block.indent !== undefined) opts.indent = { left: block.indent };
  return new Paragraph(opts as IParagraphOptions);
}

function renderList(block: ListBlock, allocator: NumberingInstanceAllocator): DocxParagraph[] {
  const reference = referenceFor(block.ordered);
  // ONE allocation per list block — all items share the instance so they
  // restart-at-1 together within the block. Distinct list blocks get
  // distinct <w:num> entries (RESEARCH.md Pattern 4, confirmed by spike).
  const instance = allocator.allocate(reference);
  return block.items.map(
    (item) =>
      new Paragraph({
        children: item.runs.map(renderRun),
        numbering: { reference, level: item.level, instance },
      }),
  );
}

export function renderBlock(
  block: Block,
  allocator: NumberingInstanceAllocator,
): (DocxParagraph | DocxTable)[] {
  switch (block.type) {
    case "heading":
      return [renderHeading(block)];
    case "paragraph":
      return [renderParagraph(block)];
    case "list":
      return renderList(block, allocator);
    case "table":
      return [renderTable(block, allocator)];
    case "image":
      return [renderImage(block)];
    case "pageBreak":
      return [new Paragraph({ children: [new PageBreak()] })];
    case "horizontalRule":
      return [
        new Paragraph({
          border: {
            bottom: { color: "auto", space: 1, style: BorderStyle.SINGLE, size: 6 },
          },
        }),
      ];
    default:
      return assertNever(block);
  }
}
