// Public convert() entry — the single internal pipeline composing extract,
// triage, deterministic, llm, validate, and generate behind one async function.
//
// Lifecycle (Phase 2/3 discipline preserved):
//   - openPdf wrapped in try/finally with handle.close() in the top-level finally.
//   - getRawPage/renderPage already clean up pdfjs page proxies internally.
//   - Doc-stats computed ONCE per (subset) — heading levels consistent within
//     the converted DOCX (SC#2 invariant).
//
// Concurrency (ORCH-02, ORCH-04):
//   - pLimit(opts.llm.concurrency) constructed INSIDE convert(); never module-level.
//   - The closure passed to limit(...) is the full per-page LLM attempt
//     (processLlmPage), so the concurrency cap applies to in-flight attempts
//     including retries — NOT just the network call.
//   - Deterministic pages bypass the limiter (CPU-bound, instantaneous).
//   - Concurrent convert() calls are structurally isolated: zero module globals,
//     per-call pLimit, per-call RunContext.
//
// AbortSignal (Pattern 8):
//   - opts.signal listener calls limit.clearQueue() to drop queued tasks.
//   - signal.throwIfAborted() at every long-running boundary in processLlmPage.
//   - Forwarded into convertPage's RunnableConfig (Plan 02 widening).

import { writeFile } from "node:fs/promises";
import pLimit from "p-limit";
import type { DocumentAST, PageContent } from "./ast/index.js";
import { type ConvertOptions, parseConvertOptions } from "./convert/options.js";
import { parsePageRange } from "./convert/page-range.js";
import { processLlmPage } from "./convert/pipeline.js";
import type { RunContext } from "./convert/run-context.js";
import { buildPage, computeDocStatsFromFontSizes } from "./deterministic/index.js";
import { openPdf } from "./extract/index.js";
import { generateDocx } from "./generate/index.js";
import { createAnthropicChatModel } from "./llm/provider-anthropic.js";
import { type TriageOptions, triagePage } from "./triage/index.js";

export type { ConvertOptions } from "./convert/options.js";

export interface RunReport {
  pagesTotal: number;
  pagesDeterministic: number;
  pagesLlm: number;
  pagesFlagged: number[];
  pagesRetried: number[];
  totalDurationMs: number;
}

export async function convert(
  input: string,
  output: string,
  options?: ConvertOptions,
): Promise<RunReport> {
  const start = Date.now();
  const opts = parseConvertOptions(options);
  const ctx: RunContext = opts.signal
    ? { options: opts, signal: opts.signal, ...(opts.logger ? { logger: opts.logger } : {}) }
    : { options: opts, ...(opts.logger ? { logger: opts.logger } : {}) };

  // Forward top-level alwaysLLM/noLLM into triage sub-bag so callers don't
  // need to write `{ triage: { noLLM: true } }`. Top-level wins on conflict.
  const triageOpts: TriageOptions = {
    ...opts.triage,
    ...(opts.alwaysLLM ? { alwaysLLM: true } : {}),
    ...(opts.noLLM ? { noLLM: true } : {}),
  };

  const handle = await openPdf(input);
  try {
    // 1. Resolve page subset (parsePageRange throws InvalidPageRangeError for bad specs).
    const pageIndices = opts.pages
      ? parsePageRange(opts.pages, handle.numPages)
      : Array.from({ length: handle.numPages }, (_, i) => i + 1);

    // 2. Pass 1 — collect font-size projections for doc-wide stats (bounded memory).
    const perPageFontSizes: number[][] = [];
    for (const n of pageIndices) {
      ctx.signal?.throwIfAborted();
      const raw = await handle.getRawPage(n);
      perPageFontSizes.push(
        raw.items.map((it) => it.fontSize).filter((s): s is number => Number.isFinite(s) && s > 0),
      );
    }
    const stats = computeDocStatsFromFontSizes(perPageFontSizes, opts.deterministic);

    // 3. Pass 2 — fetch RawPage again for triage + processing.
    const decisions = await Promise.all(
      pageIndices.map(async (n) => {
        const raw = await handle.getRawPage(n);
        const decision = triagePage(raw, triageOpts);
        ctx.logger?.info(
          {
            page: n,
            strategy: decision.strategy,
            reasons: decision.reasons,
            signals: decision.signals,
          },
          "triage",
        );
        return { n, raw, decision };
      }),
    );

    // 4. Lazily resolve LLM chat model only if any page routes to LLM.
    const needsLlm = decisions.some((d) => d.decision.strategy === "llm");
    const model = needsLlm
      ? (opts.llm.chatModel ?? createAnthropicChatModel(opts.llm.anthropic))
      : undefined;

    // 5. p-limit + AbortSignal wiring.
    const limit = pLimit(opts.llm.concurrency);
    const abortHandler = () => {
      limit.clearQueue();
    };
    ctx.signal?.addEventListener("abort", abortHandler, { once: true });

    // 6. Per-page execution; sparse-array-fill preserves user-specified order.
    const pageContents: (PageContent | undefined)[] = new Array(pageIndices.length);
    let pagesDeterministic = 0;
    let pagesLlm = 0;
    const pagesFlagged: number[] = [];
    const pagesRetried: number[] = [];

    try {
      await Promise.all(
        decisions.map(({ n, raw, decision }, i) => {
          if (decision.strategy === "deterministic") {
            const pc = buildPage(
              raw,
              stats,
              {
                hasImages: decision.signals.hasImages,
                puaRatio: decision.signals.puaRatio,
              },
              opts.deterministic,
            );
            ctx.logger?.info({ page: n, confidence: pc.confidence }, "deterministic");
            pageContents[i] = pc;
            pagesDeterministic++;
            return Promise.resolve();
          }

          return limit(async () => {
            // model is defined here because needsLlm was true.
            const result = await processLlmPage(ctx, handle, n, model as NonNullable<typeof model>);
            pageContents[i] = result.pc;
            pagesLlm++;
            if (result.retried) pagesRetried.push(n);
            if (result.flagged) pagesFlagged.push(n);
          });
        }),
      );
    } finally {
      ctx.signal?.removeEventListener("abort", abortHandler);
    }

    // 7. Emit DOCX (generator iterates ast.pages in ARRAY order).
    const metadata = await handle.extractDocumentMetadata();
    const ast: DocumentAST = {
      pages: pageContents as PageContent[],
      metadata,
    };
    const buf = await generateDocx(ast);
    await writeFile(output, buf);

    return {
      pagesTotal: pageIndices.length,
      pagesDeterministic,
      pagesLlm,
      pagesFlagged: pagesFlagged.sort((a, b) => a - b),
      pagesRetried: pagesRetried.sort((a, b) => a - b),
      totalDurationMs: Date.now() - start,
    };
  } finally {
    await handle.close();
  }
}
