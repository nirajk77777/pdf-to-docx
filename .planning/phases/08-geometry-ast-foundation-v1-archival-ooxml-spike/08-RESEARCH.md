# Phase 8: Geometry-AST Foundation + V1 Archival + OOXML Spike — Research

**Researched:** 2026-05-13
**Domain:** TypeScript discriminated-union AST design, Zod v4 JSON Schema emission, OOXML text-frame positioning, codebase archival mechanics
**Confidence:** HIGH (primary sources: existing codebase + CONTEXT.md + STATE.md + live docx repo issues)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** Geometry-AST stores all coordinates in **PDF points, bottom-left origin**. The DOCX generator (Phase 11) owns y-axis flip and points→EMU/twips conversion.
- **D-02:** Array order = z-order. `regions[0]` painted first, `regions[last]` on top. `RasterRegion` background at index 0. No explicit `z` field.
- **D-03:** `PositionedRun.baseline` (x, y) is **relative to the parent TextFrame's top-left**, not absolute page coordinates.
- **D-04:** One TextFrame per visible text block. Typical page ~10–50 frames.
- **D-05:** One PositionedRun per line maximum. New `baseline.y` starts a new run. Mid-line style changes split into multiple runs sharing same `baseline.y`.
- **D-06:** `PositionedRun.fontRef: string` indexes into `DocumentGeometry.embeddedFonts: FontAsset[]`.
- **D-07:** Spike fixture: one page, one TextFrame at fixed (x,y,w,h) in PDF points, 2–3 lines, one embedded license-clean TTF (Liberation Sans or DejaVu Sans). No images, no rasters.
- **D-08:** Spike PASS = all three: (1) Word desktop opens without error/repair, (2) frame position within ±2pt of target, (3) embedded font visibly applied.
- **D-09:** Decision artifact in `.planning/decisions/8-DGEN-LIB/` — `8-DGEN-LIB.md` + `sample.docx` + `verification.png`.
- **D-10:** Move v1 code into `src/_v1-archive/` (not delete). Specific paths listed below.
- **D-11:** Exclude `src/_v1-archive/` from tsconfig, tsdown, package exports, biome, vitest.
- **D-12:** `src/convert.ts` body throws: `"pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13."`. CLI prints same to stderr, exits non-zero. Exported function signature and `bin` entry preserved.
- **D-13:** `src/convert.ts` and `src/cli.ts` stay at current paths; no imports from `_v1-archive`.

### Claude's Discretion
- Exact Zod schema layout (one file vs split per region type), file organization inside `src/geometry/`.
- Whether `FontAsset.bytes` is `Uint8Array` directly or `{ format: "ttf" | "otf" | "cff", bytes: Uint8Array }`.
- How LCD JSON Schema constraints interact with `Region` discriminated union (researcher note: flattening is deferred to Phase 12; Phase 8 ships the runtime Zod schema only, not the LLM-facing JSON Schema).
- License-clean font for spike (Liberation Sans or DejaVu Sans).
- Whether spike code lives under `.planning/decisions/8-DGEN-LIB/` or `scripts/spike/`.

