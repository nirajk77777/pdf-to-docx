import { describe, expect, it } from "vitest";
import type { Block } from "../ast/index.js";
import type { LinkAnnotation, RawTextItem } from "../extract/raw-page.js";
import { threadHyperlinks } from "./thread-hyperlinks.js";

function item(x: number, y: number, text: string, width = text.length * 5): RawTextItem {
  return {
    text,
    x,
    y,
    width,
    height: 10,
    fontName: "F",
    fontSize: 10,
    bold: false,
    italic: false,
    rotated: false,
  };
}

describe("threadHyperlinks", () => {
  it("sets run.href when an item overlaps an annotation rect", () => {
    const items = [item(100, 100, "example")];
    const ann: LinkAnnotation = {
      x0: 95,
      y0: 88,
      x1: 200,
      y1: 105,
      url: "https://example.com",
    };
    const blocks: Block[] = [{ type: "paragraph", runs: [{ text: "see example for details" }] }];
    threadHyperlinks(blocks, items, [ann]);
    if (blocks[0]?.type !== "paragraph") throw new Error("unreachable");
    expect(blocks[0].runs[0]?.href).toBe("https://example.com");
  });

  it("leaves runs untouched for non-overlapping annotations", () => {
    const items = [item(100, 100, "example")];
    const ann: LinkAnnotation = {
      x0: 500,
      y0: 500,
      x1: 600,
      y1: 600,
      url: "https://nope.example.com",
    };
    const blocks: Block[] = [{ type: "paragraph", runs: [{ text: "see example for details" }] }];
    threadHyperlinks(blocks, items, [ann]);
    if (blocks[0]?.type !== "paragraph") throw new Error("unreachable");
    expect(blocks[0].runs[0]?.href).toBeUndefined();
  });

  it("is a no-op when annotations is empty", () => {
    const items = [item(100, 100, "hi")];
    const blocks: Block[] = [{ type: "paragraph", runs: [{ text: "hi" }] }];
    threadHyperlinks(blocks, items, []);
    if (blocks[0]?.type !== "paragraph") throw new Error("unreachable");
    expect(blocks[0].runs[0]?.href).toBeUndefined();
  });

  it("threads into list item runs", () => {
    const items = [item(100, 100, "linked")];
    const ann: LinkAnnotation = {
      x0: 95,
      y0: 88,
      x1: 200,
      y1: 105,
      url: "https://example.com",
    };
    const blocks: Block[] = [
      {
        type: "list",
        ordered: false,
        listStyle: "bullet",
        items: [{ runs: [{ text: "a linked item" }], level: 0 }],
      },
    ];
    threadHyperlinks(blocks, items, [ann]);
    if (blocks[0]?.type !== "list") throw new Error("unreachable");
    expect(blocks[0].items[0]?.runs[0]?.href).toBe("https://example.com");
  });
});
