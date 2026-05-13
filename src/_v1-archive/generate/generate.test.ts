import { describe, expect, it } from "vitest";
import { goldenFull } from "../../tests/fixtures/ast/golden-full.js";
import { goldenHeading } from "../../tests/fixtures/ast/golden-heading.js";
import { goldenImage } from "../../tests/fixtures/ast/golden-image.js";
import { goldenLists } from "../../tests/fixtures/ast/golden-lists.js";
import { goldenTableSpans } from "../../tests/fixtures/ast/golden-table-spans.js";
import { inspectDocx } from "../../tests/helpers/docx-inspect.js";
import type { DocumentAST } from "../ast/index.js";
import { generateDocx } from "./index.js";

// GEN-01 — ZIP magic
describe("GEN-01 generateDocx output is a valid DOCX (ZIP magic)", () => {
  it("buffer starts with the ZIP local-file-header signature 50 4B 03 04", async () => {
    const buf = await generateDocx(goldenHeading);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
  });
});

// GEN-02 — heading levels
describe("GEN-02 heading blocks map to Heading1..6 pStyle", () => {
  it("emits Heading1 and Heading2 styles for goldenHeading", async () => {
    const buf = await generateDocx(goldenHeading);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/w:val="Heading1"/);
    expect(insp.raw.docXml).toMatch(/w:val="Heading2"/);
  });
});

// GEN-03 — alignment
describe("GEN-03 paragraph alignment", () => {
  it("emits w:jc with the requested alignment values", async () => {
    const ast: DocumentAST = {
      pages: [
        {
          pageNumber: 1,
          blocks: [
            { type: "paragraph", runs: [{ text: "L" }], alignment: "left" },
            { type: "paragraph", runs: [{ text: "C" }], alignment: "center" },
            { type: "paragraph", runs: [{ text: "R" }], alignment: "right" },
            { type: "paragraph", runs: [{ text: "J" }], alignment: "justify" },
          ],
          source: "deterministic",
          confidence: 1,
        },
      ],
      metadata: {},
    };
    const buf = await generateDocx(ast);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/w:val="left"/);
    expect(insp.raw.docXml).toMatch(/w:val="center"/);
    expect(insp.raw.docXml).toMatch(/w:val="right"/);
    // docx serializes "justify" as either "both" or "distribute" depending on
    // version; AlignmentType.JUSTIFIED maps to OOXML "both".
    expect(insp.raw.docXml).toMatch(/w:val="(both|justify|distribute)"/);
  });
});

// GEN-04 — shared numbering bank
describe("GEN-04 shared numbering bank emits 5 declared abstracts and >=3 distinct nums", () => {
  it("numbering.xml has 5+ abstractNum entries and >=3 distinct num entries for goldenLists", async () => {
    const buf = await generateDocx(goldenLists);
    const insp = await inspectDocx(buf);
    expect(insp.raw.numXml.length).toBeGreaterThan(0);
    const abstractCount = (insp.raw.numXml.match(/<w:abstractNum[\s>]/g) ?? []).length;
    // docx@9.6.1 emits one default-bullet abstractNum alongside each declared config.
    // We declare 5 references; lower-bound is therefore >= 5.
    expect(abstractCount).toBeGreaterThanOrEqual(5);
    const numIds = [...insp.raw.numXml.matchAll(/<w:num\s+w:numId="(\d+)"/g)].map((m) => m[1]);
    const distinct = new Set(numIds);
    expect(distinct.size).toBeGreaterThanOrEqual(3);
  });
});

// GEN-05 — table spans
describe("GEN-05 table cells expose gridSpan and vMerge", () => {
  it("emits at least one gridSpan and at least one vMerge for goldenTableSpans", async () => {
    const buf = await generateDocx(goldenTableSpans);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/<w:gridSpan\s+w:val="2"/);
    expect(insp.raw.docXml).toMatch(/<w:vMerge\b/);
  });
});

// GEN-06 — image
describe("GEN-06 image blocks emit a w:drawing and an image relationship", () => {
  it("document.xml contains w:drawing and rels contains an image relationship", async () => {
    const buf = await generateDocx(goldenImage);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/<w:drawing\b/);
    expect(insp.raw.relsXml).toMatch(/Type="[^"]*\/image"/);
  });
});

// GEN-07 — page break
describe("GEN-07 pageBreak block emits w:br w:type=page", () => {
  it("emits a page-typed break in a w:r", async () => {
    const buf = await generateDocx(goldenFull);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/<w:br\s+w:type="page"/);
  });
});

// GEN-08 — hyperlinks resolve through rels
describe("GEN-08 hyperlinks emit w:hyperlink with resolvable r:id", () => {
  it("rels contains a hyperlink target matching the href", async () => {
    const buf = await generateDocx(goldenFull);
    const insp = await inspectDocx(buf);
    // w:hyperlink may carry intervening attributes (w:history, etc.) before r:id.
    const m = insp.raw.docXml.match(/<w:hyperlink[^>]*\sr:id="([^"]+)"/);
    expect(m).not.toBeNull();
    const rid = (m as RegExpMatchArray)[1];
    const relRe = new RegExp(`Id="${rid}"[^>]*Target="https://example\\.com"`);
    expect(insp.raw.relsXml).toMatch(relRe);
  });
});

// GEN-09 — equation Consolas
describe("GEN-09 equation TextRun emits Consolas font", () => {
  it("emits a w:rFonts with ascii=Consolas", async () => {
    const buf = await generateDocx(goldenFull);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/<w:rFonts[^>]*w:ascii="Consolas"/);
  });
});

// GEN-10 — metadata
describe("GEN-10 document metadata populates core.xml", () => {
  it("core.xml contains title, creator, subject, and keywords from AST", async () => {
    const buf = await generateDocx(goldenFull);
    const insp = await inspectDocx(buf);
    expect(insp.raw.coreXml).toContain("Full Test");
    expect(insp.raw.coreXml).toContain("pdf-to-docx");
    expect(insp.raw.coreXml).toContain("all variants");
    // Keywords serialized as comma-separated string per dolanmiu/docx convention.
    expect(insp.raw.coreXml).toMatch(/full[^<]*,[^<]*golden|full[^<]*golden/);
  });
});

// GEN-11 — source-blindness
describe("GEN-11 generator is source-blind (byte-equal output for det vs llm)", () => {
  it("flipping PageContent.source yields identical buffers", async () => {
    const det = goldenHeading;
    const llm: DocumentAST = {
      ...det,
      pages: det.pages.map((p) => ({ ...p, source: "llm" as const })),
    };
    const bufDet = await generateDocx(det);
    const bufLlm = await generateDocx(llm);
    expect(Buffer.compare(bufDet, bufLlm)).toBe(0);
  });
});
