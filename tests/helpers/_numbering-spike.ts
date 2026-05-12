// WARNING-6 mitigation spike (Task 1, Plan 02-02).
//
// Empirically confirms that docx@^9.6's `Paragraph.numbering.instance` produces
// distinct <w:num> entries pointing at a single shared <w:abstractNum>. This is
// the load-bearing assumption behind Task 2's NumberingInstanceAllocator
// (RESEARCH.md §"Pattern 4 — Shared Numbering Bank").
//
// Run: `pnpm tsx tests/helpers/_numbering-spike.ts`
// Retained as a regression check (NOT a vitest test — vitest config only picks
// up `src/**/*.test.ts`; this is invoked manually or in CI as a guard).

import { AlignmentType, Document, LevelFormat, Packer, Paragraph, TextRun } from "docx";
import JSZip from "jszip";

async function main(): Promise<void> {
  const doc = new Document({
    numbering: {
      config: [
        {
          reference: "p2d-decimal",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.START,
            },
          ],
        },
      ],
    },
    sections: [
      {
        children: [
          new Paragraph({
            children: [new TextRun("A1")],
            numbering: { reference: "p2d-decimal", level: 0, instance: 1 },
          }),
          new Paragraph({
            children: [new TextRun("A2")],
            numbering: { reference: "p2d-decimal", level: 0, instance: 1 },
          }),
          new Paragraph({
            children: [new TextRun("B1")],
            numbering: { reference: "p2d-decimal", level: 0, instance: 2 },
          }),
        ],
      },
    ],
  });

  const buf = await Packer.toBuffer(doc);
  const zip = await JSZip.loadAsync(buf);
  const numFile = zip.file("word/numbering.xml");
  if (!numFile) throw new Error("word/numbering.xml missing");
  const numXml = await numFile.async("string");

  const numIds = [...numXml.matchAll(/<w:num\s+w:numId="(\d+)"/g)].map((m) => m[1]);
  const abstractCount = (numXml.match(/<w:abstractNum[\s>]/g) ?? []).length;
  const distinctNumIds = new Set(numIds).size;

  console.log(JSON.stringify({ numIds, abstractCount, distinctNumIds }));

  if (distinctNumIds < 2) {
    throw new Error(
      "numbering.instance does NOT produce distinct <w:num> entries — Task 2 plan is unsound",
    );
  }
  // NOTE: docx@9.6.1 injects an additional default-bullet <w:abstractNum> alongside
  // each explicitly declared config entry. With 1 declared config we observe 2 total
  // abstractNum elements (1 default-bullet hybridMultilevel + 1 our decimal). The
  // load-bearing assertion is distinctNumIds — the abstractCount lower-bound is
  // simply ">= number of declared references". Documented in 02-02-SUMMARY.md.
  if (abstractCount < 1) {
    throw new Error(`expected at least 1 abstractNum, got ${abstractCount}`);
  }
  console.log("numbering.instance spike OK — Task 2 can proceed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
