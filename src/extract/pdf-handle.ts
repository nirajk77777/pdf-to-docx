/**
 * PdfHandle — opaque per-document resource handle. The single entry point for
 * consumers of the extract module. Lifecycle discipline (Pitfall 3): every
 * `getPage()` is wrapped in try/finally with `page.cleanup()`. `close()` calls
 * the underlying `pdfDocument.destroy()`.
 */
import type { DocumentMetadata } from "../ast/index.js";
import { loadPdfDocument, type PDFDocumentProxy } from "./pdfjs-loader.js";
import { rasterizePage } from "./rasterize.js";
import { extractRawPage, type RawPage } from "./raw-page.js";

interface PdfMetadataInfo {
  Title?: unknown;
  Author?: unknown;
  Subject?: unknown;
  Creator?: unknown;
  Keywords?: unknown;
}

export class PdfHandle {
  #closed = false;
  constructor(private readonly pdfDocument: PDFDocumentProxy) {}

  get numPages(): number {
    return this.pdfDocument.numPages;
  }

  async getRawPage(n: number): Promise<RawPage> {
    const page = await this.pdfDocument.getPage(n);
    try {
      return await extractRawPage(page, n);
    } finally {
      page.cleanup();
    }
  }

  async renderPage(n: number, dpi = 200): Promise<Buffer> {
    const page = await this.pdfDocument.getPage(n);
    try {
      return await rasterizePage(this.pdfDocument, page, dpi);
    } finally {
      page.cleanup();
    }
  }

  async getRawText(n: number): Promise<string> {
    const page = await this.pdfDocument.getPage(n);
    try {
      const tc = (await page.getTextContent()) as unknown as { items: unknown[] };
      const parts: string[] = [];
      for (const it of tc.items) {
        if (
          it !== null &&
          typeof it === "object" &&
          typeof (it as { str?: unknown }).str === "string"
        ) {
          parts.push((it as { str: string }).str);
        }
      }
      return parts.join(" ");
    } finally {
      page.cleanup();
    }
  }

  async extractDocumentMetadata(): Promise<DocumentMetadata> {
    const { info } = (await this.pdfDocument.getMetadata()) as { info: PdfMetadataInfo };
    const result: DocumentMetadata = {};
    if (typeof info.Title === "string" && info.Title.length > 0) {
      result.title = info.Title;
    }
    if (typeof info.Author === "string" && info.Author.length > 0) {
      result.author = info.Author;
    }
    if (typeof info.Subject === "string" && info.Subject.length > 0) {
      result.subject = info.Subject;
    }
    if (typeof info.Creator === "string" && info.Creator.length > 0) {
      result.creator = info.Creator;
    }
    if (typeof info.Keywords === "string" && info.Keywords.length > 0) {
      const split = info.Keywords.split(/[,;]\s*/).filter((k) => k.length > 0);
      if (split.length > 0) {
        result.keywords = split;
      }
    }
    return result;
  }

  // Task 2 step-0 spike result: pdfjs-dist@5.7.x `destroy()` is currently
  // IDEMPOTENT, but we add a `#closed` guard anyway (WR-06) so an upstream
  // change to reject on second `destroy()` cannot regress the contract or
  // surface as an unhandled rejection in consumer code. Cheap insurance.
  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    await this.pdfDocument.destroy();
  }
}

export async function openPdf(input: string | Buffer | Uint8Array): Promise<PdfHandle> {
  const doc = await loadPdfDocument(input);
  return new PdfHandle(doc);
}
