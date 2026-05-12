// Integration test for convert() — noLLM end-to-end against the Phase 3
// showcase fixture (replaces the deleted src/pipeline/run-deterministic.test.ts
// for the SC#1 end-to-end coverage at the public API boundary).

import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { convert } from "../convert.js";

const FIXTURE = path.resolve(
  import.meta.dirname,
  "../../tests/fixtures/pdf/deterministic-showcase.pdf",
);

let work: string;
beforeAll(() => {
  work = mkdtempSync(path.join(tmpdir(), "p2d-convert-"));
});
afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

describe("convert (noLLM end-to-end)", () => {
  it("converts a clean PDF to a non-empty DOCX with noLLM:true", async () => {
    const out = path.join(work, "noLlm.docx");
    const report = await convert(FIXTURE, out, { noLLM: true });
    expect(report.pagesTotal).toBeGreaterThan(0);
    expect(report.pagesLlm).toBe(0);
    expect(report.pagesDeterministic).toBe(report.pagesTotal);
    expect(report.pagesFlagged).toEqual([]);
    expect(report.pagesRetried).toEqual([]);
    expect(report.totalDurationMs).toBeGreaterThanOrEqual(0);
    expect(statSync(out).size).toBeGreaterThan(0);
  });

  it("respects --pages subset (1-2 only)", async () => {
    const out = path.join(work, "subset.docx");
    const report = await convert(FIXTURE, out, { noLLM: true, pages: "1-2" });
    expect(report.pagesTotal).toBe(2);
    expect(report.pagesDeterministic).toBe(2);
    expect(statSync(out).size).toBeGreaterThan(0);
  });

  it("rejects out-of-range page spec with InvalidPageRangeError", async () => {
    const out = path.join(work, "bad.docx");
    await expect(convert(FIXTURE, out, { noLLM: true, pages: "1-99999" })).rejects.toThrow(/99999/);
  });
});
