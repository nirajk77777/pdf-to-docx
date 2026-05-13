import { describe, expect, it } from "vitest";
import { LlmToolJsonSchema } from "./schema.js";
import { toOpenAIStrict } from "./to-openai-strict.js";

describe("toOpenAIStrict", () => {
  it("deep-clones its input and does not mutate it in place", () => {
    const input = { type: "object", properties: { a: { type: "string" } } };
    const snapshot = JSON.stringify(input);
    toOpenAIStrict(input);
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it("adds additionalProperties:false and required[] on a root object node", () => {
    const out = toOpenAIStrict({
      type: "object",
      properties: { a: { type: "string" } },
    });
    expect(out["additionalProperties"]).toBe(false);
    expect(out["required"]).toEqual(["a"]);
  });

  it("recurses into nested objects under properties.*", () => {
    const out = toOpenAIStrict({
      type: "object",
      properties: {
        outer: {
          type: "object",
          properties: { inner: { type: "number" } },
        },
      },
    });
    expect(out["additionalProperties"]).toBe(false);
    expect(out["required"]).toEqual(["outer"]);
    const outer = (out["properties"] as Record<string, Record<string, unknown>>)["outer"];
    expect(outer?.["additionalProperties"]).toBe(false);
    expect(outer?.["required"]).toEqual(["inner"]);
  });

  it("recurses into array `items` containing objects", () => {
    const out = toOpenAIStrict({
      type: "array",
      items: { type: "object", properties: { x: { type: "string" } } },
    });
    const items = out["items"] as Record<string, unknown>;
    expect(items["additionalProperties"]).toBe(false);
    expect(items["required"]).toEqual(["x"]);
  });

  it("recurses into anyOf branches (Zod discriminated-union emission)", () => {
    const out = toOpenAIStrict({
      anyOf: [
        { type: "object", properties: { kind: { type: "string" } } },
        {
          type: "object",
          properties: { kind: { type: "string" }, n: { type: "number" } },
        },
      ],
    });
    const anyOf = out["anyOf"] as Array<Record<string, unknown>>;
    expect(anyOf[0]?.["additionalProperties"]).toBe(false);
    expect(anyOf[0]?.["required"]).toEqual(["kind"]);
    expect(anyOf[1]?.["additionalProperties"]).toBe(false);
    expect(anyOf[1]?.["required"]).toEqual(["kind", "n"]);
  });

  it("passes through non-object nodes (primitives) unchanged", () => {
    const out = toOpenAIStrict({ type: "string" });
    expect(out).toEqual({ type: "string" });
    expect(Object.hasOwn(out, "additionalProperties")).toBe(false);
    expect(Object.hasOwn(out, "required")).toBe(false);
  });

  it("is idempotent — applying twice yields the same output", () => {
    const once = toOpenAIStrict(LlmToolJsonSchema);
    const twice = toOpenAIStrict(once);
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
  });

  it("does not mutate the SSOT LlmToolJsonSchema constant", () => {
    const snapshot = JSON.stringify(LlmToolJsonSchema);
    toOpenAIStrict(LlmToolJsonSchema);
    expect(JSON.stringify(LlmToolJsonSchema)).toBe(snapshot);
  });
});
