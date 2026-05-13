import { z } from "zod";

/**
 * Geometry-AST v2 schema — the single contract between PDF extraction (Phase 9),
 * LLM region-recovery (Phase 12), and DOCX generation (Phase 11).
 *
 * Coordinate system: PDF user-space points (1/72 inch). Origin at top-left of the
 * page; x grows right, y grows down. (Pipeline convention; pdfjs natively uses
 * bottom-left origin — extraction normalizes to top-left.)
 *
 * Discriminator field is `kind` (not `type`) to avoid collision with v1 Block.type.
 */

// ---------------------------------------------------------------------------
// Primitive geometry
// ---------------------------------------------------------------------------

export const BBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
});

// ---------------------------------------------------------------------------
// Text content
// ---------------------------------------------------------------------------

/**
 * A single positioned text run. `baseline` is the glyph-baseline anchor in
 * page coordinates; `advanceWidth` is the total horizontal advance of the run
 * (used to position the next run and to size the enclosing text-frame in DOCX).
 *
 * `fontRef` is a foreign key into DocumentGeometry.embeddedFonts[].id.
 */
export const PositionedRunSchema = z.object({
  text: z.string(),
  fontRef: z.string(),
  fontSize: z.number().positive(),
  color: z.string().optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  baseline: z.object({
    x: z.number(),
    y: z.number(),
  }),
  advanceWidth: z.number().nonnegative(),
});

// ---------------------------------------------------------------------------
// Region variants (discriminated by `kind`)
// ---------------------------------------------------------------------------

export const TextFrameSchema = z.object({
  kind: z.literal("text"),
  bbox: BBoxSchema,
  runs: z.array(PositionedRunSchema),
});

/**
 * A natively-embedded raster image lifted out of the PDF. `bytes` carries the
 * original image stream; `mimeType` identifies the encoding (image/png,
 * image/jpeg, etc.). For JSON Schema emission, `bytes` is degraded to `any` via
 * `unrepresentable: "any"` — the in-memory AST always holds the bytes.
 */
export const ImageRegionSchema = z.object({
  kind: z.literal("image"),
  bbox: BBoxSchema,
  bytes: z.instanceof(Uint8Array),
  mimeType: z.string(),
});

/**
 * A rasterized region — vector graphics, charts, or other regions that were
 * rendered to a bitmap during extraction. `dpi` records the render resolution
 * so the generator can compute the on-page size and avoid resampling artifacts.
 */
export const RasterRegionSchema = z.object({
  kind: z.literal("raster"),
  bbox: BBoxSchema,
  bytes: z.instanceof(Uint8Array),
  dpi: z.number().positive(),
});

/**
 * Full-page image fallback. When geometry reconstruction fails for a page,
 * extraction emits a single PageImage covering the page bbox. Generator places
 * it as the sole region — non-editable, but pixel-faithful.
 */
export const PageImageSchema = z.object({
  kind: z.literal("page-image"),
  bbox: BBoxSchema,
  bytes: z.instanceof(Uint8Array),
});

export const RegionSchema = z.discriminatedUnion("kind", [
  TextFrameSchema,
  ImageRegionSchema,
  RasterRegionSchema,
  PageImageSchema,
]);

// ---------------------------------------------------------------------------
// Page geometry
// ---------------------------------------------------------------------------

export const PageGeometrySchema = z.object({
  pageNumber: z.number().int().positive(),
  width: z.number().positive(),
  height: z.number().positive(),
  regions: z.array(RegionSchema),
});

// ---------------------------------------------------------------------------
// Embedded fonts
// ---------------------------------------------------------------------------

/**
 * A PDF-embedded font subset that travels with the geometry-AST. `bytes` may
 * be absent when the source font's fsType disallows embedding — in that case
 * `canEmbed` is false and the generator falls back to best-effort local
 * substitution (surfaced in the run report).
 *
 * `format` is the on-wire font format (ttf/otf/cff); informs how the generator
 * writes the font reference into the DOCX font table.
 */
export const FontAssetSchema = z.object({
  id: z.string(),
  postscriptName: z.string(),
  family: z.string(),
  weight: z.number().int(),
  italic: z.boolean(),
  bytes: z.instanceof(Uint8Array).optional(),
  format: z.enum(["ttf", "otf", "cff"]).optional(),
  canEmbed: z.boolean(),
});

// ---------------------------------------------------------------------------
// Document metadata
// ---------------------------------------------------------------------------

export const DocMetaSchema = z.object({
  title: z.string().optional(),
  author: z.string().optional(),
  subject: z.string().optional(),
  keywords: z.array(z.string()).optional(),
  pageCount: z.number().int().positive(),
});

// ---------------------------------------------------------------------------
// Top-level document geometry
// ---------------------------------------------------------------------------

export const DocumentGeometrySchema = z.object({
  pages: z.array(PageGeometrySchema),
  embeddedFonts: z.array(FontAssetSchema),
  metadata: DocMetaSchema,
});
