/**
 * renderHumanReport — pure function that turns a RunReport into a
 * human-readable per-page table + summary line for the CLI's default
 * (non --json) stdout output. API-05.
 *
 * Scope: rendering only. No side effects, no console writes, no logger
 * interaction. The CLI binary writes the returned string to stdout.
 *
 * Format invariants (locked by 06-CONTEXT.md):
 * - Header row first.
 * - One row per page with columns: Page / Strategy / Conf / Flags / Reasons.
 * - Confidence formatted to 2 decimal places.
 * - Empty flags or reasons render as "-".
 * - Reasons truncated to keep rows scannable in 80-col terminals.
 * - Summary line wording:
 *     "Converted N pages: D deterministic, L LLM (R retried, F flagged) in TIMEms → <outputPath>"
 *   R and F are derived from .length of RunReport.pagesRetried / pagesFlagged
 *   (they are page-number arrays, not counts).
 */

import type { RunReport } from "../index.js";

const COLUMNS = ["Page", "Strategy", "Conf", "Flags", "Reasons"] as const;
const WIDTHS: readonly [number, number, number, number, number] = [6, 13, 6, 20, 40];
const REASONS_WIDTH = WIDTHS[4];

export function renderHumanReport(report: RunReport, outputPath: string): string {
  const rows: string[][] = [Array.from(COLUMNS)];
  for (const p of report.pages) {
    rows.push([
      String(p.pageNumber),
      p.strategy,
      p.confidence.toFixed(2),
      p.flags.length ? p.flags.join(",") : "-",
      truncate(p.reasons.length ? p.reasons.join("; ") : "-", REASONS_WIDTH),
    ]);
  }
  const lines = rows.map((r) => r.map((c, i) => c.padEnd(WIDTHS[i] ?? 0)).join("  "));
  const retried = report.pagesRetried.length;
  const flagged = report.pagesFlagged.length;
  const summary = `Converted ${report.pagesTotal} pages: ${report.pagesDeterministic} deterministic, ${report.pagesLlm} LLM (${retried} retried, ${flagged} flagged) in ${report.totalDurationMs}ms → ${outputPath}`;
  return [...lines, "", summary].join("\n");
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}
