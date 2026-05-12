import { describe, expect, it } from "vitest";
import { LlmBlock, LlmToolInput, LlmToolJsonSchema } from "./schema.js";

describe("LlmBlock (discriminated union)", () => {
  it("parses heading", () => {
    const b = { type: "heading", level: 2, runs: [{ text: "Hi", bold: true }] };
    expect(LlmBlock.parse(b)).toEqual(b);
  });
  it("parses paragraph", () => {
    const b = { type: "paragraph", runs: [{ text: "x" }], alignment: "center" };
    expect(LlmBlock.parse(b)).toEqual(b);
  });
  it("parses list", () => {
    const b = {
      type: "list",
      listStyle: "bullet",
      items: [{ runs: [{ text: "one" }] }],
    };
    expect(LlmBlock.parse(b)).toEqual(b);
  });
  it("parses table", () => {
    const b = {
      type: "table",
      rows: [{ cells: [{ runs: [{ text: "cell" }], colSpan: 2 }] }],
    };
    expect(LlmBlock.parse(b)).toEqual(b);
  });
  it("parses image", () => {
    const b = { type: "image", alt: "a figure" };
    expect(LlmBlock.parse(b)).toEqual(b);
  });
  it("parses page-break", () => {
    const b = { type: "page-break" };
    expect(LlmBlock.parse(b)).toEqual(b);
  });
  it("parses horizontal-rule", () => {
    const b = { type: "horizontal-rule" };
    expect(LlmBlock.parse(b)).toEqual(b);
  });

  it("rejects wrong type literal 'Heading' (capitalization)", () => {
    expect(() => LlmBlock.parse({ type: "Heading", level: 1, runs: [] })).toThrow();
  });
  it("rejects heading missing required level", () => {
    expect(() => LlmBlock.parse({ type: "heading", runs: [] })).toThrow();
  });
  it("rejects paragraph with extra unknown field", () => {
    expect(() => LlmBlock.parse({ type: "paragraph", runs: [{ text: "x" }], foo: 1 })).toThrow();
  });
});

describe("LlmToolInput", () => {
  it("parses an empty blocks array", () => {
    expect(LlmToolInput.parse({ blocks: [] })).toEqual({ blocks: [] });
  });
});

describe("LlmToolJsonSchema (introspection)", () => {
  it("is defined", () => {
    expect(LlmToolJsonSchema).toBeDefined();
  });
  it("contains no $ref", () => {
    expect(JSON.stringify(LlmToolJsonSchema)).not.toContain('"$ref"');
  });
  it("sets additionalProperties:false on objects", () => {
    expect(JSON.stringify(LlmToolJsonSchema)).toContain('"additionalProperties":false');
  });
});
