/**
 * Column count estimation via x-center histogram gap analysis.
 *
 * v1 contract: returns 1 or 2 only — "≥3 columns" collapses to 2 (still routes
 * the page to LLM via triage). RESEARCH §3.10.
 *
 * Pure function — no I/O, no module-scope mutation.
 */
import type { RawTextItem } from "../extract/index.js";
import { TRIAGE_DEFAULTS, type TriageOptions } from "./options.js";

const MIN_ITEMS_FOR_COLUMN_DETECT = 10;

export function estimateColumns(
  items: ReadonlyArray<RawTextItem>,
  pageWidth: number,
  opts?: TriageOptions,
): number {
  if (items.length < MIN_ITEMS_FOR_COLUMN_DETECT) return 1;
  if (!(pageWidth > 0)) return 1;

  const gapPct = opts?.columnGapPctOfPageWidth ?? TRIAGE_DEFAULTS.columnGapPctOfPageWidth;
  const threshold = gapPct * pageWidth;

  // Collect x-centers; copy then sort so we don't mutate caller's array.
  const centers: number[] = [];
  for (const it of items) {
    centers.push(it.x + it.width / 2);
  }
  centers.sort((a, b) => a - b);

  let maxGap = 0;
  let prev = centers[0] ?? 0;
  for (let i = 1; i < centers.length; i++) {
    const cur = centers[i] ?? prev;
    const gap = cur - prev;
    if (gap > maxGap) maxGap = gap;
    prev = cur;
  }

  return maxGap > threshold ? 2 : 1;
}
