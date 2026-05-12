import { describe, expect, it } from "vitest";
import type { RawTextItem } from "../extract/raw-page.js";
import type { Line } from "./cluster-lines.js";
import { groupBlocks } from "./group-blocks.js";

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

describe("groupBlocks", () => {
  it("groups two adjacent same-style lines with small gap", () => {
    const l1 = line([mk(0, 100, "one")]);
    const l2 = line([mk(0, 88, "two")]); // gap = 12 < 1.5 × 10 = 15
    const groups = groupBlocks([l1, l2]);
    expect(groups.length).toBe(1);
    expect(groups[0]?.lines.length).toBe(2);
  });

  it("splits same-style lines with large gap", () => {
    const l1 = line([mk(0, 100, "one")]);
    const l2 = line([mk(0, 70, "two")]); // gap = 30 > 15
    const groups = groupBlocks([l1, l2]);
    expect(groups.length).toBe(2);
  });

  it("starts a new block when the next line begins with a bullet marker", () => {
    const l1 = line([mk(0, 100, "plain")]);
    const l2 = line([mk(0, 88, "• bullet item")]);
    const groups = groupBlocks([l1, l2]);
    expect(groups.length).toBe(2);
  });

  it("starts a new block on style change", () => {
    const l1 = line([mk(0, 100, "one", { fontSize: 10 })]);
    const l2 = line([mk(0, 86, "two", { fontSize: 18 })]);
    const groups = groupBlocks([l1, l2]);
    expect(groups.length).toBe(2);
    expect(groups[1]?.dominantFontSize).toBe(18);
  });
});