### Deferred Ideas (OUT OF SCOPE)
- Per-region debug overlay tool.
- LCD JSON Schema transformer for `Region` (Phase 12).
- OMML equation rendering, native `<w:tbl>` tables, DrawingML for vectors, Gemini provider.
- `PositionedRun.advanceWidth` consumer logic (field is defined; use is Phase 11).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| GAST-01 | `PageGeometry` with `{ width, height, regions: Region[] }`, coords in PDF points, `Region` discriminated union | Zod `z.discriminatedUnion("kind", [...])` pattern; `z.infer` for types |
| GAST-02 | `TextFrame` carries `PositionedRun[]` (text, fontRef, size, color, bold/italic, baseline x/y, advanceWidth) | Standard Zod object fields |
| GAST-03 | `ImageRegion` carries bytes + placement box | `z.instanceof(Uint8Array)` with `unrepresentable: "any"` workaround |
| GAST-04 | `RasterRegion` carries bytes (rasterized vector cluster) + placement box | Same Uint8Array pattern |
| GAST-05 | `PageImage` = full-page fallback PNG covering whole page | Simple object in union |
| GAST-06 | Single Zod schema = SSOT; TS types via `z.infer`; JSON Schema via `z.toJSONSchema` | Established pattern from v1; Phase 8 defines schema only, LCD transformer is Phase 12 |
| GAST-07 | `DocumentGeometry = { pages: PageGeometry[], embeddedFonts: FontAsset[], metadata: DocMeta }` | Top-level container |
| V1A-01 | `src/ast/` moved to `src/_v1-archive/ast/`, excluded from package exports | See file-move table below |
| V1A-02 | `src/deterministic/`, `src/triage/`, `src/validate/`, `src/llm/map-to-page.ts`, `src/llm/system-prompt.ts`, v1 fixtures archived | See file-move table; full list of what stays in `src/llm/` |
| V1A-03 | `src/convert.ts` and `src/cli.ts` reduced to typed stubs | Throw stub body; keep exported types |
| V1A-04 | README + JSDoc updated; v1 archive documented | Text edit task; no code change |
| DGEN-01 | Spike: can `docx` v9.6.1 emit absolutely-positioned text frame within ±2pt? | See DGEN-01 spike plan section |
</phase_requirements>

---

## Overview

Phase 8 is purely foundational: no real PDF is parsed, no real DOCX is shipped to end users. It delivers three inert but load-bearing artifacts: (1) the v2 geometry-AST Zod schema that every downstream phase consumes, (2) a clean quarantine of the v1 pipeline so the codebase compiles without v1 code polluting the build, and (3) a decision record locking the DOCX generator library for Phase 11.

The primary technical risks are: (a) Zod 4 `discriminatedUnion` producing `oneOf`-based JSON Schema that chokes vision LLMs (mitigated: LCD transformer is Phase 12; Phase 8 ships runtime schema only), and (b) dolanmiu/docx not supporting absolute text-frame positioning precisely enough for ±2pt fidelity. Research below addresses both.

**Primary recommendation:** Follow v1 patterns exactly for schema layout. The DGEN-01 spike should be written as a standalone script before committing to dolanmiu; raw OOXML + jszip is the ready fallback.

---

## Geometry-AST Shape (Zod 4 + TS Exhaustiveness)

### Recommended File Layout for `src/geometry/`

```
src/geometry/
├── schema.ts       # All Zod schemas (single file, same as v1 src/ast/schema.ts pattern)
├── types.ts        # z.infer<> aliases + assertNever helper (same as v1 src/ast/types.ts)
└── index.ts        # barrel: export * from "./schema.js"; export * from "./types.js";
```

The one-file-for-schemas approach is already validated by v1. Split only if the file exceeds ~300 lines.

### Zod Schema Skeleton

