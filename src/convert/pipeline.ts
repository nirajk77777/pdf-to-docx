// Per-page LLM attempt with one DPI-bump retry on validation failure (ORCH-03).
//
// The complete unit (render → convertPage → validate → retry-render → retry-convert
// → retry-validate) is what `convert.ts` wraps in p-limit, so concurrency caps
// in-flight ATTEMPTS, not just API calls (ORCH-02).
//
// Retry policy (CONTEXT lock):
//   - Trigger: ONLY when validatePage(...).ok === false on attempt 1.
//   - LLM errors (auth, schema-parse-fail, network-after-LangChain-retries)
//     propagate up — they are not "this page is hard."
//   - Retry always REPLACES attempt 1's PageContent (no compare-and-keep-best).
//   - If retry's validation also fails, the (second) PageContent ships in
//     the DOCX flagged. No fallback to deterministic. No second retry.

import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { PageContent } from "../ast/index.js";
import type { PdfHandle } from "../extract/index.js";
import { convertPage } from "../llm/provider-anthropic.js";
import { validatePage } from "../validate/index.js";
import type { RunContext } from "./run-context.js";

export interface ProcessLlmPageResult {
  pc: PageContent;
  flagged: boolean;
  retried: boolean;
  /**
   * Validation reasons from the final attempt (empty when validation passed
   * or noValidate was set). Surfaced into RunReport.pages for run-report
   * rendering (Plan 06-03).
   */
  validationReasons: string[];
}

export async function processLlmPage(
  ctx: RunContext,
  handle: PdfHandle,
  pageNumber: number,
  model: BaseChatModel,
  toolDef?: { name: string; description: string; schema: Record<string, unknown> },
): Promise<ProcessLlmPageResult> {
  const { llm, validate, noValidate } = ctx.options;
  const { dpi, retryDpi } = llm;

  ctx.signal?.throwIfAborted();

  // Attempt 1
  const png1 = await handle.renderPage(pageNumber, dpi);
  ctx.signal?.throwIfAborted();
  let pc = await convertPage(
    model,
    { pngBuffer: png1, pageNumber },
    ctx.signal ? { signal: ctx.signal } : undefined,
    toolDef,
  );

  if (noValidate) {
    ctx.logger?.info({ page: pageNumber, dpi, validated: false }, "llm");
    return { pc, flagged: false, retried: false, validationReasons: [] };
  }

  const rawText = await handle.getRawText(pageNumber);
  let v = validatePage(rawText, pc, validate);
  ctx.logger?.info({ page: pageNumber, dpi, ok: v.ok, reasons: v.reasons }, "validate");
  if (v.ok) return { pc, flagged: false, retried: false, validationReasons: [] };

  // Attempt 2 — re-render at retryDpi, replace unconditionally.
  ctx.signal?.throwIfAborted();
  const png2 = await handle.renderPage(pageNumber, retryDpi);
  ctx.signal?.throwIfAborted();
  pc = await convertPage(
    model,
    { pngBuffer: png2, pageNumber },
    ctx.signal ? { signal: ctx.signal } : undefined,
    toolDef,
  );
  v = validatePage(rawText, pc, validate);
  ctx.logger?.info(
    { page: pageNumber, dpi: retryDpi, ok: v.ok, reasons: v.reasons, retry: true },
    "retry",
  );
  return { pc, flagged: !v.ok, retried: true, validationReasons: v.ok ? [] : v.reasons };
}
