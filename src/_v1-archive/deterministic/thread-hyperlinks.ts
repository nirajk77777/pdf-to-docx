// DET-08 — thread link annotations into TextRun.href.
//
// For each LinkAnnotation rect, find RawTextItems whose bounding box overlaps
// it (PDF Y-up coords), then locate a TextRun whose text contains the item's
// text and set run.href = annotation.url. Mutates runs in place. No-op when
// annotations is empty.
//
// Bbox model (RESEARCH §3.7): a RawTextItem's box is
//   [x, y - height, x + width, y]
// because pdfjs item (x,y) is the baseline-left and visible glyphs extend
// DOWN from the baseline by `height`.

import type { Block, ListBlock, TextRun } from "../ast/index.js";
import type { LinkAnnotation, RawTextItem } from "../extract/raw-page.js";

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function itemBox(it: RawTextItem): Box {
  return {
    x0: it.x,
    y0: it.y - it.height,
    x1: it.x + it.width,
    y1: it.y,
  };
}

function intersects(a: Box, b: Box): boolean {
  return !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);
}

function* iterRuns(blocks: Block[]): IterableIterator<TextRun> {
  for (const block of blocks) {
    switch (block.type) {
      case "heading":
      case "paragraph":
        for (const r of block.runs) yield r;
        break;
      case "list": {
        const lb = block as ListBlock;
        for (const item of lb.items) for (const r of item.runs) yield r;
        break;
      }
      // table/image/pageBreak/horizontalRule: no runs at this level.
      default:
        break;
    }
  }
}

export function threadHyperlinks(
  blocks: Block[],
  items: ReadonlyArray<RawTextItem>,
  annotations: ReadonlyArray<LinkAnnotation>,
): void {
  if (annotations.length === 0) return;
  if (blocks.length === 0) return;

  // For each annotation, find overlapping items, then for each overlapping
  // item assign run.href on the first run whose text contains the item.text.
  for (const ann of annotations) {
    if (typeof ann.url !== "string" || ann.url.length === 0) continue;
    const annBox: Box = { x0: ann.x0, y0: ann.y0, x1: ann.x1, y1: ann.y1 };

    for (const it of items) {
      if (it.rotated) continue;
      if (typeof it.text !== "string" || it.text.length === 0) continue;
      if (!intersects(itemBox(it), annBox)) continue;

      // Walk runs and set href on the first run that contains this item text
      // and does not yet have an href (or has the same url already).
      for (const run of iterRuns(blocks)) {
        if (!run.text.includes(it.text)) continue;
        if (run.href === undefined || run.href === ann.url) {
          run.href = ann.url;
          break;
        }
      }
    }
  }
}
