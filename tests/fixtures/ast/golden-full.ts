import { readFileSync } from "node:fs";
import path from "node:path";
import type { DocumentAST } from "../../../src/ast/index.js";

const pngPath = path.resolve(import.meta.dirname, "../img/tiny.png");
const pngBytes = new Uint8Array(readFileSync(pngPath));

// Exercises every Block variant + hyperlinks + equation + metadata + multi-page.
export const goldenFull = {
  pages: [
    {
      pageNumber: 1,
      blocks: [
        { type: "heading", level: 1, runs: [{ text: "Full Variant Coverage" }] },
        {
          type: "paragraph",
          runs: [{ text: "Visit example", href: "https://example.com" }],
        },
        {
          type: "list",
          ordered: true,
          items: [
            { runs: [{ text: "ord-A-1" }], level: 0 },
            { runs: [{ text: "ord-A-2" }], level: 0 },
            { runs: [{ text: "ord-A-3" }], level: 0 },
          ],
        },
        {
          type: "list",
          ordered: true,
          items: [
            { runs: [{ text: "ord-B-1" }], level: 0 },
            { runs: [{ text: "ord-B-2" }], level: 0 },
            { runs: [{ text: "ord-B-3" }], level: 0 },
          ],
        },
        {
          type: "list",
          ordered: true,
          items: [
            { runs: [{ text: "ord-C-1" }], level: 0 },
            { runs: [{ text: "ord-C-2" }], level: 0 },
            { runs: [{ text: "ord-C-3" }], level: 0 },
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
        {
          type: "table",
          rows: [
            {
              cells: [
                {
                  colSpan: 2,
                  blocks: [{ type: "paragraph", runs: [{ text: "spanning header" }] }],
                },
                {
                  rowSpan: 2,
                  blocks: [{ type: "paragraph", runs: [{ text: "rowspan cell" }] }],
                },
              ],
            },
            {
              cells: [
                { blocks: [{ type: "paragraph", runs: [{ text: "r1c0" }] }] },
                { blocks: [{ type: "paragraph", runs: [{ text: "r1c1" }] }] },
              ],
            },
            {
              cells: [
                { blocks: [{ type: "paragraph", runs: [{ text: "r2c0" }] }] },
                { blocks: [{ type: "paragraph", runs: [{ text: "r2c1" }] }] },
                { blocks: [{ type: "paragraph", runs: [{ text: "r2c2" }] }] },
              ],
            },
          ],
        },
        {
          type: "image",
          data: pngBytes,
          mimeType: "image/png",
          widthPt: 48,
          heightPt: 48,
        },
        { type: "pageBreak" },
        { type: "horizontalRule" },
        {
          type: "paragraph",
          runs: [{ text: "E=mc^2", equation: true }],
        },
      ],
      source: "deterministic",
      confidence: 1.0,
    },
    {
      pageNumber: 2,
      blocks: [{ type: "paragraph", runs: [{ text: "Page 2 content" }] }],
      source: "deterministic",
      confidence: 1.0,
    },
  ],
  metadata: {
    title: "Full Test",
    creator: "pdf-to-docx",
    subject: "all variants",
    keywords: ["full", "golden"],
  },
} satisfies DocumentAST;
