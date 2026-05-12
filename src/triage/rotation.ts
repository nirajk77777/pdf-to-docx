/**
 * Rotated-text detection.
 *
 * Phase 2's extractor already computes `RawTextItem.rotated` from the affine
 * transform b/c components. v1 simply returns true iff any item has the flag
 * set. The fine-grained |sin θ| threshold is reserved on TriageOptions
 * (`rotationSinThreshold`) for future tightening (RESEARCH §3.13).
 */
import type { RawTextItem } from "../extract/index.js";

export function hasRotatedText(items: ReadonlyArray<RawTextItem>): boolean {
  for (const it of items) {
    if (it.rotated === true) return true;
  }
  return false;
}
