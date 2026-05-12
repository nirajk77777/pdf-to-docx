import { describe, expect, it } from "vitest";
import type { RawPage, RawTextItem } from "../extract/index.js";
import { computeSignals } from "./signals.js";

function tItem(over: Partial<RawTextItem> = {}): RawTextItem {
  return {
    text: "a",
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    fontName: "",
    fontSize: 10,
    bold: false,
    italic: false,
    rotated: false,
    ...over,
  };
}

function rawPage(over: Partial<RawPage> = {}): RawPage {
  return {
    pageNumber: 1,
    items: [],
    drawingOps: [],
    hasImages: false,
    pageWidth: 600,
    pageHeight: 800,
    linkAnnotations: [],
    ...over,
  };
}

describe("computeSignals", () => {
  it("returns zero/empty signals for a fully empty page without throwing", () => {
    const s = computeSignals(rawPage());
    expect(s).toEqual({
      textItemCount: 0,
      hasRotatedText: false,
      estimatedColumns: 1,
      hasTableDrawings: false,
      hasImages: false,
      puaRatio: 0,
    });
  });

  it("computes expected signals for a clean 3-item page", () => {
    const items = [
      tItem({ text: "abc", x: 100 }),
      tItem({ text: "def", x: 100 }),
      tItem({ text: "ghi", x: 100 }),
    ];
    const s = computeSignals(rawPage({ items }));
    expect(s.textItemCount).toBe(3);
    expect(s.hasRotatedText).toBe(false);
    expect(s.estimatedColumns).toBe(1); // < 10 items
    expect(s.hasTableDrawings).toBe(false);
    expect(s.hasImages).toBe(false);
    expect(s.puaRatio).toBe(0);
  });

  it("propagates hasImages from RawPage", () => {
    const s = computeSignals(rawPage({ hasImages: true }));
    expect(s.hasImages).toBe(true);
  });

  it("detects rotation from any single rotated item", () => {
    const items = [tItem(), tItem({ rotated: true }), tItem()];
    expect(computeSignals(rawPage({ items })).hasRotatedText).toBe(true);
  });

  it("computes a nonzero puaRatio from concatenated item text", () => {
    const items = [tItem({ text: "" }), tItem({ text: "A" })];
    const s = computeSignals(rawPage({ items }));
    expect(s.puaRatio).toBeCloseTo(0.5, 10);
  });

  it("caps the PUA text buffer to avoid OOM on pathological pages (T-03-04)", () => {
    // 1000 items × 300 chars each = 300_000 chars total. Cap is 200_000.
    // If we made every char PUA, the ratio after capping must still be 1.0
    // (i.e. cap does not skew the ratio toward 0).
    const items = Array.from({ length: 1000 }, () => tItem({ text: "".repeat(300) }));
    const s = computeSignals(rawPage({ items }));
    expect(s.puaRatio).toBe(1);
    expect(s.textItemCount).toBe(1000);
  });
});
