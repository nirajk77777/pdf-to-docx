import { describe, expect, it } from "vitest";
import { normalize, numericTokens, tokens } from "./tokenize.js";

describe("tokens", () => {
  it("strips ASCII punctuation and lowercases", () => {
    expect(tokens("Hello, world!")).toEqual(["hello", "world"]);
  });

  it("keeps apostrophe-internal words intact", () => {
    expect(tokens("don't stop")).toEqual(["don't", "stop"]);
  });

  it("handles CJK + digits", () => {
    expect(tokens("北京 2026")).toEqual(["北京", "2026"]);
  });

  it("decomposes NFKC ligatures (ﬁ → fi)", () => {
    expect(tokens("ﬁeld")).toEqual(["field"]);
  });

  it("returns [] for empty string", () => {
    expect(tokens("")).toEqual([]);
  });

  it("returns [] for whitespace-only string", () => {
    expect(tokens("   \n\t   ")).toEqual([]);
  });
});

describe("numericTokens", () => {
  it("strips thousand-commas, retains percent suffix", () => {
    expect(numericTokens("Revenue $1,234.56 (+12.5%)")).toEqual(["1234.56", "12.5%"]);
  });

  it("extracts simple integers", () => {
    expect(numericTokens("page 42 of 100")).toEqual(["42", "100"]);
  });

  it("captures negative decimals and percent", () => {
    expect(numericTokens("-3.14 and 99%")).toEqual(["-3.14", "99%"]);
  });

  it("returns [] when no digits are present", () => {
    expect(numericTokens("no numbers here")).toEqual([]);
  });

  it("returns [] for empty string", () => {
    expect(numericTokens("")).toEqual([]);
  });
});

describe("normalize", () => {
  it("applies NFKC + lowercase", () => {
    expect(normalize("ﬁeld FOO")).toBe("field foo");
  });
});
