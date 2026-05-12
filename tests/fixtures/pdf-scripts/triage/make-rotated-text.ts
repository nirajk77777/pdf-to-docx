/**
 * make-rotated-text.ts
 *
 * Synthetic minimal PDF that trips TRI-02's "rotated text" signal:
 * Phase 2 sets RawTextItem.rotated = (b !== 0 || c !== 0) on the
 * transform's affine components, and TRI-02's hasRotatedText returns
 * items.some(it => it.rotated). We draw one item at 90° and pad with
 * ≥5 ASCII horizontal items so the scanned signal does not co-fire.
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/triage/make-rotated-text.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { degrees, PDFDocument, StandardFonts } from "pdf-lib";

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  doc.setTitle("Triage Fixture — Rotated Text");
  doc.setAuthor("pdf-to-docx test suite");
  doc.setSubject("TRI-02 rotated signal — hasRotatedText === true");
  doc.setKeywords(["pdf-to-docx", "fixture", "triage", "rotated"]);
  doc.setCreator("make-rotated-text.ts");
  doc.setProducer("pdf-lib");
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);

  // The one rotated item — 90° suffices to make b/c non-zero.
  page.drawText("rotated", {
    x: 300,
    y: 400,
    size: 12,
    font,
    rotate: degrees(90),
  });

  // ≥5 horizontal ASCII items so the scanned signal does not co-fire.
  const lines = [
    "Horizontal line one",
    "Horizontal line two",
    "Horizontal line three",
    "Horizontal line four",
    "Horizontal line five",
    "Horizontal line six",
  ];
  let y = 700;
  for (const line of lines) {
    page.drawText(line, { x: 72, y, size: 12, font });
    y -= 16;
  }

  const bytes = await doc.save({ useObjectStreams: false });
  const outPath = path.resolve(import.meta.dirname, "../../pdf/triage/rotated-text.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
