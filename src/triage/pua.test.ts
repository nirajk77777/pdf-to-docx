import { describe, expect, it } from "vitest";
import { puaRatio } from "./pua.js";

describe("puaRatio", () => {
  it("returns 0 for empty input", () => {
    expect(puaRatio("")).toBe(0);
  });

  it("returns 0 for pure ASCII", () => {
    expect(puaRatio("Hello, world!")).toBe(0);
  });

  it("returns 0.5 for one PUA + one ASCII codepoint", () => {
    expect(puaRatio("A")).toBe(0.5);
  });

  it("returns 1 for a string entirely composed of PUA codepoints", () => {
    expect(puaRatio("")).toBe(1);
  });

  it("counts a supplementary-plane PUA-B codepoint as 1 codepoint, not 2 code units", () => {
    // U+100000 is in PUA Supplementary Plane B; encoded as a surrogate pair.
    // String has length 2 in UTF-16 code units, but 1 Unicode codepoint.
    const s = "\u{100000}A";
    expect(s.length).toBe(3); // 2 code units for the supplementary + 1 for A
    expect(puaRatio(s)).toBe(0.5); // 1 PUA out of 2 codepoints
  });

  it("counts PUA-A range correctly", () => {
    // U+F0000 is in Supplementary Plane A.
    const s = "\u{F0000}A";
    expect(puaRatio(s)).toBe(0.5);
  });

  it("does not flag characters just outside the PUA ranges", () => {
    // U+DFFF is the last surrogate — not PUA. U+F900 is CJK Compatibility Ideographs.
    // Use chars adjacent to but outside the PUA ranges.
    // U+D7FF (just below high-surrogate range), U+F900 (just above BMP PUA).
    expect(puaRatio("퟿豈")).toBe(0);
  });
});
