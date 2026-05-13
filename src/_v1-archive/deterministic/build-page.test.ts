import { describe, expect, it } from "vitest";
import type { RawPage, RawTextItem } from "../extract/raw-page.js";
import { buildPage } from "./build-page.js";
import type { DocStats } from "./doc-stats.js";

function mk(
  x: number,
  y: number,
  text: string,
  opts: { fontSize?: number; bold?: boolean; width?: number } = {},
): RawTextItem {
  const fontSize = opts.fontSize ?? 10;
  return {
    text,
    x,
    y,
    width: opts.width ?? text.length * 5,
    height: fontSize,
    fontName: "F",
    fontSize,
    bold: opts.bold ?? false,
    italic: false,
    rotated: false,
  };
}

function rawPage(items: RawTextItem[]): RawPage {
  return {
    pageNumber: 1,
    items,
    drawingOps: [],
    hasImages: false,
    pageWidth: 612,
    pageHeight: 792,
    linkAnnotations: [],
  };
}

describe("buildPage", () => {
  it("produces a PageContent with source 'deterministic' and confidence in [0.5, 0.95]", () => {
    const items = [
      mk(5, 700, "Title", { fontSize: 18, bold: true }),
      mk(5, 680, "body text here."),
    ];
    const stats: DocStats = { medianFontSize: 10, headingSizes: [18] };
    const page = buildPage(rawPage(items), stats, { hasImages: false, puaRatio: 0 });
    expect(page.pageNumber).toBe(1);
    expect(page.source).toBe("deterministic");
    expect(page.confidence).toBeGreaterThanOrEqual(0.5);
    expect(page.confidence).toBeLessThanOrEqual(0.95);
    // First block should be the heading.
    expect(page.blocks[0]?.type).toBe("heading");
    if (page.blocks[0]?.type === "heading") expect(page.blocks[0].level).toBe(1);
  });

  it("preserves pageNumber from the RawPage", () => {
    const page = buildPage(
      { ...rawPage([mk(0, 100, "x")]), pageNumber: 42 },
      { medianFontSize: 10, headingSizes: [] },
      { hasImages: false, puaRatio: 0 },
    );
    expect(page.pageNumber).toBe(42);
  });

  it("attaches alignment when detected", () => {
    // Center-aligned: leftMargin = rightMargin = 100, pageWidth 612 → both > tol 12.24.
    const items = [mk(100, 100, "centered text here", { width: 412 })];
    const page = buildPage(
      rawPage(items),
      { medianFontSize: 10, headingSizes: [] },
      {
        hasImages: false,
        puaRatio: 0,
      },
    );
    const b = page.blocks[0];
    if (b?.type !== "paragraph") throw new Error("expected paragraph");
    expect(b.alignment).toBe("center");
  });
});
