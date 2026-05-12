// Deterministic backbone orchestrator (DET-02..09 composed).
//
// Pure composition: clusterLines → groupBlocks → classifyBlock per group
// → detectAlignment per heading/paragraph (mutated onto the block) →
// threadHyperlinks (in-place) → computeConfidence.
//
// Receives the small `signals` subset relevant to confidence directly so the
// builder is independent of the triage module (triage's full TriageDecision
// is consumed by the pipeline harness, not buildPage). Matches the
// "pure composition, explicit args" pattern in PATTERNS.md.

import type { Block, HeadingBlock, PageContent, ParagraphBlock } from "../ast/index.js";
import type { RawPage } from "../extract/raw-page.js";
import { classifyBlock } from "./classify-block.js";
import { clusterLines } from "./cluster-lines.js";
import { computeConfidence } from "./confidence.js";
import { detectAlignment } from "./detect-alignment.js";
import type { DocStats } from "./doc-stats.js";
import { groupBlocks } from "./group-blocks.js";
import type { DeterministicOptions } from "./options.js";
import { threadHyperlinks } from "./thread-hyperlinks.js";

export interface DeterministicSignals {
  hasImages: boolean;
  puaRatio: number;
}

export function buildPage(
  rawPage: RawPage,
  stats: DocStats,
  signals: DeterministicSignals,
  opts: DeterministicOptions = {},
): PageContent {
  const lines = clusterLines(rawPage.items, opts);
  const groups = groupBlocks(lines, opts);

  const blocks: Block[] = groups.map((g) => {
    const block = classifyBlock(g, stats, opts);
    if (block.type === "paragraph" || block.type === "heading") {
      const a = detectAlignment(g, rawPage.pageWidth, opts);
      if (a !== undefined) {
        // Mutating to attach optional alignment without type-cast escape hatches.
        (block as HeadingBlock | ParagraphBlock).alignment = a;
      }
    }
    return block;
  });

  threadHyperlinks(blocks, rawPage.items, rawPage.linkAnnotations);

  const confidence = computeConfidence(
    {
      hasImages: rawPage.hasImages,
      puaRatio: signals.puaRatio,
      drawingOpCount: rawPage.drawingOps.length,
    },
    opts,
  );

  return {
    pageNumber: rawPage.pageNumber,
    blocks,
    source: "deterministic",
    confidence,
  };
}
