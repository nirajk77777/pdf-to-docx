/**
 * Opt-in live integration test (LLM-06).
 *
 * Skipped by default. To run locally:
 *   OPENAI_API_KEY=sk-... pnpm vitest run src/llm/provider-openai.live.test.ts
 *
 * NOT part of per-PR CI by default; QUAL-07 CI smoke job runs this when
 * repo secrets are present. Sends one tiny PNG fixture to OpenAI with the
 * real prompt + strict-mode tool and asserts the round-trip returns ≥1
 * Zod-valid block.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { convertPage } from "./provider-anthropic.js";
import { createOpenAIChatModel, SUBMIT_PAGE_TOOL_OPENAI } from "./provider-openai.js";

const SKIP = !process.env["OPENAI_API_KEY"];

describe.skipIf(SKIP)("convertPage (OpenAI live)", () => {
  it("returns a Zod-valid PageContent for the single-page PNG fixture", async () => {
    const fixturePath = path.resolve(
      import.meta.dirname,
      "../../tests/fixtures/png/single-page.png",
    );
    const pngBuffer = readFileSync(fixturePath);
    const baseModel = createOpenAIChatModel();
    // Pre-bind the OpenAI-strict tool so convertPage's default Anthropic-shaped
    // tool is bypassed (Pattern A from RESEARCH.md).
    const model = baseModel.bindTools([SUBMIT_PAGE_TOOL_OPENAI], {
      tool_choice: "submit_page",
    }) as unknown as Parameters<typeof convertPage>[0];
    const pc = await convertPage(model, { pngBuffer, pageNumber: 1 });
    expect(pc.source).toBe("llm");
    expect(pc.confidence).toBe(0.85);
    expect(pc.pageNumber).toBe(1);
    expect(pc.blocks.length).toBeGreaterThanOrEqual(1);
  }, 120_000);
});
