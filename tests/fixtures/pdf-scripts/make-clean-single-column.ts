/**
 * make-clean-single-column.ts
 *
 * Generates a synthetic 1-page single-column PDF for happy-path extraction tests
 * (EXT-01..EXT-05). The PDF contains a heading and a few paragraphs of text using
 * the StandardFonts.Helvetica embedded font.
 *
 * Output is committed to git (small, deterministic). Origin = synthetic (this script);
 * see tests/fixtures/pdf/MANIFEST.md for license info.
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/make-clean-single-column.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  // Fixed deterministic metadata — do NOT include Date.now or random.
  doc.setTitle("Clean Single Column Fixture");
  doc.setAuthor("pdf-to-docx test suite");
  doc.setSubject("EXT-01..EXT-05 happy path fixture");
  doc.setKeywords(["pdf-to-docx", "fixture", "test"]);
  doc.setCreator("make-clean-single-column.ts");
  doc.setProducer("pdf-lib");
  // Pin creation/modification dates so the output is byte-stable.
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const page = doc.addPage([612, 792]); // US Letter
  page.drawText("Clean Single Column Fixture", {
    x: 72,
    y: 720,
    size: 20,
    font: fontBold,
  });

  const paragraphs = [
    "This is a license-clean synthetic PDF used by the pdf-to-docx extraction tests.",
    "It contains a single column of text rendered in Helvetica at 11 point.",
    "The fixture exercises EXT-01 through EXT-05: openPdf, getRawPage, renderPage,",
    "getRawText, and extractDocumentMetadata. The contents are deterministic so",
    "snapshot-style assertions remain stable across regenerations.",
    "Sphinx of black quartz, judge my vow. The quick brown fox jumps over the lazy dog.",
  ];

  let y = 680;
  for (const para of paragraphs) {
    page.drawText(para, { x: 72, y, size: 11, font });
    y -= 18;
  }

  const bytes = await doc.save({ useObjectStreams: false });
  const outPath = path.resolve(import.meta.dirname, "../pdf/clean-single-column.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
