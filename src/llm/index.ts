/**
 * src/llm/ barrel.
 *
 * Phase 4 CONTEXT decision: this module is internal to the package — it is
 * NOT re-exported from src/index.ts. Phase 5 owns the public API surface
 * and will decide whether to expose convertPage / createAnthropicChatModel
 * via the convert() entry point.
 */

export { mapLlmBlocksToPageContent } from "./map-to-page.js";
export type { AnthropicOpts } from "./provider-anthropic.js";
export {
  convertPage,
  createAnthropicChatModel,
  SUBMIT_PAGE_TOOL,
} from "./provider-anthropic.js";
export type { OpenAIOpts } from "./provider-openai.js";
export { createOpenAIChatModel, SUBMIT_PAGE_TOOL_OPENAI } from "./provider-openai.js";
export type { LlmBlockInput, LlmCellInput, LlmTextRunInput } from "./schema.js";
export { LlmBlock, LlmCell, LlmTextRun, LlmToolInput, LlmToolJsonSchema } from "./schema.js";
export { SYSTEM_PROMPT } from "./system-prompt.js";
export { toOpenAIStrict } from "./to-openai-strict.js";
