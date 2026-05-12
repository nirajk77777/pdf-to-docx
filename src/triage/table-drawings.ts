/**
 * Table-drawing detector: classifies DrawingOps as horizontal/vertical line
 * segments and returns true iff there are enough of each to look like a table.
 *
 * RESEARCH §3.11. v1 thresholds: ≥3 horizontal AND ≥2 vertical.
 *
 *   - For `kind: "line"`: classify by the dx/dy of its bbox.
 *   - For `kind: "rect"`: a sufficiently thin rect (min(width,height) <= 1pt)
 *     is treated as a line segment (constructPath emits some lines as bbox
 *     rects; PATTERNS §"src/extract/raw-page.ts" Phase 3 widened to emit lines
 *     directly, but legacy thin rects still occur).
 */
import type { DrawingOp } from "../extract/index.js";
import { TRIAGE_DEFAULTS, type TriageOptions } from "./options.js";

const LINE_DEGENERATE_PT = 1;
const LINE_MIN_LENGTH_PT = 1;

export function hasTableDrawings(
  drawingOps: ReadonlyArray<DrawingOp>,
  opts?: TriageOptions,
): boolean {
  const minH = opts?.tableDrawingsMinHorizontal ?? TRIAGE_DEFAULTS.tableDrawingsMinHorizontal;
  const minV = opts?.tableDrawingsMinVertical ?? TRIAGE_DEFAULTS.tableDrawingsMinVertical;

  let horizontal = 0;
  let vertical = 0;
  for (const op of drawingOps) {
    const dx = Math.abs(op.x1 - op.x0);
    const dy = Math.abs(op.y1 - op.y0);
    if (op.kind === "line") {
      if (dy <= LINE_DEGENERATE_PT && dx > LINE_MIN_LENGTH_PT) horizontal++;
      else if (dx <= LINE_DEGENERATE_PT && dy > LINE_MIN_LENGTH_PT) vertical++;
    } else {
      // rect — treat very thin rects as lines
      const minDim = Math.min(dx, dy);
      const maxDim = Math.max(dx, dy);
      if (minDim <= LINE_DEGENERATE_PT && maxDim > LINE_MIN_LENGTH_PT) {
        if (dy <= LINE_DEGENERATE_PT) horizontal++;
        else vertical++;
      }
    }
    if (horizontal >= minH && vertical >= minV) return true;
  }
  return horizontal >= minH && vertical >= minV;
}