```typescript
// src/geometry/schema.ts
import { z } from "zod";

// Shared bbox — all coords in PDF points, bottom-left origin (D-01)
export const BBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
});

export const PositionedRunSchema = z.object({
  text: z.string(),
  fontRef: z.string(),          // indexes DocumentGeometry.embeddedFonts (D-06)
  fontSize: z.number().positive(),
  color: z.string().optional(), // hex or CSS color string
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  baseline: z.object({ x: z.number(), y: z.number() }), // relative to TextFrame top-left (D-03)
  advanceWidth: z.number(),     // GAST-02; consumer is Phase 11
});

export const TextFrameSchema = z.object({
  kind: z.literal("text"),
  bbox: BBoxSchema,
  runs: z.array(PositionedRunSchema),
});

export const ImageRegionSchema = z.object({
  kind: z.literal("image"),
  bbox: BBoxSchema,
  // z.instanceof(Uint8Array) produces {} in JSON Schema — use unrepresentable: "any"
  // per Phase 1 STATE.md locked decision. Phase 12 LCD transformer substitutes base64 string.
  bytes: z.instanceof(Uint8Array),
  mimeType: z.string(),
});

export const RasterRegionSchema = z.object({
  kind: z.literal("raster"),
  bbox: BBoxSchema,
  bytes: z.instanceof(Uint8Array), // same Uint8Array caveat as ImageRegion
  dpi: z.number().positive(),
});

export const PageImageSchema = z.object({
  kind: z.literal("page-image"),
  bbox: BBoxSchema,             // full-page bbox; w/h match page dimensions (GAST-05)
  bytes: z.instanceof(Uint8Array),
});

export const RegionSchema = z.discriminatedUnion("kind", [
  TextFrameSchema,
  ImageRegionSchema,
  RasterRegionSchema,
  PageImageSchema,
]);

export const PageGeometrySchema = z.object({
  width: z.number().positive(),  // PDF points
  height: z.number().positive(), // PDF points
  regions: z.array(RegionSchema), // array order = z-order (D-02)
});

export const FontAssetSchema = z.object({
  id: z.string(),                // stable key; PositionedRun.fontRef references this
  postscriptName: z.string(),
  family: z.string(),
  weight: z.number().int(),      // 100–900
  italic: z.boolean(),
  // bytes optional — not all fonts are extractable (fsType may forbid; Phase 10 fills this)
  bytes: z.instanceof(Uint8Array).optional(),
  format: z.enum(["ttf", "otf", "cff"]).optional(),
  canEmbed: z.boolean(),         // derived from fsType; Phase 10 populates
});

export const DocMetaSchema = z.object({
  title: z.string().optional(),
  author: z.string().optional(),
  subject: z.string().optional(),
  keywords: z.array(z.string()).optional(),
  pageCount: z.number().int().positive(),
});

export const DocumentGeometrySchema = z.object({
  pages: z.array(PageGeometrySchema),
  embeddedFonts: z.array(FontAssetSchema),
  metadata: DocMetaSchema,
});
```

**Key design notes:**
- Discriminator field is `kind` (not `type`) to distinguish from v1 `Block.type`. [ASSUMED — reasonable convention; no conflict with existing code]
- `z.toJSONSchema(RegionSchema, { unrepresentable: "any" })` produces a `oneOf` for the discriminated union. This is fine for runtime validation. The LCD transformer (Phase 12) will flatten it for LLM tool-use. [VERIFIED: STATE.md locked decisions, v1 `schema.ts` pattern]
- `z.instanceof(Uint8Array)` requires `{ unrepresentable: "any" }` in `z.toJSONSchema` call — same as v1 `ImageBlockSchema`. [VERIFIED: STATE.md "Phase 1 decisions (locked)"]

### FontAsset Shape Rationale

`FontAsset.bytes` is kept optional at the schema level because Phase 8 only defines the type — Phase 10 fills in the actual bytes. The `{ format, bytes }` pair is inline rather than a separate schema to keep the schema flat (no nested discriminated union). The `canEmbed` boolean encodes the fsType decision rather than a separate enum, which is sufficient for Phase 11's branch: `if (!font.canEmbed) useSubstitution()`. [ASSUMED — consistent with FONT-02/04 requirements; Phase 10 may refine]

### TypeScript Exhaustiveness Pattern

Copy from `src/ast/types.ts` verbatim — already established and locked:

```typescript
// src/geometry/types.ts
export function assertNever(value: never): never {
  throw new Error(`Unhandled Region kind: ${JSON.stringify(value)}`);
}
```

Usage in any Region switch:
```typescript
function processRegion(r: Region): void {
  switch (r.kind) {
    case "text":       return handleText(r);
    case "image":      return handleImage(r);
    case "raster":     return handleRaster(r);
    case "page-image": return handlePageImage(r);
    default:           return assertNever(r);
  }
}
```

The exhaustiveness test pattern from STATE.md (Phase 1 locked):

```typescript
// src/geometry/schema.test.ts or geometry.test.ts
// @ts-expect-error — compile error if all Region kinds are handled
assertNever({ kind: "unknown" } as never);
```

Note from STATE.md: `@ts-expect-error` must be **inside** the `default` branch, not above it, for the compile-time check to fire correctly.

### JSON Schema Emission Call

```typescript
import { z } from "zod";
import { DocumentGeometrySchema } from "./schema.js";

// For LLM tool-use (Phase 12 will layer the LCD transformer on top of this):
const jsonSchema = z.toJSONSchema(DocumentGeometrySchema, { unrepresentable: "any" });
```

