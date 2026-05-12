/**
 * make-image-bearing.ts
 *
 * Synthetic minimal PDF that trips TRI-02's "image content" signal: the
 * RawPage.hasImages boolean is true when any paintImageXObject /
 * paintInlineImageXObject / paintImageMaskXObject op fires. We embed a
 * minimal 1×1 PNG and call page.drawImage. Also include ≥5 ASCII text
 * items so the "scanned" signal does not co-fire.
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/triage/make-image-bearing.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";

// Minimal 1×1 opaque-black PNG (67 bytes). Hand-crafted from the standard
// PNG headers/IDAT/IEND so we do not require a runtime PNG encoder. The
// pixel data is a single zero byte (filter type) followed by a single
// RGB triple of 0,0,0 zlib-compressed.
const MINIMAL_PNG = Uint8Array.of(
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a, // PNG signature
  0x00,
  0x00,
  0x00,
  0x0d, // IHDR length 13
  0x49,
  0x48,
  0x44,
  0x52, // "IHDR"
  0x00,
  0x00,
  0x00,
  0x01, // width 1
  0x00,
  0x00,
  0x00,
  0x01, // height 1
  0x08,
  0x02, // bit depth 8, color type 2 (RGB)
  0x00,
  0x00,
  0x00, // compression, filter, interlace
  0x90,
  0x77,
  0x53,
  0xde, // IHDR CRC
  0x00,
  0x00,
  0x00,
  0x0c, // IDAT length 12
  0x49,
  0x44,
  0x41,
  0x54, // "IDAT"
  0x08,
  0x99,
  0x63,
  0x60,
  0x60,
  0x60,
  0x00,
  0x00,
  0x00,
  0x04,
  0x00,
  0x01, // zlib(filter+RGB(0,0,0))
  0x27,
  0x34,
  0x27,
  0x0a, // IDAT CRC
  0x00,
  0x00,
  0x00,
  0x00, // IEND length 0
  0x49,
  0x45,
  0x4e,
  0x44, // "IEND"
  0xae,
  0x42,
  0x60,
  0x82, // IEND CRC
);

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  doc.setTitle("Triage Fixture — Image Bearing");
  doc.setAuthor("pdf-to-docx test suite");
  doc.setSubject("TRI-02 image signal — hasImages === true");
  doc.setKeywords(["pdf-to-docx", "fixture", "triage", "image"]);
  doc.setCreator("make-image-bearing.ts");
  doc.setProducer("pdf-lib");
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);

  const png = await doc.embedPng(MINIMAL_PNG);
  page.drawImage(png, { x: 100, y: 600, width: 64, height: 64 });

  // ≥5 ASCII text items so the scanned threshold is not tripped.
  const lines = [
    "Image fixture line 1",
    "Image fixture line 2",
    "Image fixture line 3",
    "Image fixture line 4",
    "Image fixture line 5",
    "Image fixture line 6",
  ];
  let y = 540;
  for (const line of lines) {
    page.drawText(line, { x: 72, y, size: 12, font });
    y -= 16;
  }

  const bytes = await doc.save({ useObjectStreams: false });
  const outPath = path.resolve(import.meta.dirname, "../../pdf/triage/image-bearing.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
