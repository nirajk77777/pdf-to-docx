/**
 * TriageOptions — threshold knobs + override flags for triagePage.
 *
 * Defaults baked in per plan.md / Phase 3 CONTEXT.md.
 * Phase 5's `ConvertOptions` will compose this bag under `{ triage: ... }`.
 */

export interface TriageOptions {
  /** Pages with strictly fewer text items than this route to LLM (scanned). Default 5. */
  maxTextItemsForScanned?: number;
  /** Estimated column count at or above this routes to LLM (multi-column). Default 2. */
  minColumnsForLLM?: number;
  /** Gap (as fraction of pageWidth) between adjacent x-centers needed to declare 2 columns. Default 0.10. */
  columnGapPctOfPageWidth?: number;
  /** Strictly-above this PUA codepoint ratio routes to LLM. Default 0.02. */
  puaRatioThreshold?: number;
  /**
   * Reserved for future tightening (RESEARCH §3.13). Phase 2 already populates
   * `RawTextItem.rotated` as a boolean via the affine transform b/c components,
   * so v1 uses the boolean directly; the |sin θ| threshold is exposed here for
   * later corpus-driven calibration.
   */
  rotationSinThreshold?: number;
  /** Minimum horizontal line segments to count as a table drawing. Default 3. */
  tableDrawingsMinHorizontal?: number;
  /** Minimum vertical line segments to count as a table drawing. Default 2. */
  tableDrawingsMinVertical?: number;
  /** Override: force every page to "llm". */
  alwaysLLM?: boolean;
  /** Override: force every page to "deterministic". */
  noLLM?: boolean;
}

export const TRIAGE_DEFAULTS = {
  maxTextItemsForScanned: 5,
  minColumnsForLLM: 2,
  columnGapPctOfPageWidth: 0.1,
  puaRatioThreshold: 0.02,
  rotationSinThreshold: 0.02,
  tableDrawingsMinHorizontal: 3,
  tableDrawingsMinVertical: 2,
} as const satisfies Required<Omit<TriageOptions, "alwaysLLM" | "noLLM">>;
