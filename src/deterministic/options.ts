// Local options bag for the deterministic backbone. Plain TypeScript types +
// `as const` defaults. No module-scope mutable state. Phase 5 may compose this
// inside a larger ConvertOptions surface.

export interface DeterministicOptions {
  headingSizeFactor?: number; // default 1.15
  headingSizeRarity?: number; // default 0.15
  maxHeadingLevels?: number; // default 6
  spaceGapFactor?: number; // default 0.3
  lineTolFactor?: number; // default 0.5
  blockGapFactor?: number; // default 1.5
  alignmentTolerancePctOfPageWidth?: number; // default 0.02
  confidenceStart?: number; // default 0.95
  confidenceFloor?: number; // default 0.5
  confidenceDecrement?: number; // default 0.10
  drawingOpDensityThreshold?: number; // default 10
}

export const DETERMINISTIC_DEFAULTS = {
  headingSizeFactor: 1.15,
  headingSizeRarity: 0.15,
  maxHeadingLevels: 6,
  spaceGapFactor: 0.3,
  lineTolFactor: 0.5,
  blockGapFactor: 1.5,
  alignmentTolerancePctOfPageWidth: 0.02,
  confidenceStart: 0.95,
  confidenceFloor: 0.5,
  confidenceDecrement: 0.1,
  drawingOpDensityThreshold: 10,
} as const satisfies Required<DeterministicOptions>;
