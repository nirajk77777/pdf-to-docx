import { describe, expect, it } from "vitest";
import * as llm from "./index.js";

describe("src/llm barrel", () => {
  it("re-exports the documented public surface", () => {
    const names = new Set(Object.keys(llm));
    for (const k of [
      "createAnthropicChatModel",
      "convertPage",
      "SYSTEM_PROMPT",
      "LlmTextRun",
      "LlmCell",
      "LlmBlock",
      "LlmToolInput",
      "LlmToolJsonSchema",
      "mapLlmBlocksToPageContent",
    ]) {
      expect(names.has(k)).toBe(true);
    }
  });
});
