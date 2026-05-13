import { describe, expect, it } from "vitest";
import type { Block, PageContent, ParagraphBlock, TableBlock } from "../ast/index.js";
import { validatePage } from "./validate-page.js";

// ----------------------------- test helpers ------------------------------

function pc(blocks: Block[], source: "llm" | "deterministic" = "llm"): PageContent {
  return { pageNumber: 1, blocks, source, confidence: 0.85 };
}

function para(text: string): ParagraphBlock {
  return { type: "paragraph", runs: [{ text }] };
}

// ----------------------------- happy path --------------------------------

describe("validatePage (happy path)", () => {
  it("passes when llmText reproduces rawText verbatim", () => {
    const raw = "The quick brown fox jumps over the lazy dog.";
    const r = validatePage(raw, pc([para(raw)]));
    expect(r.ok).toBe(true);
    expect(r.reasons).toEqual([]);
    expect(r.checks.recall.pass).toBe(true);
    expect(r.checks.lcs.pass).toBe(true);
    expect(r.checks.numeric.pass).toBe(true);
    expect(r.checks.length.pass).toBe(true);
    expect(r.skipped).toBeUndefined();
  });
});

// ----------------------------- individual metric failures ----------------

describe("validatePage (metric failures)", () => {
  it("fails on recall below threshold (LLM drops words)", () => {
    const raw = "alpha beta gamma delta epsilon zeta eta theta iota kappa";
    const llm = "alpha beta xxx yyy zzz aaa bbb ccc ddd eee";
    const r = validatePage(raw, pc([para(llm)]));
    expect(r.checks.recall.pass).toBe(false);
    expect(r.ok).toBe(false);
    expect(r.reasons.some((x) => x.includes("recall"))).toBe(true);
  });

  it("fails on LCS when tokens are reordered but recall stays high", () => {
    // Recall = 1 (all 6 tokens present in llm) but order is fully reversed,
    // so LCS(rTok, lTok) = 1 → lcs = 1/6 ≈ 0.17 < 0.7.
    const raw = "alpha bravo charlie delta echo foxtrot";
    const llm = "foxtrot echo delta charlie bravo alpha";
    const r = validatePage(raw, pc([para(llm)]));
    expect(r.checks.recall.pass).toBe(true);
    expect(r.checks.lcs.pass).toBe(false);
    expect(r.ok).toBe(false);
    expect(r.reasons.some((x) => x.includes("lcs"))).toBe(true);
  });

  it("fails on numeric multiset mismatch", () => {
    // Same word skeleton; only the trailing number differs. Recall = 10/11,
    // LCS = 10/11 — both above defaults — but numeric multiset differs.
    const raw = "alpha beta gamma delta epsilon zeta eta theta iota kappa 100";
    const llm = "alpha beta gamma delta epsilon zeta eta theta iota kappa 200";
    const r = validatePage(raw, pc([para(llm)]));
    expect(r.checks.recall.pass).toBe(true);
    expect(r.checks.lcs.pass).toBe(true);
    expect(r.checks.numeric.pass).toBe(false);
    expect(r.checks.length.pass).toBe(true);
    expect(r.ok).toBe(false);
    expect(r.reasons).toContain("numeric multiset mismatch");
  });

  it("strips thousand-commas before numeric compare (1,234 == 1234)", () => {
    const raw = "Revenue was 1,234 dollars";
    const llm = "Revenue was 1234 dollars";
    const r = validatePage(raw, pc([para(llm)]));
    expect(r.checks.numeric.pass).toBe(true);
  });

  it("fails on length ratio too low (LLM truncated)", () => {
    const raw = `${"x".repeat(1000)} hello world foo bar baz qux quux corge`;
    const llm = "hello world";
    const r = validatePage(raw, pc([para(llm)]));
    expect(r.checks.length.pass).toBe(false);
    expect(r.checks.length.ratio).toBeLessThan(0.7);
    expect(r.reasons.some((x) => x.includes("length"))).toBe(true);
  });

  it("fails on length ratio too high (LLM expanded)", () => {
    const raw = "hello world";
    const llm = `hello world ${"padding ".repeat(200)}`;
    const r = validatePage(raw, pc([para(llm)]));
    expect(r.checks.length.pass).toBe(false);
    expect(r.checks.length.ratio).toBeGreaterThan(1.3);
  });
});

// ----------------------------- skip rules (VAL-02) -----------------------

