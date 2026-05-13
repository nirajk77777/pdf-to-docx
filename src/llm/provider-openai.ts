/**
 * OpenAI provider — thin factory + strict-mode tool definition.
 *
 * Per ROADMAP Phase 6 SC#1, this module mirrors createAnthropicChatModel
 * one-to-one. The only OpenAI-specific work is shaping the SSOT
 * LlmToolJsonSchema for strict-mode tool use via toOpenAIStrict — the Zod
 * SSOT in src/llm/schema.ts stays untouched (CONTEXT lock).
 *
 * createOpenAIChatModel: thin `new ChatOpenAI(...)` with sensible defaults
 * (model gpt-4o-mini, maxRetries 3, timeout 120s, temperature 0). API key
 * resolves opts.apiKey → OPENAI_API_KEY → friendly throw. LLM-06, LLM-09.
 *
 * SUBMIT_PAGE_TOOL_OPENAI: pre-shaped tool constant consumed by the lazy
 * resolver / convertPage caller; description matches the Anthropic tool
 * verbatim for prompt parity.
 */
import { ChatOpenAI } from "@langchain/openai";
import { LlmToolJsonSchema } from "./schema.js";
import { toOpenAIStrict } from "./to-openai-strict.js";

export interface OpenAIOpts {
  apiKey?: string;
  model?: string;
  maxRetries?: number;
  timeoutMs?: number;
}

export const SUBMIT_PAGE_TOOL_OPENAI = {
  name: "submit_page",
  description: "Emit the page content as a structured list of blocks in natural reading order.",
  schema: toOpenAIStrict(LlmToolJsonSchema),
  strict: true,
} as const;

export function createOpenAIChatModel(opts: OpenAIOpts = {}): ChatOpenAI {
  const apiKey = opts.apiKey ?? process.env["OPENAI_API_KEY"];
  if (!apiKey) {
    throw new Error("OpenAI API key missing: set OPENAI_API_KEY or pass opts.apiKey");
  }
  const model = opts.model ?? "gpt-4o-mini";
  // Newer reasoning-family models (gpt-5*, o1*, o3*) only accept the default
  // temperature; setting 0 yields a 400. Only pin temperature for legacy chat
  // models where it's still supported.
  const supportsTemperature = !/^(gpt-5|o1|o3)/i.test(model);
  return new ChatOpenAI({
    apiKey,
    model,
    maxRetries: opts.maxRetries ?? 3,
    timeout: opts.timeoutMs ?? 120_000,
    ...(supportsTemperature ? { temperature: 0 } : {}),
  });
}
