import type { z } from "zod";
import type {
  BBoxSchema,
  DocMetaSchema,
  DocumentGeometrySchema,
  FontAssetSchema,
  ImageRegionSchema,
  PageGeometrySchema,
  PageImageSchema,
  PositionedRunSchema,
  RasterRegionSchema,
  RegionSchema,
  TextFrameSchema,
} from "./schema.js";

export type BBox = z.infer<typeof BBoxSchema>;
export type PositionedRun = z.infer<typeof PositionedRunSchema>;
export type TextFrame = z.infer<typeof TextFrameSchema>;
export type ImageRegion = z.infer<typeof ImageRegionSchema>;
export type RasterRegion = z.infer<typeof RasterRegionSchema>;
export type PageImage = z.infer<typeof PageImageSchema>;
export type Region = z.infer<typeof RegionSchema>;
export type PageGeometry = z.infer<typeof PageGeometrySchema>;
export type FontAsset = z.infer<typeof FontAssetSchema>;
export type DocMeta = z.infer<typeof DocMetaSchema>;
export type DocumentGeometry = z.infer<typeof DocumentGeometrySchema>;

/**
 * Exhaustiveness helper for `Region["kind"]` switches. Place in the `default`
 * branch with an inline `@ts-expect-error` comment — TypeScript will flag a
 * missing case at compile time if a new Region variant is added.
 *
 * Example:
 *   function classify(r: Region): string {
 *     switch (r.kind) {
 *       case "text":       return "text";
 *       case "image":      return "image";
 *       case "raster":     return "raster";
 *       case "page-image": return "page-image";
 *       default:
 *         // @ts-expect-error — all kinds handled; this line is unreachable
 *         return assertNever(r);
 *     }
 *   }
 */
export function assertNever(value: never): never {
  throw new Error(`Unhandled Region kind: ${JSON.stringify(value)}`);
}
