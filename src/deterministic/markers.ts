// Shared list-marker regex bank. Compile once at module scope. The order of
// detection matters — see classify-block / group-blocks: unordered first, then
// roman before alpha so "i." doesn't get misclassified, decimal last.
//
// `upperAlpha` collapses to listStyle "decimal" per Phase 3 CONTEXT.md.

import type { ListStyle } from "../ast/index.js";

export const UNORDERED_RE = /^[•●◦▪▫■□–—\-*]\s+/;
export const ORDERED_LOWER_ROMAN_RE =
  /^(?:\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x)\)|(?:i|ii|iii|iv|v|vi|vii|viii|ix|x)[.)])\s+/;
export const ORDERED_UPPER_ROMAN_RE =
  /^(?:\((?:I|II|III|IV|V|VI|VII|VIII|IX|X)\)|(?:I|II|III|IV|V|VI|VII|VIII|IX|X)[.)])\s+/;
export const ORDERED_LOWER_ALPHA_RE = /^(?:\([a-z]\)|[a-z][.)])\s+/;
export const ORDERED_UPPER_ALPHA_RE = /^(?:\([A-Z]\)|[A-Z][.)])\s+/;
export const ORDERED_DECIMAL_RE = /^(?:\(\d+\)|\d+[.)])\s+/;

export interface MarkerMatch {
  matched: RegExp;
  ordered: boolean;
  listStyle: ListStyle;
  /** Length in characters of the matched marker (including trailing whitespace). */
  matchLength: number;
}

/**
 * Detect a leading list marker. Returns null when no marker matches.
 * Order: unordered → lowerRoman → upperRoman → lowerAlpha → upperAlpha → decimal.
 */
interface MarkerSpec {
  re: RegExp;
  ordered: boolean;
  listStyle: ListStyle;
}

// Detection order: unordered → lowerRoman → upperRoman → lowerAlpha → upperAlpha → decimal.
// Roman before alpha so "i." resolves to roman, not alpha.
// upperAlpha collapses to listStyle "decimal" per CONTEXT.md.
const MARKER_SPECS: ReadonlyArray<MarkerSpec> = [
  { re: UNORDERED_RE, ordered: false, listStyle: "bullet" },
  { re: ORDERED_LOWER_ROMAN_RE, ordered: true, listStyle: "lowerRoman" },
  { re: ORDERED_UPPER_ROMAN_RE, ordered: true, listStyle: "upperRoman" },
  { re: ORDERED_LOWER_ALPHA_RE, ordered: true, listStyle: "lowerAlpha" },
  { re: ORDERED_UPPER_ALPHA_RE, ordered: true, listStyle: "decimal" },
  { re: ORDERED_DECIMAL_RE, ordered: true, listStyle: "decimal" },
];

export function detectMarker(text: string): MarkerMatch | null {
  for (const spec of MARKER_SPECS) {
    const m = spec.re.exec(text);
    if (m !== null) {
      return {
        matched: spec.re,
        ordered: spec.ordered,
        listStyle: spec.listStyle,
        matchLength: m[0].length,
      };
    }
  }
  return null;
}
