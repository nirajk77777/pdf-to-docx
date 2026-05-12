// DET-03 + DET-06 — join items in a line into TextRun[].
//
// Insert a single space between consecutive items where:
//   nextItem.x - (item.x + item.width) > spaceGapFactor × avgCharWidth(item)
// avgCharWidth(item) = item.width / max(1, item.text.length).
//
// Then merge runs with identical (bold, italic, fontSize, fontName) into one
// TextRun. Per CONTEXT.md DET-06 + RESEARCH §3.5: deterministic emits only
// `text` + optional `bold` / `italic` / `href` (not fontSize/fontFamily) so
// heading + paragraph style is conveyed via heading level / body default.

import type { TextRun } from "../ast/index.js";
import type { RawTextItem } from "../extract/raw-page.js";
import type { Line } from "./cluster-lines.js";
import { DETERMINISTIC_DEFAULTS, type DeterministicOptions } from "./options.js";

function avgCharWidth(it: RawTextItem): number {
  const len = it.text.length > 0 ? it.text.length : 1;
  return it.width / len;
}

function needsSpace(prev: RawTextItem, curr: RawTextItem, gapFactor: number): boolean {
  if (prev.text.length === 0) return false;
  // If the previous item already ends with a space, do not add another.
  if (/\s$/.test(prev.text)) return false;
  if (/^\s/.test(curr.text)) return false;
  const acw = avgCharWidth(prev);
  if (acw <= 0) return false;
  const gap = curr.x - (prev.x + prev.width);
  return gap > gapFactor * acw;
}

interface RunMeta {
  bold: boolean;
  italic: boolean;
  fontSize: number;
  fontName: string;
}

function styleMatches(a: RunMeta, b: RunMeta): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.fontSize === b.fontSize &&
    a.fontName === b.fontName
  );
}

export interface JoinedRun {
  run: TextRun;
  meta: RunMeta;
  // Items contributing to this run, in left-to-right order. Used by
  // thread-hyperlinks to map back to RawTextItem bboxes.
  items: RawTextItem[];
}

/**
 * Join a clustered line's items into TextRuns (with metadata + source items).
 * The metadata + items are exposed for downstream consumers (e.g. hyperlink
 * threading); `joinLine()` returns only the runs.
 */
export function joinLineWithMeta(line: Line, opts: DeterministicOptions = {}): JoinedRun[] {
  const gapFactor = opts.spaceGapFactor ?? DETERMINISTIC_DEFAULTS.spaceGapFactor;
  const out: JoinedRun[] = [];
  for (let i = 0; i < line.items.length; i++) {
    const it = line.items[i] as RawTextItem;
    const meta: RunMeta = {
      bold: it.bold === true,
      italic: it.italic === true,
      fontSize: it.fontSize,
      fontName: it.fontName,
    };
    const space = i > 0 && needsSpace(line.items[i - 1] as RawTextItem, it, gapFactor) ? " " : "";
    const last = out[out.length - 1];
    if (last && styleMatches(last.meta, meta)) {
      last.run.text += space + it.text;
      last.items.push(it);
    } else {
      const run: TextRun = { text: space + it.text };
      if (meta.bold) run.bold = true;
      if (meta.italic) run.italic = true;
      out.push({ run, meta, items: [it] });
    }
  }
  return out;
}

export function joinLine(line: Line, opts: DeterministicOptions = {}): TextRun[] {
  return joinLineWithMeta(line, opts).map((r) => r.run);
}
