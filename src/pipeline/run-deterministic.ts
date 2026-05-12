// Internal end-to-end pipeline harness for Phase 3.
//
// Composes the four module surfaces — extract, triage, deterministic, generate —
// into a single function that reads a PDF and writes a DOCX. **Not exported
// from src/index.ts**: Phase 3 CONTEXT decision locks this as internal-only;
// Phase 5 owns the public convert() surface and will absorb (or wrap) this
// harness when introducing ConvertOptions/run reports.
//
// Lifecycle invariants (PATTERNS.md "Lifecycle discipline"):
//   - openPdf wrapped in try/finally with handle.close() in the top-level finally.
//   - getRawPage already cleans up the underlying pdfjs PDFPageProxy.
//   - computeDocStats called ONCE per document — heading-level mapping is
//     consistent across pages (SC#2 invariant).
//
// Triage routing (Phase 3 deterministic-only path): pages that the triage
// decision routes to strategy="deterministic" go through buildPage. Pages
// routed to strategy="llm" emit a placeholder PageContent so the pipeline
// continues; Phase 4/5 will replace this stub with a real vision-LLM call.

import { writeFile } from "node:fs/promises";
import type { DocumentAST, PageContent } from "../ast/index.js";
import { buildPage, computeDocStats, type DeterministicOptions } from "../deterministic/index.js";
import type { RawPage } from "../extract/index.js";
import { openPdf } from "../extract/index.js";
import { generateDocx } from "../generate/index.js";
import { type TriageOptions, triagePage } from "../triage/index.js";

// Structural Logger interface — both pino and pino-pretty satisfy this shape.
// We do NOT import pino so the deterministic backbone stays free of optional
// runtime deps and the pipeline remains pure-ish / testable.
export interface Logger {
  info(obj: object, msg?: string): void;
  child(bindings: object): Logger;
}

export interface RunDeterministicOptions extends DeterministicOptions {
  triage?: TriageOptions;
  logger?: Logger;
}

/**
 * Convert a PDF at `pdfPath` to a DOCX at `outPath` using the deterministic
 * backbone (with triage routing in front). Pages whose triage decision is
 * `"deterministic"` are rendered by buildPage; pages routed to `"llm"` emit
 * a placeholder PageContent (filled in by Phase 4/5).
 *
 * Internal-only — not re-exported from src/index.ts.
 */
export async function runDeterministic(
  pdfPath: string,
  outPath: string,
  opts: RunDeterministicOptions = {},
): Promise<void> {
  const handle = await openPdf(pdfPath);
  try {
    // Materialize every RawPage up front. Doing it inside try/finally keeps
    // handle.close() reachable on any failure (e.g. a page mid-stream throws).
    const rawPages: RawPage[] = [];
    for (let n = 1; n <= handle.numPages; n++) {
      rawPages.push(await handle.getRawPage(n));
    }

    // SC#2 invariant: compute doc-wide font stats ONCE so a given font size
    // maps to a stable heading level across every page.
    const stats = computeDocStats(rawPages, opts);

    const pages: PageContent[] = rawPages.map((rp) => {
      const decision = triagePage(rp, opts.triage);
      opts.logger?.info(
        {
          page: rp.pageNumber,
          strategy: decision.strategy,
          reasons: decision.reasons,
          signals: decision.signals,
        },
        "triage",
      );

      if (decision.strategy === "deterministic") {
        const pc = buildPage(
          rp,
          stats,
          {
            hasImages: decision.signals.hasImages,
            puaRatio: decision.signals.puaRatio,
          },
          opts,
        );
        opts.logger?.info({ page: rp.pageNumber, confidence: pc.confidence }, "deterministic");
        return pc;
      }

      // LLM-routed: Phase 4 will replace this with a real vision call.
      // Emit a structurally valid placeholder so the pipeline composes.
      return {
        pageNumber: rp.pageNumber,
        blocks: [],
        source: "deterministic" as const,
        confidence: 0.5,
        notes: ["llm-routed (deferred to Phase 4)"],
      };
    });

    const metadata = await handle.extractDocumentMetadata();
    const ast: DocumentAST = { pages, metadata };
    const buf = await generateDocx(ast);
    await writeFile(outPath, buf);
  } finally {
    await handle.close();
  }
}
