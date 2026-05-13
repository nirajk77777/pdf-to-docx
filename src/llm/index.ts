/**
 * src/llm/ barrel.
 *
 * Phase 4 CONTEXT decision: this module is internal to the package — it is
 * NOT re-exported from src/index.ts.
 *
 * Phase 8 (08-02): the Anthropic provider (convertPage, createAnthropicChatModel,
 * SUBMIT_PAGE_TOOL) was archived together with the v1 ast / map-to-page /
 * system-prompt modules it depends on. It will be rebuilt against the v2
 * geometry AST in Phase 13. The OpenAI primitives + the Zod LLM schema +
 * the OpenAI-strict transform stay live because they have no v1-ast coupling.
 */

export type { OpenAIOpts } from "./provider-openai.js";
export { createOpenAIChatModel, SUBMIT_PAGE_TOOL_OPENAI } from "./provider-openai.js";
export type { LlmBlockInput, LlmCellInput, LlmTextRunInput } from "./schema.js";
export { LlmBlock, LlmCell, LlmTextRun, LlmToolInput, LlmToolJsonSchema } from "./schema.js";
export { toOpenAIStrict } from "./to-openai-strict.js";
