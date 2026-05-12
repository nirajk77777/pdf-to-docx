// DET-04 — block grouping.
//
// Two adjacent lines belong to the same block when (a) dominant (bold, italic,
// fontSize, fontName) match AND (b) vertical gap < blockGapFactor × line height.
// Any line whose first item text begins with a list-marker regex forces its
// own new block group (matches DET-05's "markers force own block").
//
// Pure function. No pdfjs imports. Module-scope regexes compiled in markers.ts.

import type { RawTextItem } from "../extract/raw-page.js";
import type { Line } from "./cluster-lines.js";
import { detectMarker } from "./markers.js";
import { DETERMINISTIC_DEFAULTS, type DeterministicOptions } from "./options.js";

export interface BlockGroup {
  lines: Line[];
  dominantFontSize: number;
  dominantBold: boolean;
  dominantItalic: boolean;
  dominantFontName: string;
}

interface Dominant {
  fontSize: number;
  bold: boolean;
  italic: boolean;
  fontName: string;
}

function computeDominant(items: ReadonlyArray<RawTextItem>): Dominant {
  // "Dominant" = the style of the majority of items (by item count). Ties
  // broken by total width. We pick the most-frequent (fontSize, fontName,
  // bold, italic) tuple.
  if (items.length === 0) {
    return { fontSize: 0, bold: false, italic: false, fontName: "" };
  }
  const buckets: Map<string, { count: number; width: number; sample: Dominant }> = new Map();
  for (const it of items) {
    const key = `${it.fontSize}|${it.fontName}|${it.bold ? 1 : 0}|${it.italic ? 1 : 0}`;
    const b = buckets.get(key);
    if (b !== undefined) {
      b.count++;
      b.width += it.width;
    } else {
      buckets.set(key, {
        count: 1,
        width: it.width,
        sample: {
          fontSize: it.fontSize,
          bold: it.bold === true,
          italic: it.italic === true,
          fontName: it.fontName,
        },
      });
    }
  }
  let best = {
    count: -1,
    width: -1,
    sample: { fontSize: 0, bold: false, italic: false, fontName: "" },
  };
  for (const b of buckets.values()) {
    if (b.count > best.count || (b.count === best.count && b.width > best.width)) {
      best = b;
    }
  }
  return best.sample;
}

function lineDominant(line: Line): Dominant {
  return computeDominant(line.items);
}

function lineHasMarker(line: Line): boolean {
  const first = line.items[0];
  if (!first) return false;
  return detectMarker(first.text) !== null;
}

export function groupBlocks(
  lines: ReadonlyArray<Line>,
  opts: DeterministicOptions = {},
): BlockGroup[] {
  const gapFactor = opts.blockGapFactor ?? DETERMINISTIC_DEFAULTS.blockGapFactor;
  const groups: BlockGroup[] = [];

  for (const line of lines) {
    const dom = lineDominant(line);
    const forceNew = lineHasMarker(line);

    const last = groups[groups.length - 1];
    if (
      last !== undefined &&
      !forceNew &&
      last.dominantFontSize === dom.fontSize &&
      last.dominantBold === dom.bold &&
      last.dominantItalic === dom.italic &&
      last.dominantFontName === dom.fontName
    ) {
      const prev = last.lines[last.lines.length - 1] as Line;
      // PDF Y-up: vertical "gap" between two adjacent lines is prev.y - line.y.
      const lineH = Math.max(prev.fontSize || 0, line.fontSize || 0);
      const gap = prev.y - line.y;
      if (gap > 0 && gap < gapFactor * lineH) {
        last.lines.push(line);
        continue;
      }
    }
    groups.push({
      lines: [line],
      dominantFontSize: dom.fontSize,
      dominantBold: dom.bold,
      dominantItalic: dom.italic,
      dominantFontName: dom.fontName,
    });
  }
  return groups;
}