`unrepresentable: "any"` is required because `z.instanceof(Uint8Array)` cannot be represented in JSON Schema — it degrades to `{}` without the flag, which Zod 4 rejects by default. [VERIFIED: STATE.md "Phase 1 decisions (locked)"]

---

## DGEN-01 Spike Plan

### What the Spike Must Determine

Can `docx` v9.6.1 emit a Word-readable DOCX where a text frame is absolutely positioned at `(x, y, w, h)` in PDF points within ±2pt tolerance, with the embedded font visibly applied?

### dolanmiu/docx Current State

The library has two distinct mechanisms for placed content:

1. **`w:framePr` (legacy Word text frames)** — the `frame` option on a `Paragraph`. Emits `<w:framePr>` attributes (x, y, w, h, anchor). This is the mechanism the library's documentation describes as "text frames." Known issue: renders incorrectly in non-Word viewers (issue #866, issue #2670). Whether it passes ±2pt in Word desktop is unverified. [CITED: github.com/dolanmiu/docx/issues/2670, github.com/dolanmiu/docx/issues/866]

2. **`wp:anchor` (DrawingML floating anchor)** — the `Anchor` class in `src/file/drawing/anchor/anchor.ts`. Emits `<wp:anchor>` with `positionH`/`positionV` in EMUs. Used for floating images. **Does not natively support text content inside the anchor** — DrawingML text boxes (`wps:txbx` inside `wp:anchor`) are not surfaced in the dolanmiu API. [CITED: github.com/dolanmiu/docx/blob/master/src/file/drawing/anchor/anchor.ts]

**Assessment:** The `w:framePr` path is the only dolanmiu route for text frames. It has known rendering problems and the ±2pt fidelity is unconfirmed. The spike must verify this empirically.

### Spike Execution Steps

```
Task DGEN-01-spike:
1. Install jszip as devDependency (needed for fallback path verification)
2. Write scripts/spike/dgen-spike.ts (or .planning/decisions/8-DGEN-LIB/spike.ts)
3. Run against a real Word desktop (or Word Online) instance
4. Screenshot, annotate, commit artifacts
```

**Step A — Try dolanmiu path:**

```typescript
import { Document, Paragraph, TextRun, Packer, FrameAnchorType,
         HorizontalPositionAlign, VerticalPositionAlign } from "docx";
import { writeFileSync } from "node:fs";

// PDF point to EMU: 1pt = 12700 EMU
const PT = 12700;

// Target frame: x=72pt, y=144pt (from PDF bottom-left), w=200pt, h=50pt
// Word uses top-left origin from page; page height = 792pt (US Letter)
// y_word = pageHeight - y_pdf - h = 792 - 144 - 50 = 598pt (y-axis flip is Phase 11's job;
// for the spike, use a hardcoded Word-origin y so the visual result is predictable)
const TARGET_X_PT = 72;
const TARGET_Y_WORD_PT = 598; // manual flip for spike only
const TARGET_W_PT = 200;
const TARGET_H_PT = 50;

const doc = new Document({
  sections: [{
    properties: {},
    children: [
      new Paragraph({
        frame: {
          position: {
            x: TARGET_X_PT * PT,
            y: TARGET_Y_WORD_PT * PT,
          },
          width: TARGET_W_PT * PT,
          height: TARGET_H_PT * PT,
          anchor: {
            horizontal: FrameAnchorType.PAGE,
            vertical: FrameAnchorType.PAGE,
          },
          alignment: {
            x: HorizontalPositionAlign.LEFT,
            y: VerticalPositionAlign.TOP,
          },
        },
        children: [
          new TextRun({ text: "Line one of the text frame.", font: "Liberation Sans", size: 24 }),
        ],
      }),
      new Paragraph({
        frame: { /* identical frame descriptor — same frame per OOXML spec */ },
        children: [new TextRun({ text: "Line two.", font: "Liberation Sans", size: 24 })],
      }),
    ],
  }],
});

const buf = await Packer.toBuffer(doc);
writeFileSync("sample.docx", buf);
```

**Step B — Fallback: raw OOXML + jszip**

If dolanmiu fails the triple gate, the spike must also produce an equivalent file using raw OOXML to confirm the fallback works before declaring the fallback path in the decision doc.

Minimal `word/document.xml` fragment for an absolutely-positioned text box (DrawingML path, Word 2010+):

