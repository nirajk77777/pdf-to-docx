/**
 * make-two-column.ts
 *
 * Synthetic minimal PDF that trips TRI-02's "multi-column" signal:
 * estimateColumns returns 2 when the x-center histogram's largest gap
 * exceeds columnGapPctOfPageWidth (default 0.10) × pageWidth. We place
 * many short lines in two clearly-separated x-clusters (left column at
 * x≈80, right column at x≈350) on a Letter page so the center gap is
 * ~270pt = 44% of pageWidth — far above the 10% threshold.
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/triage/make-two-column.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  doc.setTitle("Triage Fixture — Two Column");
  doc.setAuthor("pdf-to-docx test suite");
  doc.setSubject("TRI-02 multi-column signal — estimateColumns === 2");
  doc.setKeywords(["pdf-to-docx", "fixture", "triage", "two-column"]);
  doc.setCreator("make-two-column.ts");
  doc.setProducer("pdf-lib");
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);

  // Twelve short ASCII lines per column — narrow enough that x-centers
  // cluster near x≈90 on the left and x≈365 on the right. No drawings,
  // no images, no rotation, no PUA characters — only the multi-column
  // signal should fire.
  const LEFT_X = 80;
  const RIGHT_X = 350;
  let y = 740;
  for (let i = 0; i < 12; i++) {
    page.drawText(`L${i}`, { x: LEFT_X, y, size: 12, font });
    page.drawText(`R${i}`, { x: RIGHT_X, y, size: 12, font });
    y -= 24;
  }

  const bytes = await doc.save({ useObjectStreams: false });
  const outPath = path.resolve(import.meta.dirname, "../../pdf/triage/two-column.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
