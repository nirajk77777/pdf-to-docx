import { describe, expect, it } from "vitest";
import { SYSTEM_PROMPT } from "./system-prompt.js";

describe("SYSTEM_PROMPT", () => {
  it("contains Rule 1 (exact text / no paraphrasing) verbatim", () => {
    expect(SYSTEM_PROMPT).toContain(
      "Reproduce exact text — no paraphrasing, no normalization, no typo correction.",
    );
  });
  it("contains Rule 2 (natural reading order, finish one column before the next) verbatim", () => {
    expect(SYSTEM_PROMPT).toContain(
      "Emit blocks in natural reading order — finish one column before moving to the next.",
    );
  });
  it("contains Rule 3 (skip page artifacts) verbatim", () => {
    expect(SYSTEM_PROMPT).toContain(
      "Skip page artifacts — page numbers, running headers, running footers, watermarks.",
    );
  });
});