```xml
<w:body>
  <w:p>
    <w:r>
      <w:drawing>
        <wp:anchor distT="0" distB="0" distL="0" distR="0"
                   simplePos="0" relativeHeight="251658240"
                   behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
          <wp:simplePos x="0" y="0"/>
          <!-- positionH/V use page origin, coordinates in EMU -->
          <wp:positionH relativeFrom="page">
            <wp:posOffset>914400</wp:posOffset>  <!-- 72pt × 12700 = 914400 EMU -->
          </wp:positionH>
          <wp:positionV relativeFrom="page">
            <wp:posOffset>7594600</wp:posOffset> <!-- 598pt × 12700 -->
          </wp:positionV>
          <wp:extent cx="2540000" cy="635000"/>  <!-- 200pt × 12700; 50pt × 12700 -->
          <wp:effectExtent l="0" t="0" r="0" b="0"/>
          <wp:wrapNone/>
          <wp:docPr id="1" name="TextBox1"/>
          <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
            <a:graphicData
              uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
              <wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
                <wps:cNvSpPr txBx="1"/>
                <wps:spPr>
                  <a:xfrm>
                    <a:off x="914400" y="7594600"/>
                    <a:ext cx="2540000" cy="635000"/>
                  </a:xfrm>
                  <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                </wps:spPr>
                <wps:txbx>
                  <w:txbxContent>
                    <w:p><w:r><w:t>Line one of the text frame.</w:t></w:r></w:p>
                    <w:p><w:r><w:t>Line two.</w:t></w:r></w:p>
                  </w:txbxContent>
                </wps:txbx>
                <wps:bodyPr/>
              </wps:wsp>
            </a:graphicData>
          </a:graphic>
        </wp:anchor>
      </w:drawing>
    </w:r>
  </w:p>
</w:body>
```

**EMU conversion:** 1 pt = 12700 EMU. Multiply all PDF-point values by 12700 when writing `<wp:posOffset>` and `<wp:extent>`.

**jszip assembly for raw OOXML path (minimum file set):**

```typescript
import JSZip from "jszip";
import { writeFileSync } from "node:fs";

const zip = new JSZip();
zip.file("[Content_Types].xml", CONTENT_TYPES_XML);
zip.file("_rels/.rels", RELS_XML);
zip.file("word/document.xml", DOCUMENT_XML);
zip.file("word/_rels/document.xml.rels", DOCUMENT_RELS_XML);
zip.file("word/fontTable.xml", FONT_TABLE_XML);
zip.file("word/settings.xml", SETTINGS_XML);
zip.file("word/styles.xml", STYLES_XML);
// For embedded font:
zip.file("word/fonts/LiberationSans.ttf", fontBytes);
zip.file("word/theme/theme1.xml", THEME_XML);

const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
writeFileSync("sample-raw.docx", buf);
```

The `word/fontTable.xml` must register the embedded font with `<w:embedRegular>`, `<w:embedBold>`, etc. This is ~40 lines of standard OOXML.

**jszip** is already a transitive dep in the ecosystem (used by `docx` itself) but should be added as an explicit devDep for the spike script. [ASSUMED — verify with `npm ls jszip` in project]

### Decision Artifact Structure

```
.planning/decisions/8-DGEN-LIB/
├── 8-DGEN-LIB.md          # decision doc: criteria, result, locked choice
├── sample.docx             # generated spike file (committed)
├── verification.png        # Word desktop screenshot with annotations
└── spike.ts                # the spike script (for audit trail)
```

---

## V1 Archival Mechanics

### Complete File-Move Table

All paths are relative to `src/`. Every file listed moves to `src/_v1-archive/` under the same subpath.

