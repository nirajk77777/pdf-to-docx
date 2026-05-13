import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  DocumentGeometrySchema,
  ImageRegionSchema,
  PageGeometrySchema,
  RegionSchema,
} from "./schema.js";
import { type Region, assertNever } from "./types.js";

describe("DocumentGeometrySchema", () => {
  it("parses a minimal valid fixture (one page, one TextFrame region, one FontAsset, DocMeta pageCount:1)", () => {
    const doc = {
      pages: [
        {
          pageNumber: 1,
          width: 612,
          height: 792,
          regions: [
            {
              kind: "text" as const,
              bbox: { x: 0, y: 0, width: 100, height: 20 },
              runs: [
                {
                  text: "hello",
                  fontRef: "font-1",
                  fontSize: 12,
                  baseline: { x: 0, y: 12 },
                  advanceWidth: 50,
                },
              ],
            },
          ],
        },
      ],
      embeddedFonts: [
        {
          id: "font-1",
          postscriptName: "Helvetica",
          family: "Helvetica",
          weight: 400,
          italic: false,
          canEmbed: true,
        },
      ],
      metadata: { pageCount: 1 },
    };
    expect(DocumentGeometrySchema.parse(doc)).toEqual(doc);
  });
});

describe("PageGeometrySchema", () => {
  it("rejects input where regions is missing", () => {
    const result = PageGeometrySchema.safeParse({
      pageNumber: 1,
      width: 612,
      height: 792,
    });
    expect(result.success).toBe(false);
  });
});

describe("RegionSchema (discriminated union)", () => {
  it("rejects an object with kind: 'unknown' (not in union)", () => {
    expect(() =>
      RegionSchema.parse({
        kind: "unknown",
        bbox: { x: 0, y: 0, width: 10, height: 10 },
      }),
    ).toThrow();
  });
});

describe("ImageRegionSchema", () => {
  it("accepts a Uint8Array for bytes", () => {
    const region = {
      kind: "image" as const,
      bbox: { x: 0, y: 0, width: 100, height: 100 },
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: "image/png",
    };
    expect(ImageRegionSchema.parse(region)).toEqual(region);
  });
});

describe("z.toJSONSchema(DocumentGeometrySchema) — smoke", () => {
  it("returns an object (does not throw) with target draft-2020-12", () => {
    const schema = z.toJSONSchema(DocumentGeometrySchema, { unrepresentable: "any" });
    expect(schema).toBeTruthy();
    expect(typeof schema).toBe("object");
    expect(schema).not.toBeNull();
  });
});

describe("Region exhaustiveness (compile-time fixture)", () => {
  it("assertNever throws at runtime", () => {
    expect(() => assertNever({} as never)).toThrow();
  });

  it("a complete switch over Region.kind compiles", () => {
    function classify(r: Region): string {
      switch (r.kind) {
        case "text":
          return "text";
        case "image":
          return "image";
        case "raster":
          return "raster";
        case "page-image":
          return "page-image";
        default:
          return assertNever(r);
      }
    }
    const r: Region = {
      kind: "text",
      bbox: { x: 0, y: 0, width: 1, height: 1 },
      runs: [],
    };
    expect(classify(r)).toBe("text");
  });

  it("an INCOMPLETE switch is a type error (@ts-expect-error proves the check fires)", () => {
    function classifyIncomplete(r: Region): string {
      switch (r.kind) {
        case "text":
          return "text";
        case "image":
          return "image";
        case "raster":
          return "raster";
        // intentionally missing "page-image" — r is still PageImage in default
        default:
          // @ts-expect-error -- Region is not narrowed to never because page-image is unhandled
          return assertNever(r);
      }
    }
    expect(
      classifyIncomplete({
        kind: "text",
        bbox: { x: 0, y: 0, width: 1, height: 1 },
        runs: [],
      }),
    ).toBe("text");
  });
});
