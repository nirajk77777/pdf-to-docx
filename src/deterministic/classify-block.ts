// DET-05 — classify a BlockGroup into a heading / list / paragraph Block.
//
// Marker-prefixed (per detectMarker) → ListBlock with listStyle; marker is
// stripped from the first run's text (run preserved, not deleted).
// Heading rule: dominant fontSize ∈ stats.headingSizes AND
//   (total item count ≤ 8 OR group.dominantBold === true).
// Otherwise → ParagraphBlock.

import type { Block, ListItem, TextRun } from "../ast/index.js";
import type { DocStats } from "./doc-stats.js";
import type { BlockGroup } from "./group-blocks.js";
import { joinLineWithMeta } from "./join-line.js";
import { detectMarker } from "./markers.js";
import { DETERMINISTIC_DEFAULTS, type DeterministicOptions } from "./options.js";

const HEADING_ITEM_COUNT_LIMIT = 8;

function roundHalfPt(s: number): number {
  return Math.round(s * 2) / 2;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function totalItems(group: BlockGroup): number {
  let n = 0;
  for (const l of group.lines) n += l.items.length;
  return n;
}

function stripMarkerFromRuns(runs: TextRun[], strip: number): TextRun[] {
  if (strip <= 0 || runs.length === 0) return runs;
  const first = runs[0] as TextRun;
  const newText = first.text.slice(strip);
  // Preserve the run object; do not delete even if empty.
  return [{ ...first, text: newText }, ...runs.slice(1)];
}

export function classifyBlock(
  group: BlockGroup,
  stats: DocStats,
  opts: DeterministicOptions = {},
): Block {
  const maxLevels = opts.maxHeadingLevels ?? DETERMINISTIC_DEFAULTS.maxHeadingLevels;

  // 1) List? — check the first line's first item for a marker.
  const firstLine = group.lines[0];
  if (firstLine && firstLine.items.length > 0) {
    const head = firstLine.items[0] as { text: string };
    const marker = detectMarker(head.text);
    if (marker) {
      // Each line becomes a ListItem. Strip the marker only from the first
      // line's first run (RESEARCH.md DET-05 + CONTEXT.md "marker stripping").
      // Per CONTEXT v1: flat lists, level 0 throughout.
      const items: ListItem[] = group.lines.map((line, idx) => {
        const joined = joinLineWithMeta(line, opts);
        let runs: TextRun[] = joined.map((j) => j.run);
        if (idx === 0) runs = stripMarkerFromRuns(runs, marker.matchLength);
        return { runs, level: 0 };
      });
      return {
        type: "list",
        ordered: marker.ordered,
        listStyle: marker.listStyle,
        items,
      };
    }
  }

  // 2) Heading? — dominant size in headingSizes AND (≤8 items OR all-bold).
  const dominantSize = roundHalfPt(group.dominantFontSize);
  const headingIdx = stats.headingSizes.findIndex((h) => roundHalfPt(h) === dominantSize);
  const itemCount = totalItems(group);
  if (headingIdx !== -1 && (itemCount <= HEADING_ITEM_COUNT_LIMIT || group.dominantBold)) {
    const runs: TextRun[] = [];
    for (const line of group.lines) {
      const joined = joinLineWithMeta(line, opts);
      // Between lines, insert a space to avoid concatenating two words from
      // adjacent lines (the joiner only handles intra-line spacing).
      if (runs.length > 0 && joined.length > 0) {
        const last = runs[runs.length - 1] as TextRun;
        if (!/\s$/.test(last.text)) last.text += " ";
      }
      for (const j of joined) runs.push(j.run);
    }
    const level = clamp(headingIdx + 1, 1, maxLevels) as 1 | 2 | 3 | 4 | 5 | 6;
    return { type: "heading", level, runs };
  }

  // 3) Paragraph default.
  const runs: TextRun[] = [];
  for (const line of group.lines) {
    const joined = joinLineWithMeta(line, opts);
    if (runs.length > 0 && joined.length > 0) {
      const last = runs[runs.length - 1] as TextRun;
      if (!/\s$/.test(last.text)) last.text += " ";
    }
    for (const j of joined) runs.push(j.run);
  }
  return { type: "paragraph", runs };
}
