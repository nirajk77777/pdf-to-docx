/**
 * Anthropic provider — thin factory + single-page convert helper.
 *
 * Per ROADMAP Phase 4 SC#1, this module does NOT define a project-owned
 * LlmProvider interface. The contract is LangChain.js BaseChatModel /
 * ChatAnthropic + .bindTools(). LLM-01 is superseded.
 *
 * createAnthropicChatModel: thin `new ChatAnthropic(...)` with sensible
 * defaults (model claude-sonnet-4-6, maxRetries 3, timeout 120s,
 * temperature 0). API key resolves opts.apiKey → ANTHROPIC_API_KEY →
 * friendly throw. LLM-05, LLM-11.
 *
 * convertPage: binds the SSOT submit_page tool with forced tool_choice,
 * builds a HumanMessage with the typed base64 image content block + a
 * tiny per-page text prompt, invokes the bound model exactly once
 * (LLM-10), Zod-validates the returned tool_calls[0].args (LLM-04), and
 * maps to PageContent via mapLlmBlocksToPageContent.
 */
import { ChatAnthropic } from "@langchain/anthropic";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import type { PageContent } from "../ast/index.js";
import { mapLlmBlocksToPageContent } from "./map-to-page.js";
import { LlmToolInput, LlmToolJsonSchema } from "./schema.js";
import { SYSTEM_PROMPT } from "./system-prompt.js";

export interface AnthropicOpts {
  apiKey?: string;
  model?: string;
  maxRetries?: number;
  timeoutMs?: number;
}

export const SUBMIT_PAGE_TOOL = {
  name: "submit_page",
  description: "Emit the page content as a structured list of blocks in natural reading order.",
  schema: LlmToolJsonSchema,
} as const;

export function createAnthropicChatModel(opts: AnthropicOpts = {}): ChatAnthropic {
  const apiKey = opts.apiKey ?? process.env["ANTHROPIC_API_KEY"];
  if (!apiKey) {
    throw new Error("Anthropic API key missing: set ANTHROPIC_API_KEY or pass opts.apiKey");
  }
  return new ChatAnthropic({
    apiKey,
    model: opts.model ?? "claude-sonnet-4-6",
    maxRetries: opts.maxRetries ?? 3,
    clientOptions: { timeout: opts.timeoutMs ?? 120_000 },
    temperature: 0,
  });
}

function stripNulls(value: unknown): unknown {
  if (value === null) return undefined;
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const next = stripNulls(v);
      if (next !== undefined) out[k] = next;
    }
    return out;
  }
  return value;
}

export async function convertPage(
  model: BaseChatModel,
  input: { pngBuffer: Buffer; pageNumber: number },
  config?: { signal?: AbortSignal },
  toolDef: { name: string; description: string; schema: Record<string, unknown> } = SUBMIT_PAGE_TOOL,
): Promise<PageContent> {
  if (typeof model.bindTools !== "function") {
    throw new Error("Provided chat model does not implement bindTools (required for forced submit_page tool use)");
  }
  const bound = model.bindTools([toolDef], {
    tool_choice: "submit_page",
  });
  const message = new HumanMessage({
    content: [
      {
        type: "image",
        source_type: "base64",
        mimeType: "image/png",
        mime_type: "image/png",
        data: input.pngBuffer.toString("base64"),
      },
      { type: "text", text: `Extract the content of page ${input.pageNumber}.` },
    ],
  });
  const invokeConfig = config?.signal ? { signal: config.signal } : undefined;
  const ai = await bound.invoke([new SystemMessage(SYSTEM_PROMPT), message], invokeConfig);
  const call = ai.tool_calls?.[0];
  if (!call || call.name !== "submit_page") {
    throw new Error(`LLM did not call submit_page (got: ${call?.name ?? "none"})`);
  }
  const parsed = LlmToolInput.parse(stripNulls(call.args));
  return mapLlmBlocksToPageContent(parsed.blocks, input.pageNumber);
}
