import { describe, expect, it } from "vitest";
import { computeConfidence } from "./confidence.js";

describe("computeConfidence", () => {
  it("returns 0.95 with no signals", () => {
    expect(computeConfidence({ hasImages: false, puaRatio: 0, drawingOpCount: 0 })).toBeCloseTo(
      0.95,
      10,
    );
  });

  it("subtracts 0.10 when hasImages is true", () => {
    expect(computeConfidence({ hasImages: true, puaRatio: 0, drawingOpCount: 0 })).toBeCloseTo(
      0.85,
      10,
    );
  });

  it("subtracts 0.10 when drawingOpCount > 10", () => {
    expect(computeConfidence({ hasImages: false, puaRatio: 0, drawingOpCount: 11 })).toBeCloseTo(
      0.85,
      10,
    );
  });

  it("does NOT subtract when drawingOpCount === 10 (strict >)", () => {
    expect(computeConfidence({ hasImages: false, puaRatio: 0, drawingOpCount: 10 })).toBeCloseTo(
      0.95,
      10,
    );
  });

  it("subtracts 0.10 when puaRatio is in [0.01, 0.02]", () => {
    expect(computeConfidence({ hasImages: false, puaRatio: 0.015, drawingOpCount: 0 })).toBeCloseTo(
      0.85,
      10,
    );
  });

  it("does NOT subtract when puaRatio is < 0.01", () => {
    expect(computeConfidence({ hasImages: false, puaRatio: 0.005, drawingOpCount: 0 })).toBeCloseTo(
      0.95,
      10,
    );
  });

  it("combines all decrements and stays >= floor 0.5", () => {
    const v = computeConfidence({ hasImages: true, puaRatio: 0.02, drawingOpCount: 100 });
    expect(v).toBeGreaterThanOrEqual(0.5);
    expect(v).toBeCloseTo(0.65, 10);
  });

  it("clamps to floor when overridden decrement would push below", () => {
    const v = computeConfidence(
      { hasImages: true, puaRatio: 0.02, drawingOpCount: 100 },
      { confidenceDecrement: 0.4 },
    );
    expect(v).toBe(0.5);
  });
});
