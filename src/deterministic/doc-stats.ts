// DET-01 — document-level font statistics.
//
// Pure function over RawPage[]: collects every text item's fontSize, computes
// the exact two-pass median, then derives a sorted-descending headingSizes
// bucket. A size s belongs to headingSizes iff s > factor × median AND its
// rounded-frequency is < rarity of all items. Sizes are rounded to 0.5pt to
// absorb pdfjs jitter and so identical visual sizes collapse into one bucket.
//
// Computed ONCE per document. Heading levels become consistent doc-wide.

import type { RawPage, RawTextItem } from "../extract/raw-page.js";
import { DETERMINISTIC_DEFAULTS, type DeterministicOptions } from "./options.js";

export interface DocStats {
  medianFontSize: number;
  // Sorted descending. Index 0 → H1, index 1 → H2, ... index 5 → H6 (cap at 6).
  headingSizes: number[];
}

function isFiniteFontSize(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

function roundHalfPt(s: number): number {
  return Math.round(s * 2) / 2;
}

function median(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = n >> 1;
  if (n % 2 === 1) return sorted[mid] as number;
  return ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

export function computeDocStatsFromFontSizes(
  perPageFontSizes: ReadonlyArray<ReadonlyArray<number>>,
  opts: DeterministicOptions = {},
): DocStats {
  const factor = opts.headingSizeFactor ?? DETERMINISTIC_DEFAULTS.headingSizeFactor;
  const rarity = opts.headingSizeRarity ?? DETERMINISTIC_DEFAULTS.headingSizeRarity;
  const maxLevels = opts.maxHeadingLevels ?? DETERMINISTIC_DEFAULTS.maxHeadingLevels;

  const sizes: number[] = [];
  for (const page of perPageFontSizes) {
    for (const s of page) {
      if (isFiniteFontSize(s)) sizes.push(s);
    }
  }
  if (sizes.length === 0) {
    return { medianFontSize: 0, headingSizes: [] };
  }

  const sorted = [...sizes].sort((a, b) => a - b);
  const medianFontSize = median(sorted);

  // Frequency by rounded size.
  const freq: Map<number, number> = new Map();
  for (const s of sizes) {
    const r = roundHalfPt(s);
    freq.set(r, (freq.get(r) ?? 0) + 1);
  }

  const total = sizes.length;
  const candidates: number[] = [];
  for (const [rounded, count] of freq) {
    if (rounded > factor * medianFontSize && count / total < rarity) {
      candidates.push(rounded);
    }
  }
  candidates.sort((a, b) => b - a);
  const headingSizes = candidates.slice(0, maxLevels);

  return { medianFontSize, headingSizes };
}

export function computeDocStats(
  pages: ReadonlyArray<RawPage>,
  opts: DeterministicOptions = {},
): DocStats {
  const perPage = pages.map((p) =>
    (p.items as ReadonlyArray<RawTextItem>).map((it) => it.fontSize),
  );
  return computeDocStatsFromFontSizes(perPage, opts);
}
