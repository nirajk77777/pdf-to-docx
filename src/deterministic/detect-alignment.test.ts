import { describe, expect, it } from "vitest";
import type { RawTextItem } from "../extract/raw-page.js";
import type { Line } from "./cluster-lines.js";
import { detectAlignment } from "./detect-alignment.js";
import type { BlockGroup } from "./group-blocks.js";

const PAGE_WIDTH = 612; // tol = 12.24pt at default 0.02

function item(x: number, width: number): RawTextItem {
  return {
    text: "x",
    x,
    y: 100,
    width,
    height: 10,
    fontName: "F",
    fontSize: 10,
    bold: false,
    italic: false,
    rotated: false,
  };
}

function group(lines: Array<{ x: number; w: number }>): BlockGroup {
  const lns: Line[] = lines.map((l) => ({
    items: [item(l.x, l.w)],
    y: 100,
    fontSize: 10,
  }));
  return {
    lines: lns,
    dominantFontSize: 10,
    dominantBold: false,
    dominantItalic: false,
    dominantFontName: "F",
  };
}

describe("detectAlignment", () => {
  it("returns 'left' for flush-left text with ragged right", () => {
    const g = group([
      { x: 5, w: 300 },
      { x: 5, w: 200 },
    ]);
    expect(detectAlignment(g, PAGE_WIDTH)).toBe("left");
  });

  it("returns 'right' for flush-right text", () => {
    const g = group([
      { x: 312, w: 295 }, // right margin = 612-607=5
      { x: 412, w: 195 },
    ]);
    expect(detectAlignment(g, PAGE_WIDTH)).toBe("right");
  });

  it("returns 'center' for symmetrically inset text", () => {
    // text from 100 to 512 → left = 100, right = 100, both > tol, |diff| ≤ tol
    const g = group([{ x: 100, w: 412 }]);
    expect(detectAlignment(g, PAGE_WIDTH)).toBe("center");
  });

  it("returns undefined for indeterminate (e.g. both margins large + asymmetric)", () => {
    const g = group([{ x: 100, w: 200 }]); // left=100, right=312, |diff|=212 > tol
    expect(detectAlignment(g, PAGE_WIDTH)).toBeUndefined();
  });
});
