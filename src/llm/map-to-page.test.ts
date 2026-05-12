import { describe, expect, it } from "vitest";
import { mapLlmBlocksToPageContent } from "./map-to-page.js";
import type { LlmToolInput } from "./schema.js";

type Blocks = LlmToolInput["blocks"];

describe("mapLlmBlocksToPageContent", () => {
  it("returns source:'llm' and confidence:0.85 with pageNumber preserved", () => {
    const pc = mapLlmBlocksToPageContent([], 7);
    expect(pc.source).toBe("llm");
    expect(pc.confidence).toBe(0.85);
    expect(pc.pageNumber).toBe(7);
    expect(pc.blocks).toEqual([]);
  });

  it("maps heading 1:1", () => {
    const blocks: Blocks = [{ type: "heading", level: 3, runs: [{ text: "Title", bold: true }] }];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks).toEqual([
      { type: "heading", level: 3, runs: [{ text: "Title", bold: true }] },
    ]);
  });

  it("maps paragraph (with alignment passthrough)", () => {
    const blocks: Blocks = [{ type: "paragraph", runs: [{ text: "body" }], alignment: "center" }];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks).toEqual([
      { type: "paragraph", runs: [{ text: "body" }], alignment: "center" },
    ]);
  });

  it("maps list — bullet → ordered:false, items level:0", () => {
    const blocks: Blocks = [
      {
        type: "list",
        listStyle: "bullet",
        items: [{ runs: [{ text: "a" }] }, { runs: [{ text: "b" }] }],
      },
    ];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks).toEqual([
      {
        type: "list",
        ordered: false,
        listStyle: "bullet",
        items: [
          { runs: [{ text: "a" }], level: 0 },
          { runs: [{ text: "b" }], level: 0 },
        ],
      },
    ]);
  });

  it("maps list — decimal → ordered:true", () => {
    const blocks: Blocks = [
      { type: "list", listStyle: "decimal", items: [{ runs: [{ text: "1" }] }] },
    ];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks[0]).toMatchObject({ type: "list", ordered: true, listStyle: "decimal" });
  });

  it("maps table — flat LCD cell lifts to single-paragraph AST cell", () => {
    const blocks: Blocks = [
      {
        type: "table",
        rows: [
          {
            cells: [{ runs: [{ text: "A" }], colSpan: 2 }, { runs: [{ text: "B" }] }],
          },
        ],
      },
    ];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks).toEqual([
      {
        type: "table",
        rows: [
          {
            cells: [
              {
                blocks: [{ type: "paragraph", runs: [{ text: "A" }] }],
                colSpan: 2,
              },
              {
                blocks: [{ type: "paragraph", runs: [{ text: "B" }] }],
              },
            ],
          },
        ],
      },
    ]);
  });

  it("maps image — alt → caption, data is empty Uint8Array, mimeType image/png", () => {
    const blocks: Blocks = [{ type: "image", alt: "a chart" }];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks[0]).toMatchObject({
      type: "image",
      mimeType: "image/png",
      caption: "a chart",
    });
    const img = pc.blocks[0] as { data: Uint8Array };
    expect(img.data).toBeInstanceOf(Uint8Array);
    expect(img.data.byteLength).toBe(0);
  });

  it("maps page-break → pageBreak (kebab → camel)", () => {
    const blocks: Blocks = [{ type: "page-break" }];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks).toEqual([{ type: "pageBreak" }]);
  });

  it("maps horizontal-rule → horizontalRule (kebab → camel)", () => {
    const blocks: Blocks = [{ type: "horizontal-rule" }];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks).toEqual([{ type: "horizontalRule" }]);
  });

  it("preserves block order (mapper does not sort)", () => {
    const blocks: Blocks = [
      { type: "paragraph", runs: [{ text: "first" }] },
      { type: "heading", level: 1, runs: [{ text: "second" }] },
    ];
    const pc = mapLlmBlocksToPageContent(blocks, 1);
    expect(pc.blocks.map((b) => b.type)).toEqual(["paragraph", "heading"]);
  });
});