| Source (current) | Destination |
|---|---|
| `src/ast/` (entire directory) | `src/_v1-archive/ast/` |
| `src/deterministic/` (entire directory) | `src/_v1-archive/deterministic/` |
| `src/triage/` (entire directory) | `src/_v1-archive/triage/` |
| `src/validate/` (entire directory) | `src/_v1-archive/validate/` |
| `src/llm/map-to-page.ts` | `src/_v1-archive/llm/map-to-page.ts` |
| `src/llm/map-to-page.test.ts` | `src/_v1-archive/llm/map-to-page.test.ts` |
| `src/llm/system-prompt.ts` | `src/_v1-archive/llm/system-prompt.ts` |
| `src/llm/system-prompt.test.ts` | `src/_v1-archive/llm/system-prompt.test.ts` |
| `src/smoke.test.ts` | `src/_v1-archive/smoke.test.ts` |
| `src/cli.test.ts` | `src/_v1-archive/cli.test.ts` |
| `src/convert/` (entire directory) | `src/_v1-archive/convert/` |
| `src/generate/` (entire directory) | `src/_v1-archive/generate/` |
| `src/extract/` (entire directory) | `src/_v1-archive/extract/` |
| `src/cli/` (entire directory) | `src/_v1-archive/cli/` |

**What stays in `src/llm/` (not archived):**
- `src/llm/index.ts` — retained as empty or a placeholder for Phase 12's v2 LLM layer
- `src/llm/provider-anthropic.ts` — retained; v2 LLM providers (Phase 12) will live here
- `src/llm/provider-openai.ts` — retained
- `src/llm/schema.ts` — retained; v2 will define new LLM tool-use schemas here
- `src/llm/to-openai-strict.ts` — retained
- `src/llm/*.test.ts` (for retained files) — retained

[VERIFIED: `ls src/llm/` shows map-to-page.ts, system-prompt.ts as the v1-specific files; provider-*.ts, schema.ts, to-openai-strict.ts are v2-compatible infrastructure]

### Build Config Exclusions (Exact Changes)

**`tsconfig.json`** — add to `exclude` array:
```json
"exclude": ["dist", "node_modules", "**/*.test.ts", "src/_v1-archive"]
```

**`vitest.config.ts`** — add `exclude`:
```typescript
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/_v1-archive/**"],
    environment: "node",
    coverage: { provider: "v8", reporter: ["text", "html"] },
  },
});
```

**`tsdown.config.ts`** — entry points remain `["src/index.ts", "src/cli.ts"]`; tsdown only compiles what's reachable from the entries, so `_v1-archive` is automatically excluded. No explicit exclude needed in tsdown — but confirm by building after archival. [VERIFIED: tsdown entry-based; confirmed by reading current config]

**`biome.json`** — add to `files.includes` exclusion:
```json
"files": {
  "ignoreUnknown": true,
  "includes": ["**", "!dist", "!node_modules", "!coverage", "!src/_v1-archive"]
}
```

### `src/index.ts` After Archival

Current exports to remove: `./ast/index.js`, `./extract/index.js`, `./generate/index.js`, `./triage/index.js`, `ConvertOptions`, `RunReport`, `convert`.

Exports after Phase 8:
```typescript
// Public library entrypoint — v2 geometry-AST types
export * from "./geometry/index.js";

// convert() stub kept for type compatibility (body throws — D-12)
export type { ConvertOptions, RunReport } from "./convert.js";
export { convert } from "./convert.js";
```

`ConvertOptions` and `RunReport` types can remain as minimal stubs (or just `any`-typed placeholders) since their final shapes are Phase 13's concern. The goal is: `import { convert } from "pdf-to-docx"` resolves at the type level without error.

### `src/convert.ts` Stub

```typescript
// Typed stub — v2 pipeline not yet implemented.
// Rewritten in Phase 13. v1 code archived under src/_v1-archive/.

export interface ConvertOptions {
  // Placeholder — Phase 13 will define the real shape (API2-02)
  provider?: string;
  apiKey?: string;
}

export interface RunReport {
  // Placeholder — Phase 13 will define the real shape
  pages: number;
}

export async function convert(
  _input: string | Buffer,
  _output: string,
  _options?: ConvertOptions,
): Promise<RunReport> {
  throw new Error(
    "pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13. " +
    "v1 code is archived under src/_v1-archive/ for reference."
  );
}
```

### `src/cli.ts` Stub

```typescript
#!/usr/bin/env node
// Typed stub — v2 pipeline not yet implemented.
process.stderr.write(
  "pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13.\n" +
  "v1 code is archived under src/_v1-archive/ for reference.\n"
);
process.exit(1);
```

