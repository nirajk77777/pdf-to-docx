/**
 * make-table-drawing.ts
 *
 * Synthetic minimal PDF that trips TRI-02's "table-drawings" signal:
 * hasTableDrawings detects ≥3 horizontal + ≥2 vertical line segments
 * across the page's drawingOps. We render a 3-row × 2-column grid using
 * page.drawLine which pdfjs emits as constructPath line ops that the
 * extract widening in Phase 3 plan 01 surfaces as kind:"line".
 *
 * We also draw enough ASCII text (≥5 items) so the "scanned" signal does
 * not co-fire.
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/triage/make-table-drawing.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  doc.setTitle("Triage Fixture — Table Drawing");
  doc.setAuthor("pdf-to-docx test suite");
  doc.setSubject("TRI-02 table-drawings signal — >=3H + >=2V lines");
  doc.setKeywords(["pdf-to-docx", "fixture", "triage", "table"]);
  doc.setCreator("make-table-drawing.ts");
  doc.setProducer("pdf-lib");
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);

  const LEFT = 100;
  const RIGHT = 500;
  const MID_X = 300;
  const TOP_Y = 700;
  const MID_Y = 650;
  const BOT_Y = 600;
  const FLOOR_Y = 550;
  const stroke = rgb(0, 0, 0);

  // 4 horizontal lines (rows of a 3-row grid → 4 horizontal edges).
  for (const y of [TOP_Y, MID_Y, BOT_Y, FLOOR_Y]) {
    page.drawLine({
      start: { x: LEFT, y },
      end: { x: RIGHT, y },
      thickness: 0.5,
      color: stroke,
    });
  }
  // 3 vertical lines (columns of a 2-column grid → 3 vertical edges).
  for (const x of [LEFT, MID_X, RIGHT]) {
    page.drawLine({
      start: { x, y: TOP_Y },
      end: { x, y: FLOOR_Y },
      thickness: 0.5,
      color: stroke,
    });
  }

  // ≥5 ASCII text items so the scanned threshold is not tripped.
  const labels = ["A1", "B1", "A2", "B2", "A3", "B3"];
  let y = TOP_Y - 20;
  for (const t of labels) {
    page.drawText(t, { x: LEFT + 10, y, size: 12, font });
    y -= 50;
  }

  const bytes = await doc.save({ useObjectStreams: false });
  const outPath = path.resolve(import.meta.dirname, "../../pdf/triage/table-drawing.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
