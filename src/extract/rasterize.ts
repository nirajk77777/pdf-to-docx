/**
 * On-demand 200 DPI (default) PNG rasterization via pdfjs's built-in canvasFactory.
 *
 * Lifecycle discipline (Pitfall 3): the canvas is created via the document's
 * `canvasFactory`, the render promise is awaited, and the canvas is destroyed in
 * a `finally` block. `page.cleanup()` is the caller's responsibility (see
 * pdf-handle.ts) so that this function composes cleanly with other per-page work.
 *
 * In pdfjs-dist v5 the render method takes `canvasContext` (and infers `canvas`
 * from it); the canvasFactory is owned by the PDFDocument and is consulted by
 * pdfjs internally to allocate any auxiliary canvases. We allocate the primary
 * canvas via the same factory so cleanup is symmetric.
 */
import type { PDFDocumentProxy, PDFPageProxy } from "./pdfjs-loader.js";

interface CanvasLike {
  toBuffer(mime: "image/png"): Buffer | Uint8Array;
  width: number;
  height: number;
}

interface CanvasAndContext {
  canvas: CanvasLike | null;
  context: unknown;
}

interface CanvasFactoryLike {
  create(width: number, height: number): CanvasAndContext;
  destroy(c: CanvasAndContext): void;
}

export async function rasterizePage(
  pdfDocument: PDFDocumentProxy,
  page: PDFPageProxy,
  dpi: number,
): Promise<Buffer> {
  const viewport = page.getViewport({ scale: dpi / 72 });
  const canvasFactory = (pdfDocument as unknown as { canvasFactory: CanvasFactoryLike })
    .canvasFactory;
  const cac = canvasFactory.create(viewport.width, viewport.height);
  try {
    const canvas = cac.canvas;
    if (canvas === null) {
      throw new Error("canvasFactory.create returned a null canvas");
    }
    await page.render({
      canvasContext: cac.context as Parameters<PDFPageProxy["render"]>[0]["canvasContext"],
      canvas: canvas as unknown as Parameters<PDFPageProxy["render"]>[0]["canvas"],
      viewport,
    }).promise;
    const out = canvas.toBuffer("image/png");
    return Buffer.isBuffer(out) ? out : Buffer.from(out);
  } finally {
    canvasFactory.destroy(cac);
  }
}
