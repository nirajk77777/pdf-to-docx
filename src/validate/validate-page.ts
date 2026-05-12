/**
 * validatePage — pure faithfulness validation (VAL-01, VAL-02, VAL-03, VAL-05).
 *
 * Implements ROADMAP Phase 4 SC#4 — the independent hallucination-defense
 * layer that lets the Phase 5 orchestrator decide whether to re-render at
 * higher DPI without owning the metric math itself.
 *
 * Contract (CONTEXT.md §"Validator surface"):
 *   - Pure: same (rawText, pageContent, opts) → same ValidationResult.
 *     No I/O. No logging. No mutation of `pageContent`.
 *   - Source-blind: NEVER branches on `pageContent.source`. Phase 5 may call
 *     this on deterministic pages too.
 *   - Flag-don't-fail (VAL-03): NEVER throws on any input — even degenerate
 *     AST (empty blocks, mismatched length, all-numeric, CJK).
 *
 * Four metrics (VAL-01):
 *   - recall:  |rTok ∩ lSet| / |rTok|                    (token recall)
 *   - lcs:     LCS(rTok, lTok) / |rTok|                  (ordered LCS recall, ROUGE-L)
 *   - numeric: multiset(rNum) === multiset(lNum)         (after thousand-comma strip)
 *   - length:  llmText.length / rawText.length in [lo,hi]
 *
 * Skip rules (VAL-02 — precedence order):
 *   1. `rawText.trim().length === 0` → skipped: "empty", ok: true.
 *   2. `puaRatio(rawText) > 0.02`     → skipped: "pua",   ok: true.
 *   3. Else compute all four metrics.
 *
 * Thresholds (VAL-05): defaults locked by plan.md / CLAUDE.md
 *   minRecall: 0.9, minLcs: 0.7, lengthRatioRange: [0.7, 1.3].
 */

import type { Block, PageContent } from "../ast/index.js";
import { puaRatio } from "../triage/pua.js";
import { numericTokens, tokens } from "./tokenize.js";

const VALIDATE_DEFAULTS = {
  minRecall: 0.9,
  minLcs: 0.7,
  lengthRatioRange: [0.7, 1.3] as [number, number],
} as const;

export interface ValidateOptions {
  minRecall?: number;
  minLcs?: number;
  lengthRatioRange?: [number, number];
}

export interface ValidationResult {
  ok: boolean;
  skipped?: "empty" | "pua";
  checks: {
    recall: { value: number; threshold: number; pass: boolean };
    lcs: { value: number; threshold: number; pass: boolean };
    numeric: { value: boolean; pass: boolean };
    length: { ratio: number; range: [number, number]; pass: boolean };
  };
  reasons: string[];
}

export function validatePage(
  rawText: string,
  pageContent: PageContent,
  opts: ValidateOptions = {},
): ValidationResult {
  const minRecall = opts.minRecall ?? VALIDATE_DEFAULTS.minRecall;
  const minLcs = opts.minLcs ?? VALIDATE_DEFAULTS.minLcs;
  const [lo, hi] = opts.lengthRatioRange ?? VALIDATE_DEFAULTS.lengthRatioRange;

  // Skip rule 1: empty raw text (no validation baseline).
  if (rawText.trim().length === 0) {
    return skipResult("empty", minRecall, minLcs, [lo, hi]);
  }

  // Skip rule 2: PUA-heavy raw text (text-extraction garbage; not a baseline).
  if (puaRatio(rawText) > 0.02) {
    return skipResult("pua", minRecall, minLcs, [lo, hi]);
  }

  const llmText = pageContentToText(pageContent);

  const rTok = tokens(rawText);
  const lTok = tokens(llmText);
  const rNum = numericTokens(rawText);
  const lNum = numericTokens(llmText);

  // Recall: tokens in raw that survive in llm output.
  const lSet = new Set(lTok);
  const inter = rTok.filter((t) => lSet.has(t)).length;
  const recall = rTok.length === 0 ? 1 : inter / rTok.length;

  // Ordered LCS recall (ROUGE-L recall against raw tokens).
  const lcsLen = lcsLength(rTok, lTok);
  const lcs = rTok.length === 0 ? 1 : lcsLen / rTok.length;

  // Numeric multiset equality (commas already stripped by numericTokens).
  const numericOk = multisetEqual(rNum, lNum);

  // Length ratio (UTF-16 code units; both sides are JS strings).
  const ratio = rawText.length === 0 ? 1 : llmText.length / rawText.length;

  const recallPass = recall >= minRecall;
  const lcsPass = lcs >= minLcs;
  const numericPass = numericOk;
  const lengthPass = ratio >= lo && ratio <= hi;

  const reasons: string[] = [];
  if (!recallPass) {
    reasons.push(`recall ${recall.toFixed(2)} < ${minRecall}`);
  }
  if (!lcsPass) {
    reasons.push(`lcs ${lcs.toFixed(2)} < ${minLcs}`);
  }
  if (!numericPass) {
    reasons.push("numeric multiset mismatch");
  }
  if (!lengthPass) {
    reasons.push(`length ratio ${ratio.toFixed(2)} outside [${lo}, ${hi}]`);
  }

  return {
    ok: reasons.length === 0,
    checks: {
      recall: { value: recall, threshold: minRecall, pass: recallPass },
      lcs: { value: lcs, threshold: minLcs, pass: lcsPass },
      numeric: { value: numericOk, pass: numericPass },
      length: { ratio, range: [lo, hi], pass: lengthPass },
    },
    reasons,
  };
}

