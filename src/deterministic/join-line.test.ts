import { describe, expect, it } from "vitest";
import type { RawTextItem } from "../extract/raw-page.js";
import type { Line } from "./cluster-lines.js";
import { joinLine } from "./join-line.js";

function mk(
  x: number,
  text: string,
  width: number,
  opts: { bold?: boolean; italic?: boolean; fontSize?: number; fontName?: string } = {},
): RawTextItem {
  const fontSize = opts.fontSize ?? 10;
  return {
    text,
    x,
    y: 100,
    width,
    height: fontSize,
    fontName: opts.fontName ?? "F",
    fontSize,
    bold: opts.bold ?? false,
    italic: opts.italic ?? false,
    rotated: false,
  };
}

function line(items: RawTextItem[]): Line {
  return { items, y: 100, fontSize: items[0]?.fontSize ?? 10 };
}

describe("joinLine", () => {
  it("inserts a space when gap > 0.3 × avgCharWidth", () => {
    // "hi" width=10 -> avgCw = 5; gap = 6 -> space inserted (6 > 0.3*5 = 1.5)
    const items = [mk(0, "hi", 10), mk(16, "there", 25)];
    const runs = joinLine(line(items));
    expect(runs.length).toBe(1);
    expect(runs[0]?.text).toBe("hi there");
  });

  it("does NOT insert a space when gap < 0.3 × avgCharWidth", () => {
    // "hi" width=10 -> avgCw=5; gap = 1 -> no space (1 <= 0.3*5)
    const items = [mk(0, "hi", 10), mk(11, "there", 25)];
    const runs = joinLine(line(items));
    expect(runs[0]?.text).toBe("hithere");
  });

  it("merges consecutive items with same style into one run", () => {
    const items = [mk(0, "a", 5, { bold: true }), mk(6, "b", 5, { bold: true })];
    const runs = joinLine(line(items));
    expect(runs.length).toBe(1);
    expect(runs[0]?.bold).toBe(true);
  });

  it("splits runs when style changes", () => {
    const items = [
      mk(0, "plain ", 30),
      mk(31, "bold", 20, { bold: true }),
      mk(52, " more", 20),
    ];
    const runs = joinLine(line(items));
    expect(runs.length).toBe(3);
    expect(runs[1]?.bold).toBe(true);
    expect(runs[0]?.bold).toBeUndefined();
  });

  it("omits bold/italic flags when false (schema discipline)", () => {
    const runs = joinLine(line([mk(0, "plain", 10)]));
    expect(runs[0]).toEqual({ text: "plain" });
  });
});
