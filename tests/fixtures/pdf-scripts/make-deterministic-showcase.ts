/**
 * make-deterministic-showcase.ts
 *
 * Generates the synthetic SC#1 showcase PDF used by Phase 3 plan 03-03's
 * end-to-end integration test (src/pipeline/run-deterministic.test.ts).
 *
 * The fixture is intentionally multi-page (2 pages) so SC#2 (doc-wide
 * heading-level consistency) is automatable: an identical font size on
 * different pages MUST classify to the same heading level when
 * computeDocStats runs once per document.
 *
 * Design constraints distilled from the deterministic backbone (Phase 3
 * plans 01 + 02):
 *
 *   * `headingSizeRarity = 0.15` — a font size only enters `headingSizes`
 *     if its frequency is < 15% of all text items. We have **two** H2
 *     headings at 16pt across the doc, so we need ≥14 total items at the
 *     body size (12pt) so 2/(2+N) < 0.15 ⇒ N > ~11. We comfortably exceed
 *     this with multiple body paragraphs on both pages.
 *
 *   * `alignmentTolerancePctOfPageWidth = 0.02` — for a Letter (612pt)
 *     page, the alignment tolerance is ~12pt. To be detected as
 *     center-aligned, leftMargin ≈ rightMargin and both > 12pt. To be
 *     detected as right-aligned, the right margin must be ≤ 12pt (the
 *     text rectangle ends within 12pt of the right edge). We size and
 *     position the C/R lines accordingly using font.widthOfTextAtSize.
 *
 *   * Triage's `estimateColumns` flags 2 columns via a largest-gap
 *     histogram on x-centers. To stay single-column we keep all body
 *     text starting at x = 72 (left margin), wide enough that the
 *     occasional center/right line's x-center stays within 10% of
 *     pageWidth (≈61pt) of the body item cluster. The center and right
 *     samples are long enough to span the page, so their start-x is
 *     near the middle, keeping x-centers clustered.
 *
 * Content (per Phase 3 CONTEXT.md "Test fixtures" + 03-03 plan Task 1):
 *   - ≥2 distinct heading sizes (H1 = 24pt, H2 = 16pt repeated for SC#2)
 *   - Body paragraphs with bold/italic runs on the same baseline
 *   - Unordered list (• bullets) and ordered list (1. 2.)
 *   - Left / Center / Right alignment exemplars
 *   - One https hyperlink wired via a Link annotation
 *   - Page 2 carries a second section heading at SECTION_HEADING_SIZE
 *
 * Output is committed to git (small, deterministic). Origin = synthetic
 * (this script); see tests/fixtures/pdf/MANIFEST.md for license info.
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/make-deterministic-showcase.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, PDFName, PDFString, StandardFonts } from "pdf-lib";

// SC#2 anchor — both pages contain a section heading at this exact font size.
// computeDocStats must assign both the same H-level regardless of which page
// the heading appears on. Audited by 03-03 acceptance grep.
const SECTION_HEADING_SIZE = 16;

const PAGE_WIDTH = 612; // US Letter
const PAGE_HEIGHT = 792;
const LEFT_MARGIN = 72;
const RIGHT_EDGE_TARGET = PAGE_WIDTH - 8; // ≤ 12pt alignment tolerance from edge

async function main(): Promise<void> {
  const doc = await PDFDocument.create();

  // Deterministic metadata — no Date.now / random.
  doc.setTitle("Deterministic Showcase Fixture");
  doc.setAuthor("pdf-to-docx test suite");
  doc.setSubject("Phase 3 plan 03-03 SC#1 + SC#2 fixture");
  doc.setKeywords(["pdf-to-docx", "fixture", "deterministic", "showcase"]);
  doc.setCreator("make-deterministic-showcase.ts");
  doc.setProducer("pdf-lib");
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontOblique = await doc.embedFont(StandardFonts.HelveticaOblique);

  // -------- Page 1 --------
  const page1 = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  // H1: 24pt title.
  page1.drawText("Deterministic Showcase", {
    x: LEFT_MARGIN,
    y: 740,
    size: 24,
    font: fontBold,
  });

  // H2: 16pt section heading. SECTION_HEADING_SIZE anchor.
  page1.drawText("Section 1: Overview of the Deterministic Pipeline", {
    x: LEFT_MARGIN,
    y: 700,
    size: SECTION_HEADING_SIZE,
    font: fontBold,
  });

  // Body paragraph #1 — left aligned, several lines so 12pt dominates frequency.
  // The lines are deliberately varied in width so the x-center histogram
  // (used by triage's column estimator) is dense across the middle of the
  // page, preventing the largest-gap rule from interpreting the page as
  // multi-column.
  const bodyLines1 = [
    "Pipeline overview:",
    "Here is a short summary of what follows.",
    "The deterministic pipeline parses this page, classifies the headings,",
    "joins adjacent text runs into coherent paragraphs, recognizes bullets",
    "and numbered list markers, infers alignment from page-relative margins,",
    "and threads hyperlinks from PDF Link annotations onto the matching runs.",
  ];
  let y = 670;
  for (const line of bodyLines1) {
    page1.drawText(line, { x: LEFT_MARGIN, y, size: 12, font });
    y -= 16;
  }

  // Body line with adjacent bold + italic runs on the same baseline. The two
  // pdf-lib drawText calls produce two text items at the same y; the
  // deterministic joinLine merges them as adjacent runs in a paragraph.
  const styledY = y - 4;
  page1.drawText("Hello", { x: LEFT_MARGIN, y: styledY, size: 12, font: fontBold });
  const helloWidth = fontBold.widthOfTextAtSize("Hello ", 12);
  page1.drawText("world.", {
    x: LEFT_MARGIN + helloWidth,
    y: styledY,
    size: 12,
    font: fontOblique,
  });
  y = styledY - 22;

  // Unordered list (explicit U+2022 bullets so the marker detector classifies
  // as `bullet`). Two items.
  page1.drawText("• item one", { x: LEFT_MARGIN, y, size: 12, font });
  y -= 16;
  page1.drawText("• item two", { x: LEFT_MARGIN, y, size: 12, font });
  y -= 22;

  // Ordered list (1./2. → decimal). Two items.
  page1.drawText("1. first", { x: LEFT_MARGIN, y, size: 12, font });
  y -= 16;
  page1.drawText("2. second", { x: LEFT_MARGIN, y, size: 12, font });
  y -= 28;

  // Centered line — must be long enough that left & right margins are both
  // greater than the alignment tolerance (~12pt) AND approximately equal.
  const centerText =
    "This centered notice spans enough of the page to be unambiguously centered.";
  const centerWidth = font.widthOfTextAtSize(centerText, 12);
  const centerX = (PAGE_WIDTH - centerWidth) / 2;
  page1.drawText(centerText, { x: centerX, y, size: 12, font });
  y -= 28;

  // Right-aligned line — end must be within tol (≈12pt) of the right edge,
  // and start must NOT be within tol of the left edge. We deliberately make
  // this line long so its starting x lands well into the body's x-center
  // cluster; otherwise the x-center histogram would treat a short right-
  // aligned line as a second column and route the page to LLM.
  // Sized so its width (~470pt at 12pt Helvetica) places its x-center
  // around 370pt — bridging the gap between the centered line (~306) and
  // the right page edge so the column-gap heuristic does not fire.
  const rightText =
    "This right-aligned paragraph extends across roughly the width needed to keep the page single-column.";
  const rightWidth = font.widthOfTextAtSize(rightText, 12);
  const rightX = RIGHT_EDGE_TARGET - rightWidth;
  page1.drawText(rightText, { x: rightX, y, size: 12, font });
  y -= 28;

  // Hyperlink line. "visit example" — annotate the "example" substring with
  // a Link annotation pointing to https://example.com.
  const linkBaseY = y;
  const visit = "visit ";
  const example = "example";
  const visitWidth = font.widthOfTextAtSize(visit, 12);
  const exampleWidth = font.widthOfTextAtSize(example, 12);
  page1.drawText(visit, { x: LEFT_MARGIN, y: linkBaseY, size: 12, font });
  page1.drawText(example, {
    x: LEFT_MARGIN + visitWidth,
    y: linkBaseY,
    size: 12,
    font,
  });

  // Attach a Link annotation rectangle over the "example" substring pointing
  // at https://example.com via the standard /Annot /Link dict with a URI
  // action. PDFString.of() ensures the URI is serialized as a PDF string
  // literal `(...)`, not a PDF name token `/...`.
  const ctx = doc.context;
  const linkX0 = LEFT_MARGIN + visitWidth;
  const linkY0 = linkBaseY - 2;
  const linkX1 = linkX0 + exampleWidth;
  const linkY1 = linkBaseY + 12;
  const linkAnnotDict = ctx.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [linkX0, linkY0, linkX1, linkY1],
    Border: [0, 0, 0],
    A: ctx.obj({
      Type: "Action",
      S: "URI",
      URI: PDFString.of("https://example.com"),
    }),
  });
  const linkAnnotRef = ctx.register(linkAnnotDict);
  page1.node.set(PDFName.of("Annots"), ctx.obj([linkAnnotRef]));

  // -------- Page 2 (SC#2 cross-page heading-consistency probe) --------
  const page2 = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  // Identical SECTION_HEADING_SIZE → computeDocStats must classify this and
  // "Section 1: Overview" on page 1 to the SAME heading level (H2).
  page2.drawText("Section 2: Continuation", {
    x: LEFT_MARGIN,
    y: 740,
    size: SECTION_HEADING_SIZE,
    font: fontBold,
  });

  // Body paragraph for page 2 — also boosts 12pt frequency so 16pt's
  // rarity stays below the 15% headingSizeRarity threshold.
  const bodyLines2 = [
    "Page two continues the document with additional body text in the same",
    "twelve-point font as the prior page so the doc-wide median remains",
    "twelve points and the two sixteen-point section headings are rare",
    "enough to qualify as a heading-level bucket (H2). This proves that",
    "the heading-level mapping is consistent across pages (SC#2).",
  ];
  let y2 = 710;
  for (const line of bodyLines2) {
    page2.drawText(line, { x: LEFT_MARGIN, y: y2, size: 12, font });
    y2 -= 16;
  }

  const bytes = await doc.save({ useObjectStreams: false });
  const outPath = path.resolve(import.meta.dirname, "../pdf/deterministic-showcase.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
