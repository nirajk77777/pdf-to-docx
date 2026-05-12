import { describe, expect, it } from "vitest";
import { assertNever, type Block } from "./index.js";

describe("AST exhaustiveness (compile-time)", () => {
  it("assertNever throws at runtime", () => {
    expect(() => assertNever({} as never)).toThrow();
  });

  it("a complete switch over Block.type compiles", () => {
    function render(b: Block): string {
      switch (b.type) {
        case "heading":
          return "h";
        case "paragraph":
          return "p";
        case "list":
          return "l";
        case "table":
          return "t";
        case "image":
          return "i";
        case "pageBreak":
          return "pb";
        case "horizontalRule":
          return "hr";
        default:
          return assertNever(b);
      }
    }
    expect(render({ type: "pageBreak" })).toBe("pb");
  });

  it("an INCOMPLETE switch is a type error (@ts-expect-error proves the check fires)", () => {
    function renderIncomplete(b: Block): string {
      switch (b.type) {
        case "heading":
          return "h";
        case "paragraph":
          return "p";
        // Missing: list, table, image, pageBreak, horizontalRule.
        // assertNever rejects the remaining union — this LINE must be a type error:
        // @ts-expect-error -- incomplete switch on Block discriminant; remaining variants are not `never`.
        default:
          return assertNever(b);
      }
    }
    expect(renderIncomplete({ type: "heading", level: 1, runs: [] })).toBe("h");
  });
});
