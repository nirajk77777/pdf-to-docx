/**
 * triagePage — pure routing decision per page.
 *
 * Override-first precedence (CONTEXT.md "Triage signals + thresholds"):
 *   1. alwaysLLM → strategy "llm", reasons=["override:alwaysLLM"]
 *   2. noLLM     → strategy "deterministic"; appends
 *                  "warning:forced-deterministic-with-llm-signals" if signals
 *                  would otherwise have routed the page to LLM.
 *   3. Otherwise: any single triggering signal pushes to "llm" and records a
 *      human-readable reason; an empty reasons[] means a clean deterministic
 *      page.
 *
 * Purity: same RawPage + same opts → identical TriageDecision. No I/O, no
 * logging, no module-scope mutable state. Phase 5's orchestrator owns the
 * pino-side logging of the returned decision.
 */
import type { RawPage } from "../extract/index.js";
import { TRIAGE_DEFAULTS, type TriageOptions } from "./options.js";
import { computeSignals, type TriageSignals } from "./signals.js";

export interface TriageDecision {
  strategy: "deterministic" | "llm";
  reasons: string[];
  signals: TriageSignals;
}

type MergedThresholds = {
  -readonly [K in keyof typeof TRIAGE_DEFAULTS]: number;
};

function wouldOtherwiseRouteToLLM(s: TriageSignals, t: MergedThresholds): boolean {
  return (
    s.textItemCount < t.maxTextItemsForScanned ||
    s.estimatedColumns >= t.minColumnsForLLM ||
    s.hasTableDrawings ||
    s.hasImages ||
    s.hasRotatedText ||
    s.puaRatio > t.puaRatioThreshold
  );
}

export function triagePage(rawPage: RawPage, opts: TriageOptions = {}): TriageDecision {
  const merged: MergedThresholds = { ...TRIAGE_DEFAULTS, ...opts };
  const signals = computeSignals(rawPage, merged);

  // Override-first precedence.
  if (opts.alwaysLLM === true) {
    return { strategy: "llm", reasons: ["override:alwaysLLM"], signals };
  }
  if (opts.noLLM === true) {
    const reasons: string[] = ["override:noLLM"];
    if (wouldOtherwiseRouteToLLM(signals, merged)) {
      reasons.push("warning:forced-deterministic-with-llm-signals");
    }
    return { strategy: "deterministic", reasons, signals };
  }

  // Signal-driven routing — every triggered signal records a reason.
  const reasons: string[] = [];
  if (signals.textItemCount < merged.maxTextItemsForScanned) {
    reasons.push(`scanned: ${signals.textItemCount} text items`);
  }
  if (signals.estimatedColumns >= merged.minColumnsForLLM) {
    reasons.push(`multi-column: ${signals.estimatedColumns} columns detected`);
  }
  if (signals.hasTableDrawings) {
    reasons.push("table-drawings detected");
  }
  if (signals.hasImages) {
    reasons.push("image content detected");
  }
  if (signals.hasRotatedText) {
    reasons.push("rotated text detected");
  }
  if (signals.puaRatio > merged.puaRatioThreshold) {
    reasons.push(`pua-garbage: ratio=${signals.puaRatio.toFixed(4)}`);
  }

  const strategy: TriageDecision["strategy"] = reasons.length > 0 ? "llm" : "deterministic";
  return { strategy, reasons, signals };
}
