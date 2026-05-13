// DET-07 — left / center / right alignment heuristic for a BlockGroup.
//
// Compute median leftMargin (min item.x per line) and median rightMargin
// (pageWidth - max(item.x + item.width) per line). Tolerance defaults to
// 2% of pageWidth. Rules:
//   - leftMargin ≤ tol AND rightMargin > tol → "left"
//   - rightMargin ≤ tol AND leftMargin > tol → "right"
//   - |leftMargin - rightMargin| ≤ tol AND both > tol → "center"
//   - else undefined (omit alignment field on the block)

import type { Alignment } from "../ast/index.js";
import type { BlockGroup } from "./group-blocks.js";
import { DETERMINISTIC_DEFAULTS, type DeterministicOptions } from "./options.js";

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  if (sorted.length % 2 === 1) return sorted[mid] as number;
  return ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

export function detectAlignment(
  group: BlockGroup,
  pageWidth: number,
  opts: DeterministicOptions = {},
): Alignment | undefined {
  if (!Number.isFinite(pageWidth) || pageWidth <= 0) return undefined;
  const tolPct =
    opts.alignmentTolerancePctOfPageWidth ??
    DETERMINISTIC_DEFAULTS.alignmentTolerancePctOfPageWidth;
  const tol = pageWidth * tolPct;

  const leftMargins: number[] = [];
  const rightMargins: number[] = [];
  for (const line of group.lines) {
    if (line.items.length === 0) continue;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    for (const it of line.items) {
      if (it.x < minX) minX = it.x;
      const r = it.x + it.width;
      if (r > maxX) maxX = r;
    }
    leftMargins.push(minX);
    rightMargins.push(pageWidth - maxX);
  }
  if (leftMargins.length === 0) return undefined;

  const left = median(leftMargins);
  const right = median(rightMargins);

  const leftFlush = left <= tol;
  const rightFlush = right <= tol;
  if (leftFlush && !rightFlush) return "left";
  if (rightFlush && !leftFlush) return "right";
  if (!leftFlush && !rightFlush && Math.abs(left - right) <= tol) return "center";
  return undefined;
}
