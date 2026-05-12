// AST TableBlock -> docx Table.
//
// AST `colSpan` -> docx `columnSpan`, AST `rowSpan` -> docx `rowSpan`.
// Cell children are flattened from recursive render-block dispatch.
// Header-row bold detection (Phase 3 follow-up) is deferred — Phase 2 surfaces
// only the gridSpan / vMerge attributes that the GEN-05 acceptance criteria
// require. See "deferred items" in 02-02-SUMMARY.md.

import { Table, TableCell, TableRow, WidthType } from "docx";
import type { TableBlock } from "../ast/index.js";
import type { NumberingInstanceAllocator } from "./numbering-bank.js";
import { renderBlock } from "./render-block.js";

export function renderTable(block: TableBlock, allocator: NumberingInstanceAllocator): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: block.rows.map(
      (row) =>
        new TableRow({
          children: row.cells.map((cell) => {
            const children = cell.blocks.flatMap((b) => renderBlock(b, allocator));
            const cellOpts: Record<string, unknown> = { children };
            if (cell.colSpan !== undefined) cellOpts.columnSpan = cell.colSpan;
            if (cell.rowSpan !== undefined) cellOpts.rowSpan = cell.rowSpan;
            return new TableCell(cellOpts as ConstructorParameters<typeof TableCell>[0]);
          }),
        }),
    ),
  });
}
