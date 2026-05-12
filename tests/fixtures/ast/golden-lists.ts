import type { DocumentAST } from "../../../src/ast/index.js";

// Exercises GEN-04: three+ distinct ordered list blocks must each be its own
// concrete <w:num> instance referencing the same shared abstractNum (decimal).
// Plus one bullet list for GEN-04 bank coverage.
export const goldenLists = {
  pages: [
    {
      pageNumber: 1,
      blocks: [
        {
          type: "list",
          ordered: true,
          items: [
            { runs: [{ text: "A1" }], level: 0 },
            { runs: [{ text: "A2" }], level: 0 },
            { runs: [{ text: "A3" }], level: 0 },
          ],
        },
        {
          type: "list",
          ordered: true,
          items: [
            { runs: [{ text: "B1" }], level: 0 },
            { runs: [{ text: "B2" }], level: 0 },
            { runs: [{ text: "B3" }], level: 0 },
          ],
        },
        {
          type: "list",
          ordered: true,
          items: [
            { runs: [{ text: "C1" }], level: 0 },
            { runs: [{ text: "C2" }], level: 0 },
            { runs: [{ text: "C3" }], level: 0 },
          ],
        },
        {
          type: "list",
          ordered: false,
          items: [
            { runs: [{ text: "bullet one" }], level: 0 },
            { runs: [{ text: "bullet two" }], level: 0 },
          ],
        },
      ],
      source: "deterministic",
      confidence: 1.0,
    },
  ],
  metadata: { title: "Lists Test", creator: "pdf-to-docx" },
} satisfies DocumentAST;
