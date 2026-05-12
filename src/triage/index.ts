/**
 * src/triage/ barrel.
 *
 * Phase 3 CONTEXT.md decision: this module is internal to the package — it is
 * NOT re-exported from src/index.ts. Phase 5 owns the public API surface and
 * will decide whether to expose triage directly or via convert() options.
 */

export type { TriageOptions } from "./options.js";
export { TRIAGE_DEFAULTS } from "./options.js";
export type { TriageSignals } from "./signals.js";
export { computeSignals } from "./signals.js";
export type { TriageDecision } from "./triage-page.js";
export { triagePage } from "./triage-page.js";
