import { describe, expect, it } from "vitest";
import { InvalidPageRangeError, parsePageRange } from "./page-range.js";

describe("parsePageRange — happy path", () => {
  it("expands a simple range", () => {
    expect(parsePageRange("1-5", 10)).toEqual([1, 2, 3, 4, 5]);
  });

  it("preserves user-specified order across tokens", () => {
    expect(parsePageRange("5,1-3", 5)).toEqual([5, 1, 2, 3]);
  });

  it("accepts a single page", () => {
    expect(parsePageRange("3", 10)).toEqual([3]);
  });

  it("trims whitespace around tokens", () => {
    expect(parsePageRange(" 2 , 4 ", 10)).toEqual([2, 4]);
  });

  it("accepts a single-page range a-a", () => {
    expect(parsePageRange("4-4", 10)).toEqual([4]);
  });
});

describe("parsePageRange — invalid input", () => {
  it("throws on overlapping ranges", () => {
    expect(() => parsePageRange("1-5,3-7", 10)).toThrow(InvalidPageRangeError);
    expect(() => parsePageRange("1-5,3-7", 10)).toThrow(/overlapping/);
  });

  it("throws when range exceeds totalPages", () => {
    expect(() => parsePageRange("1-9999", 10)).toThrow(InvalidPageRangeError);
    expect(() => parsePageRange("1-9999", 10)).toThrow(/out of range/);
  });

  it("throws on descending range", () => {
    expect(() => parsePageRange("10-5", 10)).toThrow(InvalidPageRangeError);
    expect(() => parsePageRange("10-5", 10)).toThrow(/descending/);
  });

  it("throws on duplicate single pages", () => {
    expect(() => parsePageRange("3,3", 10)).toThrow(InvalidPageRangeError);
    expect(() => parsePageRange("3,3", 10)).toThrow(/overlapping/);
  });

  it("throws on empty string", () => {
    expect(() => parsePageRange("", 10)).toThrow(InvalidPageRangeError);
    expect(() => parsePageRange("", 10)).toThrow(/empty/);
  });

  it("throws on comma-only / whitespace-only spec", () => {
    expect(() => parsePageRange(",", 10)).toThrow(InvalidPageRangeError);
    expect(() => parsePageRange(",", 10)).toThrow(/empty/);
    expect(() => parsePageRange("   ", 10)).toThrow(InvalidPageRangeError);
  });

  it("throws on non-numeric token", () => {
    expect(() => parsePageRange("abc", 10)).toThrow(InvalidPageRangeError);
    expect(() => parsePageRange("abc", 10)).toThrow(/bad token/);
  });

  it("throws on zero / non-positive page", () => {
    expect(() => parsePageRange("0", 10)).toThrow(InvalidPageRangeError);
    expect(() => parsePageRange("0", 10)).toThrow(/positive integers/);
  });

  it("attaches code + spec metadata to the error", () => {
    try {
      parsePageRange("3,3", 10);
      throw new Error("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(InvalidPageRangeError);
      expect((e as InvalidPageRangeError).code).toBe("invalid_page_range");
      expect((e as InvalidPageRangeError).name).toBe("InvalidPageRangeError");
      expect((e as InvalidPageRangeError).spec).toBe("3,3");
    }
  });
});
