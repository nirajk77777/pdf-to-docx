// AST ImageBlock -> docx Paragraph wrapping a single ImageRun.
//
// Pitfall 8: docx typings narrow Uint8Array, so wrap with Buffer.from(...).

import { ImageRun, Paragraph } from "docx";
import type { ImageBlock } from "../ast/index.js";

type DocxImageType = "jpg" | "png" | "gif" | "bmp" | "svg";

function mimeTypeToDocxType(mimeType: string): DocxImageType {
  switch (mimeType.toLowerCase()) {
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/gif":
      return "gif";
    case "image/bmp":
      return "bmp";
    case "image/svg+xml":
      return "svg";
    default:
      return "png";
  }
}

export function renderImage(block: ImageBlock): Paragraph {
  const type = mimeTypeToDocxType(block.mimeType);
  const width = block.widthPt ?? 400;
  const height = block.heightPt ?? 300;
  // SVG requires a fallback raster per docx typings; reuse the same bytes (the
  // svg payload is the source of truth and docx will only render the fallback
  // in old Word). For PNG/JPG/GIF/BMP the simple branch is sufficient.
  if (type === "svg") {
    return new Paragraph({
      children: [
        new ImageRun({
          data: Buffer.from(block.data),
          transformation: { width, height },
          type: "svg",
          fallback: { type: "png", data: Buffer.from(block.data) },
        }),
      ],
    });
  }
  return new Paragraph({
    children: [
      new ImageRun({
        data: Buffer.from(block.data),
        transformation: { width, height },
        type,
      }),
    ],
  });
}
