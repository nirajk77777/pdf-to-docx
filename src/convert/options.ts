/**
 * ConvertOptions — Zod schema, defaults, and deep-merge for the public
 * convert() API (API-03). Every user-facing field is optional; defaults are
 * resolved by parseConvertOptions and exposed as the ParsedOptions type that
 * RunContext + every internal helper consume.
 *
 * Notes:
 * - Sub-bag defaults (triage, deterministic) are merged shallowly via spread:
 *   user keys override defaults; missing keys keep defaults. The validate
 *   sub-bag is merged field-by-field so the lengthRatioRange tuple is
 *   replaced atomically (never spread/merged into an object).
 * - chatModel / logger / signal use z.custom duck-type predicates so the
 *   schema does not require importing the LangChain runtime class.
 * - API-03: ConvertOptionsSchema.parse() is the only trust boundary;
 *   downstream helpers consume ParsedOptions and need not re-validate.
 */

import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { z } from "zod";
import { DETERMINISTIC_DEFAULTS, type DeterministicOptions } from "../deterministic/index.js";
import type { AnthropicOpts } from "../llm/provider-anthropic.js";
import type { OpenAIOpts } from "../llm/provider-openai.js";
import { TRIAGE_DEFAULTS, type TriageOptions } from "../triage/index.js";
import type { Logger } from "./run-context.js";

// ----- duck-type predicates -----

const isChatModelLike = (v: unknown): v is BaseChatModel =>
  typeof v === "object" && v !== null && typeof (v as { invoke?: unknown }).invoke === "function";

const isLoggerLike = (v: unknown): v is Logger =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as { info?: unknown }).info === "function" &&
  typeof (v as { child?: unknown }).child === "function";

const isAbortSignal = (v: unknown): v is AbortSignal =>
  typeof v === "object" &&
  v !== null &&
  "aborted" in (v as object) &&
  typeof (v as { addEventListener?: unknown }).addEventListener === "function";

// ----- User-facing schema (everything optional) -----

const TriageInput = z
  .object({
    maxTextItemsForScanned: z.number().int().nonnegative().optional(),
    minColumnsForLLM: z.number().int().min(2).optional(),
    columnGapPctOfPageWidth: z.number().positive().optional(),
    puaRatioThreshold: z.number().min(0).max(1).optional(),
    rotationSinThreshold: z.number().min(0).max(1).optional(),
    tableDrawingsMinHorizontal: z.number().int().positive().optional(),
    tableDrawingsMinVertical: z.number().int().positive().optional(),
    alwaysLLM: z.boolean().optional(),
    noLLM: z.boolean().optional(),
  })
  .optional();

// DeterministicOptions has many numeric knobs; runtime contract is enforced
// at the deterministic module boundary. We accept any extra keys here and
// let the deep-merge pass them through.
const DeterministicInput = z.object({}).passthrough().optional();

const ValidateInput = z
  .object({
    minRecall: z.number().min(0).max(1).optional(),
    minLcs: z.number().min(0).max(1).optional(),
    lengthRatioRange: z.tuple([z.number().positive(), z.number().positive()]).optional(),
  })
  .optional();

const AnthropicInput = z
  .object({
    apiKey: z.string().optional(),
    model: z.string().optional(),
    maxRetries: z.number().int().nonnegative().optional(),
    timeoutMs: z.number().int().positive().optional(),
  })
  .optional();

const OpenAIInput = z
  .object({
    apiKey: z.string().optional(),
    model: z.string().optional(),
    maxRetries: z.number().int().nonnegative().optional(),
    timeoutMs: z.number().int().positive().optional(),
  })
  .optional();

const LlmInput = z
  .object({
    chatModel: z.custom<BaseChatModel>(isChatModelLike).optional(),
    provider: z.enum(["anthropic", "openai"]).optional(),
    anthropic: AnthropicInput,
    openai: OpenAIInput,
    dpi: z.number().int().min(72).max(600).optional(),
    retryDpi: z.number().int().min(72).max(600).optional(),
    concurrency: z.number().int().positive().optional(),
  })
  .optional();

export const ConvertOptionsSchema = z
  .object({
    triage: TriageInput,
    deterministic: DeterministicInput,
    validate: ValidateInput,
    llm: LlmInput,
    pages: z.string().optional(),
    logger: z.custom<Logger>(isLoggerLike).optional(),
    signal: z.custom<AbortSignal>(isAbortSignal).optional(),
    alwaysLLM: z.boolean().optional(),
    noLLM: z.boolean().optional(),
    noValidate: z.boolean().optional(),
  })
  .optional();

