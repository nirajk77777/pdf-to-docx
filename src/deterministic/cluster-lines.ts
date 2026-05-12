// DET-02 — y-band line clustering.
//
// Group RawTextItem[] into lines: two items belong to the same line iff
// |y_i - y_line| <= lineTolFactor × max(item.fontSize, line.fontSize)
// where line.fontSize is the anchor item's fontSize. Lines emitted sorted
// top-to-bottom (PDF Y-up: larger y is higher on page → descending). Within
// a line, items sort by x ascending. Rotated items are excluded.

import type { RawTextItem } from "../extract/raw-page.js";
import { DETERMINISTIC_DEFAULTS, type DeterministicOptions } from "./options.js";

export interface Line {
  items: RawTextItem[];
  y: number;
  fontSize: number;
}

export function clusterLines(
  items: ReadonlyArray<RawTextItem>,
  opts: DeterministicOptions = {},
): Line[] {
  const tolFactor = opts.lineTolFactor ?? DETERMINISTIC_DEFAULTS.lineTolFactor;

  const sorted = items
    .filter((it) => !it.rotated && Number.isFinite(it.y))
    .slice()
    .sort((a, b) => b.y - a.y);

  const lines: Line[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last !== undefined) {
      const tol = tolFactor * Math.max(it.fontSize || 0, last.fontSize || 0);
      if (Math.abs(last.y - it.y) <= tol) {
        last.items.push(it);
        continue;
      }
    }
    lines.push({ items: [it], y: it.y, fontSize: it.fontSize });
  }
  for (const line of lines) line.items.sort((a, b) => a.x - b.x);
  return lines;
}
