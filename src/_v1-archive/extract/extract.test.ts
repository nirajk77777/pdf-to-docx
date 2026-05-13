import path from "node:path";
import { describe, expect, it } from "vitest";
import { openPdf, PdfEncryptedError, PdfOpenError } from "./index.js";

const FIXTURE_DIR = path.resolve(import.meta.dirname, "../../tests/fixtures/pdf");
const CLEAN = path.join(FIXTURE_DIR, "clean-single-column.pdf");
const ENCRYPTED = path.join(FIXTURE_DIR, "encrypted-known-password.pdf");

// PNG magic bytes per RFC 2083 / ISO 15948
const PNG_SIG_HEX = "89504e470d0a1a0a";

describe("openPdf", () => {
  it("returns a handle whose numPages > 0 for the clean fixture", async () => {
    const pdf = await openPdf(CLEAN);
    try {
      expect(pdf.numPages).toBeGreaterThan(0);
    } finally {
      await pdf.close();
    }
  });

  it("rejects with PdfOpenError on a non-existent path", async () => {
    await expect(openPdf("/no/such/file/anywhere.pdf")).rejects.toMatchObject({
      name: "PdfOpenError",
      code: "pdf_open_failed",
    });
  });
});

describe("PdfHandle.getRawPage", () => {
  it("returns a RawPage with items.length > 0 and a string text per item", async () => {
    const pdf = await openPdf(CLEAN);
    try {
      const raw = await pdf.getRawPage(1);
      expect(raw.pageNumber).toBe(1);
      expect(raw.items.length).toBeGreaterThan(0);
      for (const it of raw.items) {
        expect(typeof it.text).toBe("string");
      }
      expect(typeof raw.hasImages).toBe("boolean");
      expect(Array.isArray(raw.drawingOps)).toBe(true);
      expect(typeof raw.pageWidth).toBe("number");
      expect(raw.pageWidth).toBeGreaterThan(0);
      expect(typeof raw.pageHeight).toBe("number");
      expect(raw.pageHeight).toBeGreaterThan(0);
      expect(Array.isArray(raw.linkAnnotations)).toBe(true);
    } finally {
      await pdf.close();
    }
  });
});

describe("PdfHandle.renderPage", () => {
  it("returns a Buffer whose first 8 bytes are the PNG signature 89504e470d0a1a0a", async () => {
    const pdf = await openPdf(CLEAN);
    try {
      const buf = await pdf.renderPage(1, 200);
      expect(Buffer.isBuffer(buf)).toBe(true);
      expect(buf.subarray(0, 8).toString("hex")).toBe(PNG_SIG_HEX);
    } finally {
      await pdf.close();
    }
  });
});

describe("PdfHandle.getRawText", () => {
  it("returns a non-empty string for the clean fixture", async () => {
    const pdf = await openPdf(CLEAN);
    try {
      const text = await pdf.getRawText(1);
      expect(typeof text).toBe("string");
      expect(text.length).toBeGreaterThan(0);
    } finally {
      await pdf.close();
    }
  });
});

describe("PdfHandle.extractDocumentMetadata", () => {
  it("returns an object with only the allowed DocumentMetadata keys", async () => {
    const pdf = await openPdf(CLEAN);
    try {
      const meta = await pdf.extractDocumentMetadata();
      const allowed = new Set(["title", "author", "subject", "creator", "keywords"]);
      for (const k of Object.keys(meta)) {
        expect(allowed.has(k)).toBe(true);
      }
    } finally {
      await pdf.close();
    }
  });
});

describe("PdfHandle.close", () => {
  it("is idempotent: a second call does not throw", async () => {
    const pdf = await openPdf(CLEAN);
    await pdf.close();
    // Locked behavior — see Task 2 step-0 spike output recorded in pdf-handle.ts
    // (result: IDEMPOTENT). pdfjs-dist v5 returns a resolved promise on a
    // second destroy(), so no #closed guard is needed; this assertion is
    // the binding contract regardless.
    await expect(pdf.close()).resolves.not.toThrow();
  });
});

describe("error classes", () => {
  it("PdfEncryptedError exposes code='pdf_encrypted' and name='PdfEncryptedError'", () => {
    const err = new PdfEncryptedError();
    expect(err.code).toBe("pdf_encrypted");
    expect(err.name).toBe("PdfEncryptedError");
    expect(err).toBeInstanceOf(Error);
  });

  it("PdfOpenError exposes code='pdf_open_failed' and name='PdfOpenError'", () => {
    const err = new PdfOpenError("boom");
    expect(err.code).toBe("pdf_open_failed");
    expect(err.name).toBe("PdfOpenError");
    expect(err).toBeInstanceOf(Error);
  });

  it("openPdf on the encrypted fixture rejects with PdfEncryptedError whose cause is a pdfjs PasswordException", async () => {
    // WR-05: assert on the underlying cause too. Otherwise a future loader-path
    // change (or a malformed fixture pdfjs rejects as generic parse error)
    // would silently switch the rejection class from PasswordException to a
    // plain parse error while still passing the outer `name === "PdfEncryptedError"`
    // check — masking the dual-failure mode flagged in 02-REVIEW.md.
    let caught: unknown;
    try {
      await openPdf(ENCRYPTED);
    } catch (e) {
      caught = e;
    }
    expect(caught).toMatchObject({
      name: "PdfEncryptedError",
      code: "pdf_encrypted",
    });
    const cause = (caught as { cause?: unknown })?.cause;
    expect(cause).toBeTruthy();
    expect((cause as { name?: unknown })?.name).toBe("PasswordException");
  });
});