// ----------------------------- module-private -----------------------------

function skipResult(
  kind: "empty" | "pua",
  minRecall: number,
  minLcs: number,
  range: [number, number],
): ValidationResult {
  const reason =
    kind === "empty"
      ? "no validation baseline: empty raw text"
      : "no validation baseline: PUA ratio > 2%";
  return {
    ok: true,
    skipped: kind,
    checks: {
      recall: { value: 0, threshold: minRecall, pass: true },
      lcs: { value: 0, threshold: minLcs, pass: true },
      numeric: { value: true, pass: true },
      length: { ratio: 0, range, pass: true },
    },
    reasons: [reason],
  };
}

/**
 * Length of the longest common subsequence between two token arrays.
 * O(m·n) DP with two rolling Int32Array rows.
 */
function lcsLength(a: string[], b: string[]): number {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;
  let prev = new Int32Array(n + 1);
  let curr = new Int32Array(n + 1);
  for (let i = 1; i <= m; i++) {
    const ai = a[i - 1];
    for (let j = 1; j <= n; j++) {
      if (ai === b[j - 1]) {
        curr[j] = (prev[j - 1] ?? 0) + 1;
      } else {
        const up = prev[j] ?? 0;
        const left = curr[j - 1] ?? 0;
        curr[j] = up >= left ? up : left;
      }
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
    // zero the row we're about to overwrite
    for (let k = 0; k <= n; k++) curr[k] = 0;
  }
  return prev[n] ?? 0;
}

/**
 * Multiset equality on string arrays. O(n) Map-based count compare.
 */
function multisetEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const counts = new Map<string, number>();
  for (const x of a) counts.set(x, (counts.get(x) ?? 0) + 1);
  for (const y of b) {
    const c = counts.get(y);
    if (c === undefined || c === 0) return false;
    counts.set(y, c - 1);
  }
  for (const c of counts.values()) {
    if (c !== 0) return false;
  }
  return true;
}

/**
 * Flatten a PageContent AST to a single text string for validator input.
 *
 * - heading / paragraph: concatenated run text.
 * - list: each item's run text on its own line.
 * - table: walk rows → cells → cell.blocks recursively (AST cells nest blocks,
 *   unlike the LCD's flat cell schema).
 * - image / pageBreak / horizontalRule: skipped (no text contribution).
 *
 * Defensive against degenerate input (missing arrays / undefined runs) —
 * NEVER throws (VAL-03).
 */
function pageContentToText(pc: PageContent): string {
  if (pc?.blocks == null) return "";
  const lines: string[] = [];
  collectBlocks(pc.blocks, lines);
  return lines.join("\n");
}

function collectBlocks(blocks: readonly Block[], out: string[]): void {
  for (const block of blocks) {
    switch (block.type) {
      case "heading":
      case "paragraph":
        out.push((block.runs ?? []).map((r) => r?.text ?? "").join(""));
        break;
      case "list":
        for (const item of block.items ?? []) {
          out.push((item.runs ?? []).map((r) => r?.text ?? "").join(""));
        }
        break;
      case "table":
        for (const row of block.rows ?? []) {
          for (const cell of row.cells ?? []) {
            collectBlocks(cell.blocks ?? [], out);
          }
        }
        break;
      case "image":
      case "pageBreak":
      case "horizontalRule":
        // No text contribution.
        break;
      default:
        // Unknown variant — flag-don't-fail: skip silently.
        break;
    }
  }
}
