/**
 * Typed error classes for the extract module.
 *
 * Pattern: discriminating `readonly code` literal + overridden `this.name`.
 * Consumers branch on `err.code` (preferred) or `err.name`/`instanceof`.
 */

export class PdfEncryptedError extends Error {
  readonly code = "pdf_encrypted" as const;
  constructor(message?: string, options?: { cause?: unknown }) {
    super(message ?? "PDF is password-protected", options);
    this.name = "PdfEncryptedError";
  }
}

export class PdfOpenError extends Error {
  readonly code = "pdf_open_failed" as const;
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PdfOpenError";
  }
}
