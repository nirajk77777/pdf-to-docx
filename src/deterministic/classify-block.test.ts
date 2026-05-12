import { describe, expect, it } from "vitest";
import type { RawTextItem } from "../extract/raw-page.js";
import { classifyBlock } from "./classify-block.js";
import type { Line } from "./cluster-lines.js";
import type { DocStats } from "./doc-stats.js";
import type { BlockGroup } from "./group-blocks.js";

function mk(
  x: number,
  y: number,
  text: string,
  opts: { fontSize?: number; bold?: boolean; fontName?: string } = {},
): RawTextItem {
  const fontSize = opts.fontSize ?? 10;
  return {
    text,
    x,
    y,
    width: text.length * 5,
    height: fontSize,
    fontName: opts.fontName ?? "F",
    fontSize,
    bold: opts.bold ?? false,
    italic: false,
    rotated: false,
  };
}

function line(items: RawTextItem[]): Line {
  return { items, y: items[0]?.y ?? 0, fontSize: items[0]?.fontSize ?? 10 };
}

function group(lines: Line[], dominant: { fontSize?: number; bold?: boolean } = {}): BlockGroup {
  return {
    lines,
    dominantFontSize: dominant.fontSize ?? lines[0]?.fontSize ?? 10,
    dominantBold: dominant.bold ?? false,
    dominantItalic: false,
    dominantFontName: "F",
  };
}

const NO_HEADINGS: DocStats = { medianFontSize: 10, headingSizes: [] };

describe("classifyBlock", () => {
  it("classifies a bullet-prefixed group as a bullet list and strips the marker", () => {
    const g = group([line([mk(0, 100, "• item one")])]);
    const b = classifyBlock(g, NO_HEADINGS);
    expect(b.type).toBe("list");
    if (b.type !== "list") throw new Error("unreachable");
    expect(b.ordered).toBe(false);
    expect(b.listStyle).toBe("bullet");
    expect(b.items[0]?.runs[0]?.text).toBe("item one");
  });

  it("classifies `i.` as lowerRoman (NOT lowerAlpha — roman tested first)", () => {
    const g = group([line([mk(0, 100, "i. roman item")])]);
    const b = classifyBlock(g, NO_HEADINGS);
    if (b.type !== "list") throw new Error("expected list");
    expect(b.listStyle).toBe("lowerRoman");
    expect(b.items[0]?.runs[0]?.text).toBe("roman item");
  });

  it("classifies `A.` upper-alpha as listStyle 'decimal' (collapse)", () => {
    const g = group([line([mk(0, 100, "A. capital")])]);
    const b = classifyBlock(g, NO_HEADINGS);
    if (b.type !== "list") throw new Error("expected list");
    expect(b.listStyle).toBe("decimal");
  });

  it("classifies a short bold group with size in headingSizes as a heading", () => {
    const stats: DocStats = { medianFontSize: 10, headingSizes: [18, 14] };
    const g = group([line([mk(0, 100, "Title", { fontSize: 18, bold: true })])], {
      fontSize: 18,
      bold: true,
    });
    const b = classifyBlock(g, stats);
    expect(b.type).toBe("heading");
    if (b.type !== "heading") throw new Error("unreachable");
    expect(b.level).toBe(1);
  });

  it("assigns the same heading level to two groups of the same size", () => {
    const stats: DocStats = { medianFontSize: 10, headingSizes: [18, 14] };
    const g1 = group([line([mk(0, 100, "T1", { fontSize: 14, bold: true })])], {
      fontSize: 14,
      bold: true,
    });
    const g2 = group([line([mk(0, 200, "T2", { fontSize: 14, bold: true })])], {
      fontSize: 14,
      bold: true,
    });
    const b1 = classifyBlock(g1, stats);
    const b2 = classifyBlock(g2, stats);
    if (b1.type !== "heading" || b2.type !== "heading") throw new Error("expected headings");
    expect(b1.level).toBe(2);
    expect(b2.level).toBe(2);
  });

  it("falls back to paragraph when no marker and no heading size match", () => {
    const g = group([line([mk(0, 100, "just a paragraph")])]);
    const b = classifyBlock(g, NO_HEADINGS);
    expect(b.type).toBe("paragraph");
  });
});
