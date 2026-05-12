/**
 * make-200-page.ts
 *
 * Generates a deterministic 200-page synthetic PDF for the EXT-06 memory-stress
 * harness (tests/mem/stress.test.ts). Each page contains a heading, ~30 lines of
 * text, and a single drawn rectangle so the operator list is non-trivial.
 *
 * Output is GITIGNORED at tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf.
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  doc.setTitle("Synthetic 200-page memory stress fixture");
  doc.setCreator("make-200-page.ts");
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 1; i <= 200; i++) {
    const page = doc.addPage([612, 792]); // US Letter
    page.drawText(`Page ${i}`, { x: 50, y: 750, size: 24, font });
    // Single drawn rectangle to ensure non-trivial operator list (rect op).
    page.drawRectangle({
      x: 50,
      y: 730,
      width: 200,
      height: 2,
      color: rgb(0, 0, 0),
    });
    // ~30 lines of deterministic text.
    for (let line = 0; line < 30; line++) {
      page.drawText(
        `Line ${line + 1}: the quick brown fox jumps over the lazy dog. ` +
          "Sphinx of black quartz, judge my vow. " +
          `Item ${i * 1000 + line}.`,
        { x: 50, y: 700 - line * 20, size: 11, font },
      );
    }
  }

  const bytes = await doc.save({ useObjectStreams: false });
  const outDir = path.resolve(import.meta.dirname, ".cache");
  mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "synthetic-200p.pdf");
  writeFileSync(outPath, bytes);
  console.log(outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
