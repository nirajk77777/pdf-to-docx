/**
 * Single-pass signal aggregator: RawPage → TriageSignals.
 *
 * Composes the four primitive signal detectors plus the boolean
 * `RawPage.hasImages` flag (already extracted in Phase 2).
 *
 * DoS mitigation (T-03-04, PUA buffer cap): the concatenated-text buffer used
 * for puaRatio is soft-capped at PUA_TEXT_CAP characters. Pathological pages
 * with millions of glyphs would otherwise allocate unbounded memory; a 200k
 * sample is statistically valid for the 2% threshold.
 */
import type { RawPage } from "../extract/index.js";
import { estimateColumns } from "./columns.js";
import type { TriageOptions } from "./options.js";
import { puaRatio } from "./pua.js";
import { hasTableDrawings } from "./table-drawings.js";

const PUA_TEXT_CAP = 200_000;

export interface TriageSignals {
  textItemCount: number;
  hasRotatedText: boolean;
  estimatedColumns: number;
  hasTableDrawings: boolean;
  hasImages: boolean;
  puaRatio: number;
}

export function computeSignals(rawPage: RawPage, opts?: TriageOptions): TriageSignals {
  // Single pass over items: count, rotation, capped text buffer.
  let rotated = false;
  const parts: string[] = [];
  let bufLen = 0;
  for (const it of rawPage.items) {
    if (it.rotated === true) rotated = true;
    if (bufLen < PUA_TEXT_CAP) {
      const remaining = PUA_TEXT_CAP - bufLen;
      const chunk = it.text.length > remaining ? it.text.slice(0, remaining) : it.text;
      parts.push(chunk);
      bufLen += chunk.length;
    }
  }
  const textBuf = parts.join("");

  return {
    textItemCount: rawPage.items.length,
    hasRotatedText: rotated,
    estimatedColumns: estimateColumns(rawPage.items, rawPage.pageWidth, opts),
    hasTableDrawings: hasTableDrawings(rawPage.drawingOps, opts),
    hasImages: rawPage.hasImages,
    puaRatio: puaRatio(textBuf),
  };
}
