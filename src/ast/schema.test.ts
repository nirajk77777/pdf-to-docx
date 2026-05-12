import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  BlockSchema,
  DocumentASTSchema,
  ListBlockSchema,
  ListStyleSchema,
  PageContentSchema,
  TextRunSchema,
} from "./schema.js";

describe("TextRunSchema", () => {
  it("accepts a plain text run", () => {
    expect(TextRunSchema.parse({ text: "hello" })).toEqual({ text: "hello" });
  });
  it("accepts all formatting flags including href", () => {
    const run = {
      text: "x",
      bold: true,
      italic: true,
      underline: true,
      strike: true,
      superscript: true,
      subscript: true,
      equation: true,
      href: "https://example.com",
    };
    expect(TextRunSchema.parse(run)).toEqual(run);
  });
});

describe("BlockSchema (discriminated union)", () => {
  it("parses a heading", () => {
    const b = { type: "heading", level: 2, runs: [{ text: "Hi", bold: true }] };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("rejects heading level 7", () => {
    expect(() => BlockSchema.parse({ type: "heading", level: 7, runs: [] })).toThrow();
  });
  it("parses a paragraph with alignment and indent", () => {
    const b = { type: "paragraph", runs: [{ text: "x" }], alignment: "center", indent: 1 };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses an ordered list", () => {
    const b = {
      type: "list",
      ordered: true,
      items: [{ runs: [{ text: "one" }], level: 0 }],
    };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses an ordered list with listStyle: lowerAlpha", () => {
    const b = {
      type: "list",
      ordered: true,
      listStyle: "lowerAlpha",
      items: [{ runs: [{ text: "a" }], level: 0 }],
    };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses an unordered (bullet) list with listStyle: bullet", () => {
    const b = {
      type: "list",
      ordered: false,
      listStyle: "bullet",
      items: [{ runs: [{ text: "x" }], level: 0 }],
    };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("rejects an invalid listStyle value", () => {
    expect(() =>
      ListBlockSchema.parse({
        type: "list",
        ordered: true,
        listStyle: "upperAlpha",
        items: [],
      }),
    ).toThrow();
  });
});

describe("ListStyleSchema", () => {
  it("accepts the 5 documented values", () => {
    for (const v of ["bullet", "decimal", "lowerAlpha", "lowerRoman", "upperRoman"]) {
      expect(ListStyleSchema.parse(v)).toBe(v);
    }
  });
  it("rejects unknown values", () => {
    expect(() => ListStyleSchema.parse("upperAlpha")).toThrow();
  });
  it("parses a table with nested blocks and span", () => {
    const b = {
      type: "table",
      rows: [
        {
          cells: [
            {
              blocks: [{ type: "paragraph", runs: [{ text: "cell" }] }],
              colSpan: 2,
              rowSpan: 1,
              header: true,
            },
          ],
        },
      ],
    };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses an image with Buffer-like data", () => {
    const b = { type: "image", data: new Uint8Array([1, 2, 3]), mimeType: "image/png" };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("parses a pageBreak", () => {
    expect(BlockSchema.parse({ type: "pageBreak" })).toEqual({ type: "pageBreak" });
  });
  it("parses a horizontalRule", () => {
    expect(BlockSchema.parse({ type: "horizontalRule" })).toEqual({ type: "horizontalRule" });
  });
  it("rejects an unknown type discriminator", () => {
    expect(() => BlockSchema.parse({ type: "unknown" })).toThrow();
  });
});

describe("PageContentSchema", () => {
  it("accepts a valid page content", () => {
    const p = {
      pageNumber: 1,
      blocks: [{ type: "paragraph", runs: [{ text: "hi" }] }],
      source: "deterministic" as const,
      confidence: 0.95,
    };
    expect(PageContentSchema.parse(p)).toEqual(p);
  });
  it("rejects confidence > 1", () => {
    expect(() =>
      PageContentSchema.parse({
        pageNumber: 1,
        blocks: [],
        source: "llm",
        confidence: 1.5,
      }),
    ).toThrow();
  });
});

describe("DocumentASTSchema", () => {
  it("accepts pages + metadata", () => {
    const doc = {
      pages: [],
      metadata: { title: "T", keywords: ["a", "b"] },
    };
    expect(DocumentASTSchema.parse(doc)).toEqual(doc);
  });
});

describe("z.toJSONSchema(BlockSchema) — callability (LCD transformation deferred to Phase 4)", () => {
  it("is callable and returns a non-null object", () => {
    // Phase 1 asserts callability only. Phase 4 will add an LCD transformer that strips
    // oneOf/anyOf/$ref/recursive cycles so the schema is acceptable to the LLM tool-use APIs.
    // `unrepresentable: "any"` maps z.instanceof(Uint8Array) → {} (any) which is acceptable
    // for Phase 1; the Phase 4 LCD transformer will substitute a base64 string schema.
    const schema = z.toJSONSchema(BlockSchema, { unrepresentable: "any" });
    expect(schema).toBeTruthy();
    expect(typeof schema).toBe("object");
    expect(schema).not.toBeNull();
  });
});