export type ConvertOptions = z.input<typeof ConvertOptionsSchema>;

// ----- Resolved defaults -----

export const CONVERT_DEFAULTS = {
  triage: { ...TRIAGE_DEFAULTS },
  deterministic: { ...DETERMINISTIC_DEFAULTS },
  validate: {
    minRecall: 0.9,
    minLcs: 0.7,
    lengthRatioRange: [0.7, 1.3] as [number, number],
  },
  llm: { dpi: 200, retryDpi: 300, concurrency: 4 },
  noValidate: false,
  alwaysLLM: false,
  noLLM: false,
} as const;

export interface ParsedOptions {
  triage: TriageOptions;
  deterministic: DeterministicOptions;
  validate: { minRecall: number; minLcs: number; lengthRatioRange: [number, number] };
  llm: {
    chatModel?: BaseChatModel;
    provider?: "anthropic" | "openai";
    anthropic?: AnthropicOpts;
    openai?: OpenAIOpts;
    dpi: number;
    retryDpi: number;
    concurrency: number;
  };
  pages?: string;
  logger?: Logger;
  signal?: AbortSignal;
  alwaysLLM: boolean;
  noLLM: boolean;
  noValidate: boolean;
}

/** Strip keys whose value is `undefined` so a `...spread` cannot overwrite a
 * defaulted key with `undefined` under exactOptionalPropertyTypes. */
function stripUndefined<T extends object>(o: T | undefined): Partial<T> {
  if (!o) return {};
  const out: Partial<T> = {};
  for (const k of Object.keys(o) as (keyof T)[]) {
    const v = o[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function parseConvertOptions(input: ConvertOptions): ParsedOptions {
  const parsed = ConvertOptionsSchema.parse(input) ?? {};
  const llmIn = parsed.llm ?? {};
  const anthropicIn = stripUndefined(llmIn.anthropic);
  const llmResolved: ParsedOptions["llm"] = {
    dpi: llmIn.dpi ?? CONVERT_DEFAULTS.llm.dpi,
    retryDpi: llmIn.retryDpi ?? CONVERT_DEFAULTS.llm.retryDpi,
    concurrency: llmIn.concurrency ?? CONVERT_DEFAULTS.llm.concurrency,
  };
  if (llmIn.chatModel !== undefined) llmResolved.chatModel = llmIn.chatModel;
  if (llmIn.anthropic !== undefined) {
    llmResolved.anthropic = anthropicIn as AnthropicOpts;
  }
  if (llmIn.openai !== undefined) {
    const openaiIn = stripUndefined(llmIn.openai);
    llmResolved.openai = openaiIn as OpenAIOpts;
  }
  if (llmIn.provider !== undefined) llmResolved.provider = llmIn.provider;
  const out: ParsedOptions = {
    triage: {
      ...CONVERT_DEFAULTS.triage,
      ...stripUndefined(parsed.triage),
    } as TriageOptions,
    deterministic: {
      ...CONVERT_DEFAULTS.deterministic,
      ...stripUndefined(parsed.deterministic as DeterministicOptions | undefined),
    } as DeterministicOptions,
    validate: {
      // tuple lengthRatioRange replaced atomically, not merged into an object.
      minRecall: parsed.validate?.minRecall ?? CONVERT_DEFAULTS.validate.minRecall,
      minLcs: parsed.validate?.minLcs ?? CONVERT_DEFAULTS.validate.minLcs,
      lengthRatioRange:
        parsed.validate?.lengthRatioRange ?? CONVERT_DEFAULTS.validate.lengthRatioRange,
    },
    llm: llmResolved,
    alwaysLLM: parsed.alwaysLLM ?? CONVERT_DEFAULTS.alwaysLLM,
    noLLM: parsed.noLLM ?? CONVERT_DEFAULTS.noLLM,
    noValidate: parsed.noValidate ?? CONVERT_DEFAULTS.noValidate,
  };
  if (parsed.pages !== undefined) out.pages = parsed.pages;
  if (parsed.logger !== undefined) out.logger = parsed.logger;
  if (parsed.signal !== undefined) out.signal = parsed.signal;
  return out;
}
