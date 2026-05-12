/**
 * The ONLY file in the repo that imports from `pdfjs-dist`.
 *
 * Enforced by:
 *   grep -rE 'from [\"\\']pdfjs-dist' src --include='*.ts' | grep -v src/extract/pdfjs-loader.ts
 * which must return empty (acceptance criteria of plan 02-01).
 *
 * Rationale (Pitfall 1): the default pdfjs-dist entry assumes a browser DOM.
 * The Node-safe entry is the legacy build at `pdfjs-dist/legacy/build/pdf.mjs`.
 * Worker is disabled (`disableWorker: true`) so we do not need to ship a worker
 * file or set `GlobalWorkerOptions.workerSrc` — the parser runs on the main
 * thread, which is acceptable because LLM round-trips dominate runtime in v1.
 *
 * JavaScript-in-PDF execution (T-02-03): pdfjs v5 does not execute embedded
 * JavaScript in the default open path (we do not pass `enableScripting`). We
 * rely on the upstream library's default.
 */
import { readFileSync } from "node:fs";
import { getDocument, OPS, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PdfEncryptedError, PdfOpenError } from "./errors.js";

export type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
export type { PDFDocumentProxy };
export { OPS };

function toUint8Array(input: string | Buffer | Uint8Array): Uint8Array {
  if (typeof input === "string") {
    return new Uint8Array(readFileSync(input));
  }
  if (input instanceof Buffer) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return input;
}

/**
 * Opens a PDF using pdfjs-dist's legacy Node build with the worker disabled.
 *
 * Throws:
 *   - `PdfEncryptedError` (code `pdf_encrypted`) when the PDF is password-protected.
 *   - `PdfOpenError` (code `pdf_open_failed`) for any other open/parse failure.
 *
 * The caller is responsible for `.destroy()` (via `PdfHandle.close()`).
 */
export async function loadPdfDocument(
  input: string | Buffer | Uint8Array,
): Promise<PDFDocumentProxy> {
  const data = toUint8Array(input);
  // `disableWorker` is a documented pdfjs option but is not surfaced on
  // DocumentInitParameters in v5's bundled .d.ts. The runtime still honors it
  // and it is required for the Node legacy build to avoid worker-thread setup.
  const loadingTask = getDocument({
    data,
    useSystemFonts: true,
    ...({ disableWorker: true } as Record<string, unknown>),
  });
  // We deliberately do NOT supply a password: pdfjs rejects with PasswordException,
  // which we then map to our typed PdfEncryptedError below. The onPassword hook
  // is registered but is a no-op (T-02-05 mitigation).
  loadingTask.onPassword = (_reason: number) => {
    // intentionally empty
  };

  try {
    return await loadingTask.promise;
  } catch (err) {
    if (
      err !== null &&
      typeof err === "object" &&
      (err as { name?: unknown }).name === "PasswordException"
    ) {
      throw new PdfEncryptedError("PDF is password-protected", { cause: err });
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new PdfOpenError(`Failed to open PDF: ${msg}`, { cause: err });
  }
}
