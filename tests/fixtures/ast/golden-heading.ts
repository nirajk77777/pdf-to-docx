import type { DocumentAST } from "../../../src/ast/index.js";

export const goldenHeading = {
  pages: [
    {
      pageNumber: 1,
      blocks: [
        { type: "heading", level: 1, runs: [{ text: "Title" }] },
        { type: "heading", level: 2, runs: [{ text: "Subtitle" }] },
        {
          type: "paragraph",
          runs: [
            { text: "Bold ", bold: true },
            { text: "and italic", italic: true },
          ],
        },
      ],
      source: "deterministic",
      confidence: 1.0,
    },
  ],
  metadata: {
    title: "Heading Test",
    creator: "pdf-to-docx",
    subject: "fixture",
    keywords: ["heading", "test"],
  },
} satisfies DocumentAST;
