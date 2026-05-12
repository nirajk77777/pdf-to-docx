/**
 * Opt-in live integration test (LLM-05).
 *
 * Skipped by default. To run locally:
 *   ANTHROPIC_API_KEY=sk-... pnpm test src/llm/provider-anthropic.live.test.ts
 *
 * NOT part of per-PR CI. Sends one tiny PNG fixture to Anthropic with the
 * real prompt + tool and asserts the round-trip returns ≥1 Zod-valid block.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { convertPage, createAnthropicChatModel } from "./provider-anthropic.js";

const SKIP = !process.env["ANTHROPIC_API_KEY"];

describe.skipIf(SKIP)("convertPage (live)", () => {
  it("returns a Zod-valid PageContent for the single-page PNG fixture", async () => {
    const fixturePath = path.resolve(
      import.meta.dirname,
      "../../tests/fixtures/png/single-page.png",
    );
    const pngBuffer = readFileSync(fixturePath);
    const model = createAnthropicChatModel();
    const pc = await convertPage(model, { pngBuffer, pageNumber: 1 });
    expect(pc.source).toBe("llm");
    expect(pc.confidence).toBe(0.85);
    expect(pc.pageNumber).toBe(1);
    expect(pc.blocks.length).toBeGreaterThanOrEqual(1);
  }, 120_000);
});
