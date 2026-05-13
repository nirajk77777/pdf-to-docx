// Opt-in live test: drives convert() through a real Anthropic call.
// Skipped automatically when ANTHROPIC_API_KEY is not set.

import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { convert } from "../convert.js";

const RUN_LIVE = !!process.env["ANTHROPIC_API_KEY"];
const FIXTURE = path.resolve(
  import.meta.dirname,
  "../../tests/fixtures/pdf/deterministic-showcase.pdf",
);

describe.skipIf(!RUN_LIVE)("convert (live Anthropic, opt-in)", () => {
  let work: string;
  beforeAll(() => {
    work = mkdtempSync(path.join(tmpdir(), "p2d-live-"));
  });
  afterAll(() => {
    rmSync(work, { recursive: true, force: true });
  });

  it("converts a 2-page fixture through real Anthropic and writes a DOCX", async () => {
    const out = path.join(work, "live.docx");
    const report = await convert(FIXTURE, out, {
      alwaysLLM: true,
      pages: "1-2",
      llm: { concurrency: 2 },
    });
    expect(report.pagesLlm).toBe(2);
    expect(statSync(out).size).toBeGreaterThan(0);
  }, 120_000);
});
