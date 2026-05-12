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
 * Content (per Phase 3 CONTEXT.md "Test fixtures" + 03-03 plan Task 1):
 *   - ≥2 distinct heading sizes (H1 = 24pt, H2 = 16pt)
 *   - Body paragraphs with bold/italic runs on the same baseline
 *   - Unordered list (• bullets) and ordered list (1. 2.)
 *   - Left/Center/Right alignment exemplars
 *   - One https hyperlink wired via a Link annotation
 *   - Page 2 carries a second section heading at the SAME 16pt size (SC#2)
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
  const page1 = doc.addPage([612, 792]); // US Letter

  // H1: 24pt title.
  page1.drawText("Deterministic Showcase", {
    x: 72,
    y: 740,
    size: 24,
    font: fontBold,
  });

  // H2: 16pt section heading. SECTION_HEADING_SIZE anchor.
  page1.drawText("Section 1: Overview", {
    x: 72,
    y: 700,
    size: SECTION_HEADING_SIZE,
    font: fontBold,
  });

  // Body line with adjacent bold + italic runs on the same baseline. The two
  // pdf-lib drawText calls produce two text items at y=670; the deterministic
  // joinLine merges them as adjacent runs in a single paragraph block.
  const bodyY = 670;
  page1.drawText("Hello", { x: 72, y: bodyY, size: 12, font: fontBold });
  // Helvetica-Bold "Hello" width at 12pt; offset the italic run after it
  // with a single space worth of horizontal slack so joinLine sees them as
  // adjacent runs (gap < 0.3 × avgCharWidth would merge to a single style; a
  // small space-sized gap forces a space and two style-distinct runs).
  const helloWidth = fontBold.widthOfTextAtSize("Hello ", 12);
  page1.drawText("world.", {
    x: 72 + helloWidth,
    y: bodyY,
    size: 12,
    font: fontOblique,
  });

  // Unordered list (explicit U+2022 bullets so the deterministic marker
  // detector classifies as `bullet`).
  page1.drawText("• item one", { x: 72, y: 640, size: 12, font });
  page1.drawText("• item two", { x: 72, y: 622, size: 12, font });

  // Ordered list ("1.", "2." → decimal marker).
  page1.drawText("1. first", { x: 72, y: 590, size: 12, font });
  page1.drawText("2. second", { x: 72, y: 572, size: 12, font });

  // Centered line. Compute x so the text is centered across the 612-wide page.
  const centerText = "Centered Notice";
  const centerWidth = font.widthOfTextAtSize(centerText, 12);
  page1.drawText(centerText, {
    x: (612 - centerWidth) / 2,
    y: 540,
    size: 12,
    font,
  });

  // Right-aligned line. Right margin = 72; place so the text ends at x=540.
  const rightText = "Right Note";
  const rightWidth = font.widthOfTextAtSize(rightText, 12);
  page1.drawText(rightText, {
    x: 612 - 72 - rightWidth,
    y: 510,
    size: 12,
    font,
  });

  // Hyperlink line. "visit example" — annotate the "example" substring with
  // a Link annotation pointing to https://example.com.
  const linkBaseY = 478;
  const visit = "visit ";
  const example = "example";
  const visitWidth = font.widthOfTextAtSize(visit, 12);
  const exampleWidth = font.widthOfTextAtSize(example, 12);
  page1.drawText(visit, { x: 72, y: linkBaseY, size: 12, font });
  page1.drawText(example, {
    x: 72 + visitWidth,
    y: linkBaseY,
    size: 12,
    font,
  });

  // Attach a Link annotation rectangle over the "example" substring pointing
  // at https://example.com via the standard /Annot /Link dict with a URI
  // action. pdf-lib's low-level context.obj() is the supported way to author
  // raw annotation dictionaries.
  const ctx = doc.context;
  const linkX0 = 72 + visitWidth;
  const linkY0 = linkBaseY - 2; // small vertical padding around the glyph baseline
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
      // PDFString.of() ensures the URI is serialized as a literal PDF string
      // `(https://example.com)` rather than a PDF name `/https://example.com`.
      // The latter is how raw string fields in ctx.obj() are written, and pdfjs
      // surfaces it as unsafeUrl="/https://example.com" — the URL parser then
      // rejects it as malformed and the annotation is silently dropped.
      URI: PDFString.of("https://example.com"),
    }),
  });
  const linkAnnotRef = ctx.register(linkAnnotDict);
  page1.node.set(PDFName.of("Annots"), ctx.obj([linkAnnotRef]));

  // -------- Page 2 (SC#2 cross-page heading-consistency probe) --------
  const page2 = doc.addPage([612, 792]);

  // Identical SECTION_HEADING_SIZE → computeDocStats must classify this
  // and "Section 1: Overview" on page 1 to the SAME heading level.
  page2.drawText("Section 2: Continuation", {
    x: 72,
    y: 740,
    size: SECTION_HEADING_SIZE,
    font: fontBold,
  });
  page2.drawText("Body text on page two.", {
    x: 72,
    y: 710,
    size: 12,
    font,
  });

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