describe("validatePage (skip rules)", () => {
  it("skips on empty rawText with reason text", () => {
    const r = validatePage("", pc([para("anything")]));
    expect(r.skipped).toBe("empty");
    expect(r.ok).toBe(true);
    expect(r.reasons).toEqual(["no validation baseline: empty raw text"]);
    expect(r.checks.recall.pass).toBe(true);
    expect(r.checks.lcs.pass).toBe(true);
    expect(r.checks.numeric.pass).toBe(true);
    expect(r.checks.length.pass).toBe(true);
  });

  it("treats whitespace-only rawText as empty", () => {
    const r = validatePage("   \n\t   ", pc([para("anything")]));
    expect(r.skipped).toBe("empty");
    expect(r.ok).toBe(true);
  });

  it("skips on PUA-heavy rawText (ratio > 0.02)", () => {
    // 3× U+E000 (BMP PUA) + 97 ASCII = ratio 0.03 > 0.02.
    const raw = `${"\u{E000}".repeat(3)}${"a".repeat(97)}`;
    const r = validatePage(raw, pc([para("placeholder")]));
    expect(r.skipped).toBe("pua");
    expect(r.ok).toBe(true);
    expect(r.reasons).toEqual(["no validation baseline: PUA ratio > 2%"]);
  });

  it("does NOT skip when PUA ratio equals 0.02 exactly (strict >)", () => {
    // 2 PUA + 98 ASCII = 0.02 exactly. Should run checks, not skip.
    const raw = `${"\u{E000}".repeat(2)}${"a".repeat(98)}`;
    const r = validatePage(raw, pc([para(raw)]));
    expect(r.skipped).toBeUndefined();
  });
});

// ----------------------------- threshold overrides (VAL-05) --------------

describe("validatePage (thresholds, VAL-05)", () => {
  it("override minRecall: page failing default 0.9 passes at 0.5", () => {
    // 10 tokens; llm has 7 in common — recall = 0.7. Word lengths chosen so
    // length ratio remains in default [0.7, 1.3] (10 tokens of 3-5 chars).
    const raw = "alpha bravo charlie delta echo foxtrot golf hotel india juliet";
    const llm = "alpha bravo charlie delta echo foxtrot golf xxxxx yyyyy zzzzz";
    const def = validatePage(raw, pc([para(llm)]));
    expect(def.ok).toBe(false);
    expect(def.checks.recall.pass).toBe(false);

    const lo = validatePage(raw, pc([para(llm)]), { minRecall: 0.5 });
    expect(lo.checks.recall.pass).toBe(true);
    expect(lo.ok).toBe(true);
  });

  it("override lengthRatioRange: page passing [0.7,1.3] fails at [0.95,1.05]", () => {
    const raw = "the quick brown fox jumps over the lazy dog and runs fast";
    const llm = "the quick brown fox jumps over the lazy dog and runs";
    const def = validatePage(raw, pc([para(llm)]));
    expect(def.ok).toBe(true);
    expect(def.checks.length.pass).toBe(true);

    const tight = validatePage(raw, pc([para(llm)]), {
      lengthRatioRange: [0.95, 1.05],
    });
    expect(tight.checks.length.pass).toBe(false);
    expect(tight.ok).toBe(false);
  });
});

// ----------------------------- source-blindness --------------------------

describe("validatePage (source-blindness)", () => {
  it("returns identical result regardless of pageContent.source", () => {
    const raw = "alpha bravo charlie delta echo";
    const fromLlm = validatePage(raw, pc([para(raw)], "llm"));
    const fromDet = validatePage(raw, pc([para(raw)], "deterministic"));
    expect(fromLlm).toEqual(fromDet);
  });
});

// ----------------------------- never-throws (VAL-03) ---------------------

describe("validatePage (never-throws, VAL-03)", () => {
  it("does not throw on empty AST (rawText is non-empty)", () => {
    expect(() =>
      validatePage("alpha bravo", {
        pageNumber: 1,
        blocks: [],
        source: "llm",
        confidence: 0,
      }),
    ).not.toThrow();
    const r = validatePage("alpha bravo", {
      pageNumber: 1,
      blocks: [],
      source: "llm",
      confidence: 0,
    });
    expect(r.ok).toBe(false);
    expect(r.reasons.length).toBeGreaterThan(0);
  });

  it("does not throw on large input (10k-word lorem)", () => {
    const word = "lorem ";
    const raw = word.repeat(10000);
    const llm = word.repeat(10000);
    expect(() => validatePage(raw, pc([para(llm)]))).not.toThrow();
  });

  it("does not throw on paragraph with zero runs", () => {
    const block: ParagraphBlock = { type: "paragraph", runs: [] };
    expect(() => validatePage("hello", pc([block]))).not.toThrow();
  });

  it("does not throw on all-numeric rawText", () => {
    expect(() => validatePage("1 2 3 4 5", pc([para("1 2 3 4 5")]))).not.toThrow();
  });
});

// ----------------------------- table flattening --------------------------

describe("validatePage (table flattening)", () => {
  it("contributes table cell text to the validator's llmText", () => {
    const table: TableBlock = {
      type: "table",
      rows: [
        {
          cells: [
            { blocks: [{ type: "paragraph", runs: [{ text: "alpha beta" }] }] },
            { blocks: [{ type: "paragraph", runs: [{ text: "gamma delta" }] }] },
          ],
        },
      ],
    };
    const r = validatePage("alpha beta gamma delta", pc([table]));
    expect(r.checks.recall.value).toBe(1);
    expect(r.checks.lcs.value).toBe(1);
    expect(r.ok).toBe(true);
  });
});
