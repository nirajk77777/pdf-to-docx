import { describe, expect, it } from "vitest";
import type { RawTextItem } from "../extract/index.js";
import { estimateColumns } from "./columns.js";

function item(x: number, width = 50): RawTextItem {
  return {
    text: "x",
    x,
    y: 0,
    width,
    height: 10,
    fontName: "",
    fontSize: 10,
    bold: false,
    italic: false,
    rotated: false,
  };
}

describe("estimateColumns", () => {
  it("returns 1 when fewer than 10 items", () => {
    const items = Array.from({ length: 5 }, (_, i) => item(i * 100));
    expect(estimateColumns(items, 600)).toBe(1);
  });

  it("returns 1 when items cluster in a single column", () => {
    // 20 items, all x-centers within a narrow band — no large gap.
    const items = Array.from({ length: 20 }, (_, i) => item(50 + (i % 5) * 5, 10));
    expect(estimateColumns(items, 600)).toBe(1);
  });

  it("returns 2 when items split into two clusters with a wide gap", () => {
    // Left cluster around x=50, right cluster around x=400. pageWidth=600.
    // Default columnGapPctOfPageWidth = 0.10 → threshold = 60pt. Gap >> 60pt.
    const left = Array.from({ length: 10 }, (_, i) => item(40 + i * 2, 10));
    const right = Array.from({ length: 10 }, (_, i) => item(400 + i * 2, 10));
    expect(estimateColumns([...left, ...right], 600)).toBe(2);
  });

  it("returns 1 when pageWidth is zero (defensive guard)", () => {
    const items = Array.from({ length: 20 }, (_, i) => item(i * 100, 10));
    expect(estimateColumns(items, 0)).toBe(1);
  });

  it("honors a custom columnGapPctOfPageWidth threshold", () => {
    // Two clusters with a 70pt gap. Default 10% of 600 = 60pt → 2 columns.
    // Raise to 15% (90pt) → should collapse to 1.
    const left = Array.from({ length: 10 }, (_, i) => item(40 + i * 2, 10));
    const right = Array.from({ length: 10 }, (_, i) => item(130 + i * 2, 10));
    expect(estimateColumns([...left, ...right], 600)).toBe(2);
    expect(estimateColumns([...left, ...right], 600, { columnGapPctOfPageWidth: 0.15 })).toBe(1);
  });
});