The `bin` entry in `package.json` stays pointing to the CLI output so `npx pdf-to-docx` still resolves; it just fails intentionally.

---

## Open Questions for the Planner

1. **`src/llm/index.ts` scope** — The `src/llm/` directory has both v1-specific files (map-to-page.ts, system-prompt.ts) and v2-compatible files (provider-anthropic.ts, provider-openai.ts, schema.ts, to-openai-strict.ts). The plan should move only the v1 files, leaving the v2 provider infrastructure in place. Confirm: does `src/llm/index.ts` re-export map-to-page or system-prompt? If yes, update the barrel to remove those exports. [LOW — check with `cat src/llm/index.ts`]

2. **Spike location** — CONTEXT.md leaves open whether the spike script lives under `.planning/decisions/8-DGEN-LIB/` or `scripts/spike/`. Recommend `.planning/decisions/8-DGEN-LIB/spike.ts` to keep all spike artifacts co-located with the decision doc. The planner should pick one and make it a task.

3. **`ConvertOptions` / `RunReport` stub depth** — The stubs above use minimal placeholder interfaces. If Phase 13 plans are already defined well enough to know the real shapes, the planner can use more precise stubs. Otherwise, the minimal shape above is sufficient.

4. **jszip devDep** — The raw OOXML fallback spike requires `jszip`. Verify whether it's already a transitive dep before adding (`npm ls jszip`). If it is, no `package.json` change needed for the spike; if not, add as devDependency.

5. **Liberation Sans / DejaVu Sans TTF availability** — The spike needs a license-clean TTF. Both are available under OFL/GPL-with-exception. The planner should add a task to download the font bytes (or include a tiny bundled font) before the spike script runs. Confirm the font is not committed as a binary in the main `src/` tree — put it under `.planning/decisions/8-DGEN-LIB/` only.

---

## Validation Architecture

Nyquist validation is enabled (`workflow.nyquist_validation: true` in config.json).

### Test Framework

| Property | Value |
|---|---|
| Framework | vitest ^4.1.x |
| Config file | `vitest.config.ts` (already exists) |
| Quick run command | `pnpm test --run src/geometry/` |
| Full suite command | `pnpm test --run` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| GAST-01..07 | Zod schemas parse valid inputs and reject invalid | unit | `pnpm test --run src/geometry/schema.test.ts` | No — Wave 0 |
| GAST-06 | `z.toJSONSchema(DocumentGeometrySchema, { unrepresentable: "any" })` returns an object (smoke) | unit | same | No — Wave 0 |
| GAST exhaustiveness | `assertNever` compile-time test: adding a new `kind` without handling it produces a TS error | type-level | `pnpm tsc --noEmit` | No — Wave 0 |
| V1A-01..02 | `src/_v1-archive/` does NOT appear in build output (`dist/`) | build check | `pnpm build && ! grep -r "_v1-archive" dist/` | No — Wave 0 |
| V1A-01..02 | v1 symbols NOT exported from package root | unit | `pnpm test --run src/index.test.ts` (update existing test) | Partial — needs update |
| V1A-03 | `convert()` throws with message matching "v2 is in progress" | unit | `pnpm test --run src/convert.test.ts` | No — Wave 0 |
| DGEN-01 | Spike PASS/FAIL — Word desktop opens sample.docx | manual | n/a | No — manual |

### Sampling Rate

- **Per task commit:** `pnpm test --run src/geometry/`
- **Per wave merge:** `pnpm test --run`
- **Phase gate:** Full suite green + `pnpm build` clean before verification

### Wave 0 Gaps

- [ ] `src/geometry/schema.test.ts` — Zod parse + JSON Schema smoke (GAST-01..07)
- [ ] `src/geometry/types.test.ts` — exhaustiveness `@ts-expect-error` fixture (GAST exhaustiveness)
- [ ] `src/convert.test.ts` — stub throw test (V1A-03)
- [ ] Update `src/index.test.ts` — verify v1 symbols are not exported, v2 geometry types are exported

*(If no gaps: "None" — but gaps exist for this phase.)*

---

## Sources

