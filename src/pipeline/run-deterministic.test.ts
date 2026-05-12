// SC#1 + SC#2 end-to-end integration test for Phase 3.
//
// Drives the runDeterministic harness against the multi-page synthetic
// showcase fixture and asserts the produced DOCX faithfully reproduces
// every Phase 3 feature: heading levels, paragraphs, bold/italic runs,
// alignment (C/R), lists (ordered + unordered), and a hyperlink resolved
// through the relationships file.
//
// Also probes the deterministic backbone directly to cover:
//   - SC1-07: clean fixture page 1 routes to deterministic with no reasons.
//   - SC1-08: buildPage emits source="deterministic" and confidence ∈ [0.5, 0.95].
//   - SC1-09: cross-page heading-level consistency (SC#2) — the two
//     section headings at SECTION_HEADING_SIZE on pages 1 and 2 BOTH
//     classify to the same heading level when computeDocStats runs ONCE
//     per document.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inspectDocx } from "../../tests/helpers/docx-inspect.js";
import { buildPage } from "../deterministic/build-page.js";
import { classifyBlock } from "../deterministic/classify-block.js";
import { clusterLines } from "../deterministic/cluster-lines.js";
import { computeDocStats, type DocStats } from "../deterministic/doc-stats.js";
import { groupBlocks } from "../deterministic/group-blocks.js";
import { openPdf } from "../extract/index.js";
import { triagePage } from "../triage/index.js";
import { runDeterministic } from "./run-deterministic.js";

const FIXTURE = path.resolve(
  import.meta.dirname,
  "../../tests/fixtures/pdf/deterministic-showcase.pdf",
);

let work: string;
let out: string;

beforeAll(() => {
  work = mkdtempSync(path.join(tmpdir(), "p2d-"));
  out = path.join(work, "out.docx");
});

afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

describe("SC#1 end-to-end deterministic pipeline against showcase fixture", () => {
  it("SC1-01 produces a non-empty DOCX from the showcase PDF", async () => {
    await runDeterministic(FIXTURE, out);
    const buf = readFileSync(out);
    expect(buf.length).toBeGreaterThan(0);
    // ZIP local-file-header signature.
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
  });

  it("SC1-02 emits Heading1 and Heading2 styles", async () => {
    const buf = readFileSync(out);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/w:val="Heading1"/);
    expect(insp.raw.docXml).toMatch(/w:val="Heading2"/);
  });

  it("SC1-03 emits bold and italic runs", async () => {
    const buf = readFileSync(out);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/<w:b\/>/);
    expect(insp.raw.docXml).toMatch(/<w:i\/>/);
  });

  it("SC1-04 emits center and right alignment", async () => {
    const buf = readFileSync(out);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/w:val="center"/);
    expect(insp.raw.docXml).toMatch(/w:val="right"/);
  });

  it("SC1-05 emits numId for a list", async () => {
    const buf = readFileSync(out);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/<w:numId/);
  });

  it("SC1-06 emits hyperlink with resolvable rels target", async () => {
    const buf = readFileSync(out);
    const insp = await inspectDocx(buf);
    const m = insp.raw.docXml.match(/<w:hyperlink[^>]*\sr:id="([^"]+)"/);
    expect(m).not.toBeNull();
    const rid = (m as RegExpMatchArray)[1];
    const relRe = new RegExp(`Id="${rid}"[^>]*Target="https://example\\.com`);
    expect(insp.raw.relsXml).toMatch(relRe);
  });

  it("SC1-07 triage routes the clean fixture page 1 to deterministic with no reasons", async () => {
    const handle = await openPdf(FIXTURE);
    try {
      const rp = await handle.getRawPage(1);
      const decision = triagePage(rp);
      expect(decision.strategy).toBe("deterministic");
      expect(decision.reasons).toEqual([]);
    } finally {
      await handle.close();
    }
  });

  it("SC1-08 buildPage emits PageContent with source='deterministic' and confidence in [0.5, 0.95]", async () => {
    const handle = await openPdf(FIXTURE);
    try {
      const rawPages = [];
      for (let n = 1; n <= handle.numPages; n++) {
        rawPages.push(await handle.getRawPage(n));
      }
      const stats = computeDocStats(rawPages);
      const first = rawPages[0];
      if (first === undefined) throw new Error("expected page 1 in showcase fixture");
      const decision = triagePage(first);
      const pc = buildPage(first, stats, {
        hasImages: decision.signals.hasImages,
        puaRatio: decision.signals.puaRatio,
      });
      expect(pc.source).toBe("deterministic");
      expect(pc.confidence).toBeGreaterThanOrEqual(0.5);
      expect(pc.confidence).toBeLessThanOrEqual(0.95);
    } finally {
      await handle.close();
    }
  });

  it("SC1-09 cross-page heading-level consistency (SC#2) — same font size classifies to the same H-level on different pages", async () => {
    const handle = await openPdf(FIXTURE);
    try {
      const raw1 = await handle.getRawPage(1);
      const raw2 = await handle.getRawPage(2);
      // computeDocStats called ONCE for the document — this is the invariant
      // under test. Independent stats per page would defeat SC#2.
      const stats: DocStats = computeDocStats([raw1, raw2]);

      const findSectionHeading = (rp: typeof raw1, sizePt: number) => {
        const lines = clusterLines(rp.items);
        const groups = groupBlocks(lines);
        for (const g of groups) {
          if (Math.round(g.dominantFontSize) === sizePt) {
            return classifyBlock(g, stats);
          }
        }
        return null;
      };

      const SECTION_PT = 16;
      const b1 = findSectionHeading(raw1, SECTION_PT);
      const b2 = findSectionHeading(raw2, SECTION_PT);

      expect(b1).not.toBeNull();
      expect(b2).not.toBeNull();
      expect(b1?.type).toBe("heading");
      expect(b2?.type).toBe("heading");
      if (b1?.type === "heading" && b2?.type === "heading") {
        // The binding SC#2 assertion: identical font size on different pages
        // maps to the same heading level because computeDocStats ran once.
        expect(b1.level).toBe(b2.level);
        // For this fixture, both should be H2 (24pt = H1, 16pt = H2).
        expect(b1.level).toBe(2);
      }
    } finally {
      await handle.close();
    }
  });
});
