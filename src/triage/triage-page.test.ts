import { describe, expect, it } from "vitest";
import type { DrawingOp, RawPage, RawTextItem } from "../extract/index.js";
import { triagePage } from "./triage-page.js";

function tItem(over: Partial<RawTextItem> = {}): RawTextItem {
  return {
    text: "abc",
    x: 100,
    y: 0,
    width: 30,
    height: 10,
    fontName: "",
    fontSize: 10,
    bold: false,
    italic: false,
    rotated: false,
    ...over,
  };
}

function rawPage(over: Partial<RawPage> = {}): RawPage {
  return {
    pageNumber: 1,
    items: [],
    drawingOps: [],
    hasImages: false,
    pageWidth: 600,
    pageHeight: 800,
    linkAnnotations: [],
    ...over,
  };
}

// A clean page: 10 single-column ASCII items, no drawings, no images, no PUA.
function cleanPage(): RawPage {
  const items = Array.from({ length: 10 }, (_, i) =>
    tItem({ text: `line${i}`, x: 100, y: i * 12, width: 30 }),
  );
  return rawPage({ items });
}

describe("triagePage", () => {
  describe("purity", () => {
    it("returns deeply equal results for identical input + opts", () => {
      const page = cleanPage();
      const a = triagePage(page);
      const b = triagePage(page);
      expect(a).toEqual(b);
      // Different invocations must not share array references.
      expect(a.reasons).not.toBe(b.reasons);
    });
  });

  describe("clean page", () => {
    it("routes to deterministic with empty reasons", () => {
      const d = triagePage(cleanPage());
      expect(d.strategy).toBe("deterministic");
      expect(d.reasons).toEqual([]);
      expect(d.signals.textItemCount).toBe(10);
    });
  });

  describe("signal-driven routing", () => {
    it("routes scanned page (<5 items) to llm with 'scanned:' reason", () => {
      const items = [tItem(), tItem(), tItem()];
      const d = triagePage(rawPage({ items }));
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toContain("scanned: 3 text items");
    });

    it("routes multi-column page to llm with 'multi-column:' reason", () => {
      const left = Array.from({ length: 10 }, (_, i) => tItem({ x: 40 + i * 2, width: 10 }));
      const right = Array.from({ length: 10 }, (_, i) => tItem({ x: 400 + i * 2, width: 10 }));
      const d = triagePage(rawPage({ items: [...left, ...right] }));
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toContain("multi-column: 2 columns detected");
    });

    it("routes table-drawing page to llm with 'table-drawings detected'", () => {
      const drawingOps: DrawingOp[] = [
        { kind: "line", x0: 0, y0: 100, x1: 200, y1: 100 },
        { kind: "line", x0: 0, y0: 90, x1: 200, y1: 90 },
        { kind: "line", x0: 0, y0: 80, x1: 200, y1: 80 },
        { kind: "line", x0: 0, y0: 80, x1: 0, y1: 100 },
        { kind: "line", x0: 200, y0: 80, x1: 200, y1: 100 },
      ];
      // Pad text items so 'scanned' doesn't also fire.
      const items = Array.from({ length: 10 }, () => tItem());
      const d = triagePage(rawPage({ items, drawingOps }));
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toContain("table-drawings detected");
    });

    it("routes image-bearing page to llm with 'image content detected'", () => {
      const items = Array.from({ length: 10 }, () => tItem());
      const d = triagePage(rawPage({ items, hasImages: true }));
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toContain("image content detected");
    });

    it("routes rotated-text page to llm with 'rotated text detected'", () => {
      const items = Array.from({ length: 10 }, (_, i) => tItem({ rotated: i === 5 }));
      const d = triagePage(rawPage({ items }));
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toContain("rotated text detected");
    });

    it("routes PUA-heavy page to llm with 'pua-garbage:' reason", () => {
      // 10 items, each pure PUA → puaRatio = 1.0 > 0.02.
      const items = Array.from({ length: 10 }, () => tItem({ text: "\uE000\uE001\uE002" }));
      const d = triagePage(rawPage({ items }));
      expect(d.strategy).toBe("llm");
      expect(d.reasons.some((r) => r.startsWith("pua-garbage:"))).toBe(true);
      // Formatted ratio carries 4 decimal places.
      expect(d.reasons.find((r) => r.startsWith("pua-garbage:"))).toMatch(
        /^pua-garbage: ratio=1\.0000$/,
      );
    });

    it("records ALL triggered reasons (not just the first)", () => {
      const items = Array.from({ length: 10 }, (_, i) => tItem({ rotated: i === 0 }));
      const d = triagePage(rawPage({ items, hasImages: true }));
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toContain("image content detected");
      expect(d.reasons).toContain("rotated text detected");
    });
  });

  describe("overrides", () => {
    it("alwaysLLM forces 'llm' with reasons=['override:alwaysLLM'] on a clean page", () => {
      const d = triagePage(cleanPage(), { alwaysLLM: true });
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toEqual(["override:alwaysLLM"]);
    });

    it("alwaysLLM forces 'llm' even when signals would have routed there anyway", () => {
      // Image-bearing page; alwaysLLM short-circuits before signal reasons.
      const items = Array.from({ length: 10 }, () => tItem());
      const d = triagePage(rawPage({ items, hasImages: true }), { alwaysLLM: true });
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toEqual(["override:alwaysLLM"]);
    });

    it("noLLM forces 'deterministic' on a clean page with no warning", () => {
      const d = triagePage(cleanPage(), { noLLM: true });
      expect(d.strategy).toBe("deterministic");
      expect(d.reasons).toEqual(["override:noLLM"]);
    });

    it("noLLM forces 'deterministic' but warns when signals would have routed to llm", () => {
      // Multi-column page is forced deterministic; warning appended.
      const left = Array.from({ length: 10 }, (_, i) => tItem({ x: 40 + i * 2, width: 10 }));
      const right = Array.from({ length: 10 }, (_, i) => tItem({ x: 400 + i * 2, width: 10 }));
      const d = triagePage(rawPage({ items: [...left, ...right] }), { noLLM: true });
      expect(d.strategy).toBe("deterministic");
      expect(d.reasons).toEqual([
        "override:noLLM",
        "warning:forced-deterministic-with-llm-signals",
      ]);
    });

    it("alwaysLLM takes precedence over noLLM (override-first ordering)", () => {
      const d = triagePage(cleanPage(), { alwaysLLM: true, noLLM: true });
      expect(d.strategy).toBe("llm");
      expect(d.reasons).toEqual(["override:alwaysLLM"]);
    });
  });

  describe("configurable thresholds", () => {
    it("raising minColumnsForLLM lets a 2-column page route deterministic", () => {
      const left = Array.from({ length: 10 }, (_, i) => tItem({ x: 40 + i * 2, width: 10 }));
      const right = Array.from({ length: 10 }, (_, i) => tItem({ x: 400 + i * 2, width: 10 }));
      const page = rawPage({ items: [...left, ...right] });
      // Default minColumnsForLLM=2 → routes to llm.
      expect(triagePage(page).strategy).toBe("llm");
      // Raise to 3 → 2 columns no longer triggers.
      const d = triagePage(page, { minColumnsForLLM: 3 });
      expect(d.strategy).toBe("deterministic");
      expect(d.reasons).toEqual([]);
    });

    it("raising puaRatioThreshold past a page's ratio routes deterministic", () => {
      // 10 items each 1 PUA + 9 ASCII chars → puaRatio = 0.1.
      const items = Array.from({ length: 10 }, () => tItem({ text: "abcdefghi" }));
      // Default 0.02 → llm (ratio 0.1 > 0.02).
      expect(triagePage(rawPage({ items })).strategy).toBe("llm");
      // Threshold 0.5 → ratio 0.1 no longer trips it.
      const d = triagePage(rawPage({ items }), { puaRatioThreshold: 0.5 });
      expect(d.strategy).toBe("deterministic");
    });
  });

  describe("decision shape", () => {
    it("always returns the computed signals on the decision", () => {
      const items = Array.from({ length: 10 }, () => tItem());
      const d = triagePage(rawPage({ items, hasImages: true }));
      expect(d.signals.textItemCount).toBe(10);
      expect(d.signals.hasImages).toBe(true);
      expect(d.signals.estimatedColumns).toBe(1);
    });
  });
});