### Primary (HIGH confidence)
- [VERIFIED: /Users/niraj/Desktop/Projects/pdf-to-docx/.planning/phases/08-geometry-ast-foundation-v1-archival-ooxml-spike/08-CONTEXT.md] — all D-01..D-13 decisions
- [VERIFIED: /Users/niraj/Desktop/Projects/pdf-to-docx/.planning/STATE.md] — Phase 1 locked decisions (z.toJSONSchema, exhaustiveness pattern, tsdown fixedExtension)
- [VERIFIED: /Users/niraj/Desktop/Projects/pdf-to-docx/src/ast/schema.ts] — v1 schema pattern to mirror
- [VERIFIED: /Users/niraj/Desktop/Projects/pdf-to-docx/src/ast/types.ts] — assertNever pattern to copy
- [VERIFIED: /Users/niraj/Desktop/Projects/pdf-to-docx/tsconfig.json, vitest.config.ts, tsdown.config.ts, biome.json] — current config for exclusion diffs
- [VERIFIED: ls src/] — complete v1 directory inventory for file-move table

### Secondary (MEDIUM confidence)
- [CITED: github.com/dolanmiu/docx/issues/866] — Text Frame incompatibility (w:framePr rendering issues)
- [CITED: github.com/dolanmiu/docx/issues/2670] — Text Frame not working correctly, rendering discrepancy
- [CITED: github.com/dolanmiu/docx/blob/master/src/file/drawing/anchor/anchor.ts] — wp:anchor supports positionH/positionV for images; no native text-box API

### Tertiary (LOW confidence — verify during spike)
- [ASSUMED] — jszip is a transitive dep of docx; needs `npm ls jszip` to confirm before adding devDep
- [ASSUMED] — `src/llm/index.ts` re-exports only provider infrastructure; needs `cat` to confirm before archiving map-to-page/system-prompt only

---

## RESEARCH COMPLETE

**Phase:** 8 — Geometry-AST Foundation + V1 Archival + OOXML Spike
**Confidence:** HIGH

### Key Findings

1. **Zod v4 schema pattern is a direct extension of v1.** Copy the `schema.ts` / `types.ts` / `index.ts` three-file layout. Discriminator field should be `kind` (not `type`) to avoid collision with v1 names. Use `z.discriminatedUnion("kind", [...])`. `z.instanceof(Uint8Array)` + `unrepresentable: "any"` caveat applies to `ImageRegion`, `RasterRegion`, `PageImage`.

2. **dolanmiu/docx has TWO text placement APIs** — `w:framePr` (legacy text frames, known rendering issues) and `wp:anchor` (DrawingML, no native text-box surface). The spike must test `w:framePr` empirically. If it fails ±2pt, the raw OOXML + jszip path is fully specified above and ready to implement.

3. **V1 archival is a large but mechanical file-move.** The complete inventory is: `src/ast/`, `src/convert/`, `src/deterministic/`, `src/triage/`, `src/validate/`, `src/generate/`, `src/extract/`, `src/cli/`, `src/smoke.test.ts`, `src/cli.test.ts`, and two files from `src/llm/` (map-to-page, system-prompt). The provider-*.ts, schema.ts, to-openai-strict.ts files in `src/llm/` stay.

4. **Four config files need one-line exclusions** each: tsconfig, vitest.config.ts, biome.json (tsdown is entry-based and needs no change).

5. **Phase 8 does not ship or use the JSON Schema for LLM tool-use.** The schema is defined for runtime Zod validation only. LCD transformer (flattening oneOf for vision LLMs) is explicitly deferred to Phase 12.

### File Created
`.planning/phases/08-geometry-ast-foundation-v1-archival-ooxml-spike/08-RESEARCH.md`

### Confidence Assessment
| Area | Level | Reason |
|------|-------|--------|
| Zod schema design | HIGH | Direct mirror of verified v1 pattern; STATE.md locked decisions |
| V1 archival file inventory | HIGH | Verified by `ls src/` — complete directory listing |
| Build config changes | HIGH | All four config files read; diffs are minimal and clear |
| dolanmiu text-frame API | MEDIUM | Known issues confirmed in GitHub; empirical spike required to determine pass/fail |
| Raw OOXML fallback | MEDIUM | Standard OOXML spec; DrawingML wps:txbx approach is well-documented |
