/**
 * Unit tests for renderHumanReport — pure function that turns a RunReport
 * into the human-readable per-page table + summary line printed to stdout
 * by the CLI in its default (non --json) mode. API-05.
 */
import { describe, expect, it } from "vitest";
import type { RunReport } from "../index.js";
import { renderHumanReport } from "./render-report.js";

function makeReport(overrides: Partial<RunReport> = {}): RunReport {
  return {
    pagesTotal: 2,
    pagesDeterministic: 1,
    pagesLlm: 1,
    pagesFlagged: [],
    pagesRetried: [],
    totalDurationMs: 1234,
    pages: [
      {
        pageNumber: 1,
        strategy: "deterministic",
        confidence: 0.92,
        flags: [],
        reasons: [],
      },
      {
        pageNumber: 2,
        strategy: "llm",
        confidence: 0.85,
        flags: ["retried"],
        reasons: ["multi-column"],
      },
    ],
    ...overrides,
  };
}

describe("renderHumanReport", () => {
  it("starts with the header row as the first line", () => {
    const out = renderHumanReport(makeReport(), "out.docx");
    const firstLine = out.split("\n")[0];
    expect(firstLine).toContain("Page");
    expect(firstLine).toContain("Strategy");
    expect(firstLine).toContain("Conf");
    expect(firstLine).toContain("Flags");
    expect(firstLine).toContain("Reasons");
  });

  it("renders one row per page with strategy + formatted confidence", () => {
    const out = renderHumanReport(makeReport(), "out.docx");
    expect(out).toMatch(/^\s*1\s/m);
    expect(out).toMatch(/^\s*2\s/m);
    expect(out).toContain("deterministic");
    expect(out).toContain("llm");
    expect(out).toContain("0.92");
    expect(out).toContain("0.85");
  });

  it("renders empty flags and reasons as a single dash", () => {
    const out = renderHumanReport(makeReport(), "out.docx");
    // Page 1 has empty flags + empty reasons; both columns must render "-".
    const line1 = out.split("\n").find((l) => /^\s*1\s/.test(l));
    expect(line1).toBeDefined();
    // Two dashes in the row (one for flags, one for reasons).
    expect((line1 as string).match(/(^|\s)-(\s|$)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it("truncates long reasons with an ellipsis", () => {
    const longReason =
      "this is a very long reason string that absolutely exceeds the forty-character truncation budget";
    const report = makeReport({
      pages: [
        {
          pageNumber: 1,
          strategy: "llm",
          confidence: 0.5,
          flags: [],
          reasons: [longReason],
        },
      ],
      pagesTotal: 1,
      pagesDeterministic: 0,
      pagesLlm: 1,
    });
    const out = renderHumanReport(report, "out.docx");
    expect(out).toContain("…");
  });

  it("includes the locked summary line wording", () => {
    const out = renderHumanReport(makeReport({ totalDurationMs: 1234 }), "out.docx");
    expect(out).toContain("Converted 2 pages: 1 deterministic, 1 LLM");
    expect(out).toContain("(0 retried, 0 flagged)");
    expect(out).toContain("1234ms");
  });

  it("interpolates the output path with an arrow", () => {
    const out = renderHumanReport(makeReport(), "some/where/out.docx");
    expect(out).toContain("→ some/where/out.docx");
  });

  it("renders flagged/retried counts from the page-number arrays", () => {
    const report = makeReport({
      pagesFlagged: [2, 5],
      pagesRetried: [2],
    });
    const out = renderHumanReport(report, "out.docx");
    expect(out).toContain("(1 retried, 2 flagged)");
  });

  it("is a pure function — identical input yields identical output", () => {
    const a = renderHumanReport(makeReport(), "out.docx");
    const b = renderHumanReport(makeReport(), "out.docx");
    expect(a).toBe(b);
  });
});
