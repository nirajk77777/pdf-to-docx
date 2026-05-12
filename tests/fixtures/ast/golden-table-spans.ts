import type { DocumentAST } from "../../../src/ast/index.js";

// 3x3 table. row[0].cells[0] spans 2 columns. row[0].cells[1] spans 2 rows.
// Cell count per row reflects span layout: row 0 has 2 cells (one is 2-wide),
// row 1 has 2 cells (one position consumed by the rowSpan from row 0), row 2 has 3.
export const goldenTableSpans = {
  pages: [
    {
      pageNumber: 1,
      blocks: [
        {
          type: "table",
          rows: [
            {
              cells: [
                {
                  colSpan: 2,
                  blocks: [{ type: "paragraph", runs: [{ text: "R0C0+1" }] }],
                },
                {
                  rowSpan: 2,
                  blocks: [{ type: "paragraph", runs: [{ text: "R0C2 (spans 2 rows)" }] }],
                },
              ],
            },
            {
              cells: [
                { blocks: [{ type: "paragraph", runs: [{ text: "R1C0" }] }] },
                { blocks: [{ type: "paragraph", runs: [{ text: "R1C1" }] }] },
              ],
            },
            {
              cells: [
                { blocks: [{ type: "paragraph", runs: [{ text: "R2C0" }] }] },
                { blocks: [{ type: "paragraph", runs: [{ text: "R2C1" }] }] },
                { blocks: [{ type: "paragraph", runs: [{ text: "R2C2" }] }] },
              ],
            },
          ],
        },
      ],
      source: "deterministic",
      confidence: 1.0,
    },
  ],
  metadata: { title: "Table Spans Test", creator: "pdf-to-docx" },
} satisfies DocumentAST;
