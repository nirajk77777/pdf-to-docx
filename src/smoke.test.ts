import { describe, expect, it } from "vitest";

describe("phase 1 scaffold smoke", () => {
  it("loads zod v4 with toJSONSchema", async () => {
    const { z } = await import("zod");
    expect(typeof z.toJSONSchema).toBe("function");
    const schema = z.object({ ok: z.literal(true) });
    const json = z.toJSONSchema(schema);
    expect(json).toBeTruthy();
  });

  it("Node version is >=22.12", () => {
    const [major, minor] = process.versions.node.split(".").map(Number);
    expect(major).toBeGreaterThanOrEqual(22);
    if (major === 22) expect(minor).toBeGreaterThanOrEqual(12);
  });
});
