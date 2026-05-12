import { describe, expect, it } from "vitest";
import type { RawPage, RawTextItem } from "../extract/raw-page.js";
import { computeDocStats, computeDocStatsFromFontSizes } from "./doc-stats.js";

function item(fontSize: number, text = "x"): RawTextItem {
  return {
    text,
    x: 0,
    y: 0,
    width: 1,
    height: fontSize,
    fontName: "F",
    fontSize,
    bold: false,
    italic: false,
    rotated: false,
  };
}

function page(items: RawTextItem[]): RawPage {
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

describe("computeDocStats", () => {
  it("returns medianFontSize for odd-length", () => {
    const p = page([item(10), item(12), item(14)]);
    const s = computeDocStats([p]);
    expect(s.medianFontSize).toBe(12);
  });

  it("returns medianFontSize as mean-of-two for even-length", () => {
    const p = page([item(10), item(12), item(14), item(16)]);
    const s = computeDocStats([p]);
    expect(s.medianFontSize).toBe(13);
  });

  it("excludes a frequent large size (rarity-rejected)", () => {
    // 20 items at 10pt (median 10), 18 items at 18pt (>1.15*10 = 11.5, frequency = 18/38 ≈ 0.47 >= 0.15)
    const items: RawTextItem[] = [];
    for (let i = 0; i < 20; i++) items.push(item(10));
    for (let i = 0; i < 18; i++) items.push(item(18));
    const s = computeDocStats([page(items)]);
    expect(s.headingSizes).not.toContain(18);
  });

  it("includes a rare large size and caps to 6", () => {
    const items: RawTextItem[] = [];
    for (let i = 0; i < 100; i++) items.push(item(10));
    // Eight distinct large sizes, each once (rarity << 0.15 of 108).
    for (const sz of [40, 36, 32, 28, 24, 22, 20, 18]) items.push(item(sz));
    const s = computeDocStats([page(items)]);
    expect(s.medianFontSize).toBe(10);
    expect(s.headingSizes.length).toBe(6);
    // Sorted descending.
    expect(s.headingSizes).toEqual([...s.headingSizes].sort((a, b) => b - a));
    expect(s.headingSizes[0]).toBe(40);
  });

  it("returns empty when no items have finite > 0 fontSize", () => {
    const bad = page([{ ...item(10), fontSize: Number.NaN } as RawTextItem]);
    const s = computeDocStats([bad]);
    expect(s.medianFontSize).toBe(0);
    expect(s.headingSizes).toEqual([]);
  });
});

describe("computeDocStatsFromFontSizes", () => {
  it("returns the same DocStats as computeDocStats for an equivalent projection", () => {
    const items: RawTextItem[] = [];
    for (let i = 0; i < 100; i++) items.push(item(10));
    for (const sz of [40, 36, 32, 28, 24, 22, 20, 18]) items.push(item(sz));
    const p = page(items);
    const fromPages = computeDocStats([p]);
    const projection = [p.items.map((it) => (it as RawTextItem).fontSize)];
    const fromProjection = computeDocStatsFromFontSizes(projection, {});
    expect(fromProjection).toEqual(fromPages);
  });

  it("returns zeros for an all-empty input", () => {
    expect(computeDocStatsFromFontSizes([[]], {})).toEqual({
      medianFontSize: 0,
      headingSizes: [],
    });
    expect(computeDocStatsFromFontSizes([], {})).toEqual({
      medianFontSize: 0,
      headingSizes: [],
    });
  });

  it("filters non-finite font sizes (NaN, Infinity, 0, negative)", () => {
    const result = computeDocStatsFromFontSizes(
      [[10, 10, Number.NaN, Number.POSITIVE_INFINITY, 0, -5, 10]],
      {},
    );
    expect(result.medianFontSize).toBe(10);
  });

  it("respects opts overrides like the original (sorted descending headingSizes)", () => {
    // Many 10pt + a few rare large sizes; should produce descending headingSizes
    const perPage: number[][] = [[]];
    for (let i = 0; i < 50; i++) (perPage[0] as number[]).push(10);
    for (const sz of [30, 24, 20]) (perPage[0] as number[]).push(sz);
    const result = computeDocStatsFromFontSizes(perPage, { maxHeadingLevels: 2 });
    expect(result.medianFontSize).toBe(10);
    expect(result.headingSizes.length).toBeLessThanOrEqual(2);
    expect(result.headingSizes).toEqual([...result.headingSizes].sort((a, b) => b - a));
    expect(result.headingSizes[0]).toBe(30);
  });
});
