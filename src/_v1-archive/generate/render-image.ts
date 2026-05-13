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
  // SVG is not supported in v1: dolanmiu/docx requires a real PNG fallback for
  // the `svg` ImageRun type, but the AST does not currently carry a separate
  // raster fallback. Reusing the SVG bytes as a "png" fallback produces a
  // broken image for any consumer that selects the fallback rId (older Word,
  // some image extractors). Until the AST grows an explicit
  // `ImageBlock.fallback` (PNG buffer) or the pipeline pre-rasterizes SVG
  // upstream, refuse SVG here so the failure surfaces loudly rather than
  // silently corrupting the DOCX. See BL-01 in 02-REVIEW.md.
  if (type === "svg") {
    throw new Error(
      "image/svg+xml is not supported in v1: dolanmiu/docx requires a real PNG fallback, " +
        "which the AST does not currently carry. Rasterize SVG to PNG upstream.",
    );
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
