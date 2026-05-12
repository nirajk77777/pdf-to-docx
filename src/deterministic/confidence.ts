// DET-09 — per-page deterministic confidence.
//
// Start at 0.95. Subtract `confidenceDecrement` (default 0.10) for each of:
//   - hasImages
//   - drawingOpCount > drawingOpDensityThreshold (default 10)
//   - puaRatio in [0.01, 0.02] (borderline that slipped through triage)
// Floor at confidenceFloor (default 0.5). Internal assertion: returned value
// must be in [floor, 1].

import { DETERMINISTIC_DEFAULTS, type DeterministicOptions } from "./options.js";

export function computeConfidence(
  input: { hasImages: boolean; puaRatio: number; drawingOpCount: number },
  opts: DeterministicOptions = {},
): number {
  const start = opts.confidenceStart ?? DETERMINISTIC_DEFAULTS.confidenceStart;
  const floor = opts.confidenceFloor ?? DETERMINISTIC_DEFAULTS.confidenceFloor;
  const dec = opts.confidenceDecrement ?? DETERMINISTIC_DEFAULTS.confidenceDecrement;
  const density =
    opts.drawingOpDensityThreshold ?? DETERMINISTIC_DEFAULTS.drawingOpDensityThreshold;

  let c = start;
  if (input.hasImages) c -= dec;
  if (input.drawingOpCount > density) c -= dec;
  if (input.puaRatio >= 0.01 && input.puaRatio <= 0.02) c -= dec;

  const result = Math.max(floor, c);
  // Assertion-guard: with default values (start=0.95, dec=0.10, three subtractions)
  // the minimum unclamped value is 0.65; the floor (0.5) only triggers if the
  // caller overrides defaults. Result must always lie in [floor, 1].
  if (result < floor || result > 1) {
    throw new Error(
      `computeConfidence: result ${result} out of bounds [${floor}, 1] (start=${start}, dec=${dec})`,
    );
  }
  return result;
}
