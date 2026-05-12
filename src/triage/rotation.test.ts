import { describe, expect, it } from "vitest";
import type { RawTextItem } from "../extract/index.js";
import { hasRotatedText } from "./rotation.js";

function item(rotated: boolean): RawTextItem {
  return {
    text: "x",
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    fontName: "",
    fontSize: 10,
    bold: false,
    italic: false,
    rotated,
  };
}

describe("hasRotatedText", () => {
  it("returns false for empty items", () => {
    expect(hasRotatedText([])).toBe(false);
  });

  it("returns false when no items are rotated", () => {
    expect(hasRotatedText([item(false), item(false), item(false)])).toBe(false);
  });

  it("returns true when at least one item is rotated", () => {
    expect(hasRotatedText([item(false), item(true), item(false)])).toBe(true);
  });
});
