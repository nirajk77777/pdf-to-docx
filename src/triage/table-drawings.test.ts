import { describe, expect, it } from "vitest";
import type { DrawingOp } from "../extract/index.js";
import { hasTableDrawings } from "./table-drawings.js";

function hLine(x0: number, y: number, x1: number): DrawingOp {
  return { kind: "line", x0, y0: y, x1, y1: y };
}
function vLine(x: number, y0: number, y1: number): DrawingOp {
  return { kind: "line", x0: x, y0, x1: x, y1 };
}

describe("hasTableDrawings", () => {
  it("returns true for 3 horizontal + 2 vertical lines (default thresholds)", () => {
    const ops: DrawingOp[] = [
      hLine(0, 100, 200),
      hLine(0, 90, 200),
      hLine(0, 80, 200),
      vLine(0, 80, 100),
      vLine(200, 80, 100),
    ];
    expect(hasTableDrawings(ops)).toBe(true);
  });

  it("returns false with only 2 horizontal lines", () => {
    const ops: DrawingOp[] = [
      hLine(0, 100, 200),
      hLine(0, 90, 200),
      vLine(0, 80, 100),
      vLine(100, 80, 100),
      vLine(200, 80, 100),
      vLine(300, 80, 100),
      vLine(400, 80, 100),
    ];
    expect(hasTableDrawings(ops)).toBe(false);
  });

  it("returns false with only 1 vertical line", () => {
    const ops: DrawingOp[] = [
      hLine(0, 100, 200),
      hLine(0, 90, 200),
      hLine(0, 80, 200),
      vLine(0, 80, 100),
    ];
    expect(hasTableDrawings(ops)).toBe(false);
  });

  it("returns false for an empty operator list", () => {
    expect(hasTableDrawings([])).toBe(false);
  });

  it("treats thin rects (min dim <= 1pt) as line segments", () => {
    // 3 horizontal-ish thin rects + 2 vertical-ish thin rects.
    const ops: DrawingOp[] = [
      { kind: "rect", x0: 0, y0: 100, x1: 200, y1: 100.5 },
      { kind: "rect", x0: 0, y0: 90, x1: 200, y1: 90.5 },
      { kind: "rect", x0: 0, y0: 80, x1: 200, y1: 80.5 },
      { kind: "rect", x0: 0, y0: 80, x1: 0.5, y1: 100 },
      { kind: "rect", x0: 200, y0: 80, x1: 200.5, y1: 100 },
    ];
    expect(hasTableDrawings(ops)).toBe(true);
  });

  it("ignores ordinary rectangular regions (not thin)", () => {
    const ops: DrawingOp[] = [
      { kind: "rect", x0: 0, y0: 0, x1: 100, y1: 100 },
      { kind: "rect", x0: 200, y0: 0, x1: 300, y1: 100 },
      { kind: "rect", x0: 400, y0: 0, x1: 500, y1: 100 },
      { kind: "rect", x0: 0, y0: 200, x1: 100, y1: 300 },
      { kind: "rect", x0: 200, y0: 200, x1: 300, y1: 300 },
    ];
    expect(hasTableDrawings(ops)).toBe(false);
  });

  it("honors custom thresholds", () => {
    const ops: DrawingOp[] = [
      hLine(0, 100, 200),
      hLine(0, 90, 200),
      vLine(0, 80, 100),
      vLine(100, 80, 100),
    ];
    // Default: 3H/2V → false (only 2H).
    expect(hasTableDrawings(ops)).toBe(false);
    // Loosen to 2H/2V → true.
    expect(
      hasTableDrawings(ops, { tableDrawingsMinHorizontal: 2, tableDrawingsMinVertical: 2 }),
    ).toBe(true);
  });
});
