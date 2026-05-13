import { describe, expect, it } from "vitest";
import type { RawTextItem } from "../extract/raw-page.js";
import { clusterLines } from "./cluster-lines.js";

function mk(x: number, y: number, text = "x", fontSize = 10, rotated = false): RawTextItem {
  return {
    text,
    x,
    y,
    width: text.length,
    height: fontSize,
    fontName: "F",
    fontSize,
    bold: false,
    italic: false,
    rotated,
  };
}

describe("clusterLines", () => {
  it("clusters items at the same y into one line", () => {
    const items = [mk(0, 100, "a"), mk(10, 100, "b"), mk(20, 100, "c")];
    const lines = clusterLines(items);
    expect(lines.length).toBe(1);
    expect(lines[0]?.items.map((i) => i.text)).toEqual(["a", "b", "c"]);
  });

  it("clusters items within 0.5×fontSize of the line anchor", () => {
    // fontSize 10 → tol = 5 → y=100 and y=104 same line; y=110 distinct.
    const items = [mk(0, 100, "a"), mk(10, 104, "b"), mk(0, 110, "c")];
    const lines = clusterLines(items);
    expect(lines.length).toBe(2);
    expect(lines[0]?.items.map((i) => i.text)).toEqual(["c"]); // top of page (largest y)
    expect(lines[1]?.items.map((i) => i.text)).toEqual(["a", "b"]);
  });

  it("splits items that are far apart", () => {
    const items = [mk(0, 100, "a"), mk(0, 50, "b")];
    const lines = clusterLines(items);
    expect(lines.length).toBe(2);
  });

  it("excludes rotated items", () => {
    const items = [mk(0, 100, "a"), mk(10, 100, "rot", 10, true)];
    const lines = clusterLines(items);
    expect(lines.length).toBe(1);
    expect(lines[0]?.items.map((i) => i.text)).toEqual(["a"]);
  });

  it("sorts items within a line by x ascending", () => {
    const items = [mk(30, 100, "c"), mk(10, 100, "a"), mk(20, 100, "b")];
    const lines = clusterLines(items);
    expect(lines[0]?.items.map((i) => i.text)).toEqual(["a", "b", "c"]);
  });
});
