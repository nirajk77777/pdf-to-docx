/**
 * make-scanned-zero-text.ts
 *
 * Synthetic minimal PDF that trips TRI-02's "scanned" signal:
 * textItemCount < maxTextItemsForScanned (default 5). We emit zero text
 * items on the page so triagePage routes to strategy='llm' with the
 * reason "scanned: 0 text items".
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/triage/make-scanned-zero-text.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  doc.setTitle("Triage Fixture — Scanned (Zero Text)");
  doc.setAuthor("pdf-to-docx test suite");
  doc.setSubject("TRI-02 scanned signal — textItemCount < 5");
  doc.setKeywords(["pdf-to-docx", "fixture", "triage", "scanned"]);
  doc.setCreator("make-scanned-zero-text.ts");
  doc.setProducer("pdf-lib");
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);

  // A blank page is the minimal trip-wire: zero text items < 5 default.
  doc.addPage([612, 792]);

  const bytes = await doc.save({ useObjectStreams: false });
  const outPath = path.resolve(import.meta.dirname, "../../pdf/triage/scanned-zero-text.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
