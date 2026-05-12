/**
 * Tokenization for faithfulness validation (VAL-01).
 *
 * Regex + normalization rules locked in
 * .planning/phases/04-llm-branch-anthropic-validate-parallel/04-CONTEXT.md
 *   §"Validator tokenization & numeric regex" (researcher decision; see
 *   04-02-PLAN.md <objective> for the lock-down summary).
 *
 * - WORD_RE: Unicode property escapes \p{L}\p{N} with /gu flag; covers
 *   Latin / CJK / Cyrillic / Greek / Arabic + apostrophe-internal words.
 * - NUMERIC_RE: -?\d[\d,]*(?:\.\d+)?%? ; thousand-commas stripped before
 *   multiset compare; trailing % retained.
 * - normalize: NFKC + lowercase (collapses ligatures, fullwidth/halfwidth,
 *   smart quotes; case-fold for recall).
 *
 * Out of scope for v1: scientific notation, currency-symbol attachment,
 * comma-decimal locales. Recalibrate in Phase 7 if corpus runs warrant.
 */

const WORD_RE = /[\p{L}\p{N}]+(?:['\p{L}\p{N}]+)*/gu;
const NUMERIC_RE = /-?\d[\d,]*(?:\.\d+)?%?/g;

export function normalize(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

export function tokens(s: string): string[] {
  return normalize(s).match(WORD_RE) ?? [];
}

export function numericTokens(s: string): string[] {
  return (s.match(NUMERIC_RE) ?? []).map((t) => t.replace(/,/g, ""));
}
