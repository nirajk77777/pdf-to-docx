import { readFileSync } from "node:fs";
import path from "node:path";
import type { DocumentAST } from "../../../src/ast/index.js";

const pngPath = path.resolve(import.meta.dirname, "../img/tiny.png");
const pngBytes = new Uint8Array(readFileSync(pngPath));

export const goldenImage = {
  pages: [
    {
      pageNumber: 1,
      blocks: [
        {
          type: "image",
          data: pngBytes,
          mimeType: "image/png",
          widthPt: 48,
          heightPt: 48,
        },
        { type: "paragraph", runs: [{ text: "Caption: tiny.png" }] },
      ],
      source: "deterministic",
      confidence: 1.0,
    },
  ],
  metadata: { title: "Image Test", creator: "pdf-to-docx" },
} satisfies DocumentAST;
