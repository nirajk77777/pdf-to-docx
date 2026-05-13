# Phase 8: Geometry-AST Foundation + V1 Archival + OOXML Spike - Context

**Gathered:** 2026-05-13
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase delivers three things and nothing else:

1. **`src/geometry/`** — the v2 geometry-AST source-of-truth: `PageGeometry`, `Region` (discriminated union of `TextFrame | ImageRegion | RasterRegion | PageImage`), `DocumentGeometry`, `FontAsset`. Backed by a single Zod v4 schema; TypeScript types via `z.infer`; LLM JSON Schema via `z.toJSONSchema`. Exhaustiveness check fires on `Region` switches.
2. **`src/_v1-archive/`** — the v1 semantic pipeline (`ast/`, `deterministic/`, `triage/`, `validate/`, `llm/map-to-page.ts`, `llm/system-prompt.ts`, v1 fixtures, v1 tests) moved here, excluded from build/exports/lint/tests. `src/convert.ts` and `src/cli.ts` reduced to typed stubs that throw "v2 in progress."
3. **OOXML spike + decision artifact** — `.planning/decisions/8-DGEN-LIB/` containing the decision doc, a one-page sample DOCX produced via dolanmiu/docx, and a verification screenshot. Locks the lib choice (dolanmiu vs raw OOXML + jszip) for Phase 11.

Not in this phase: real geometry extraction (Phase 9), font extraction (Phase 10), DOCX generation against real geometry (Phase 11), LLM region pipeline (Phase 12), fallback wiring (Phase 13).

</domain>

<decisions>
## Implementation Decisions

### Coordinate system & geometry-AST shape

- **D-01:** The AST stores all region coordinates in **PDF points with bottom-left origin** — the natural pdfjs output. The DOCX generator (Phase 11) owns the y-axis flip and the points→EMU/twips conversion. Rationale: keeps the extractor simple, keeps the AST debuggable next to pdfjs output, isolates Word-specific math in one place.
- **D-02:** **Array order = z-order.** `PageGeometry.regions[0]` is painted first, `regions[last]` is on top. By convention the page-background `RasterRegion` (GAST-05) sits at index 0. No explicit `z` field on regions.
- **D-03:** `PositionedRun.baseline` (x, y) is **relative to the parent TextFrame's top-left**, not absolute on the page. Producers must compute the frame box first and subtract. Matches how Word/OOXML nests runs inside `<w:framePr>`.

### TextFrame granularity

- **D-04:** **One TextFrame per visible text block** — paragraph, heading, table cell, caption, etc. Anything that visually reads as one rectangle of running text. Typical page has ~10–50 frames. Extraction (Phase 9) will cluster glyphs by proximity, baseline alignment, and font/size continuity.
- **D-05:** **One PositionedRun per line, maximum.** A new baseline.y starts a new run. Mid-line style changes (bold span inside a regular line) split into multiple runs sharing the same baseline.y. No `lineBreak` marker; line breaks are positional, not semantic — that matches the visual-fidelity goal.
- **D-06:** PositionedRun references its font by **`fontRef: string` (ID)** into `DocumentGeometry.embeddedFonts: FontAsset[]`. Single source of truth for font bytes + fsType + canEmbed. Matches OOXML's `fontTable.xml` model and deduplicates fonts across thousands of runs.

### OOXML spike

- **D-07:** **Spike fixture** = the minimum that catches the real risk:
  - One page (any reasonable size — A4 or US Letter).
  - One `TextFrame` at a fixed `(x, y, w, h)` in PDF points.
  - 2–3 lines of text inside the frame.
  - One embedded TTF font (anything license-clean we can ship; Liberation Sans or DejaVu Sans is fine).
  No images, no rasters, no multi-region. If dolanmiu can't pass this, it won't pass anything harder.
- **D-08:** **Spike PASS criterion (all three required):**
  1. Microsoft Word desktop opens the file without an error dialog or repair prompt.
  2. The text frame's position in the rendered page is within **±2pt** of the target `(x, y, w, h)` (measured manually on the screenshot — same tolerance Phase 11 must hit per ROADMAP SC#1).
  3. The embedded font is visibly applied — the rendered text uses the embedded font, not a Word substitution.
  Any of the three failing → switch to raw OOXML + `jszip` for Phase 11. Record the failure mode in the decision doc.
- **D-09:** **Decision artifact location:** `.planning/decisions/8-DGEN-LIB/`
  - `8-DGEN-LIB.md` — the decision doc (criteria, observed result, rationale, locked choice).
  - `sample.docx` — the generated spike file, committed to the repo.
  - `verification.png` — Word desktop screenshot showing the frame with measurement overlay or annotated coords. Captured manually.
  After this phase, PROJECT.md Constraints and the v2 milestone notes get updated with the locked decision.

### V1 archival mechanism

- **D-10:** **Quarantine, don't delete.** Move v1 code into `src/_v1-archive/`:
  - `src/ast/` → `src/_v1-archive/ast/`
  - `src/deterministic/` → `src/_v1-archive/deterministic/`
  - `src/triage/` → `src/_v1-archive/triage/`
  - `src/validate/` → `src/_v1-archive/validate/`
  - `src/llm/map-to-page.ts`, `src/llm/system-prompt.ts` → `src/_v1-archive/llm/`
  - v1 fixtures and test fixture data → `src/_v1-archive/__fixtures__/` (or similar)
  - v1 tests (`smoke.test.ts`, `cli.test.ts`, `src/ast/*.test.ts`, `src/convert/*.test.ts`, etc.) → moved alongside their code under `src/_v1-archive/`
- **D-11:** **Exclude `src/_v1-archive/` from**:
  - `tsconfig.json` — add to `exclude`
  - `tsdown.config.ts` — not part of the build entry
  - `package.json` `exports` — never re-exported
  - `biome.json` — `files.includes` excludes it
  - `vitest.config.ts` — `test.exclude` adds it
  - The directory is preserved on disk for reference (per PROJECT.md "preserved for reference, not exported") but is fully inert — it does not compile, does not test, does not lint, does not ship.
- **D-12:** **`src/convert.ts` and `src/cli.ts` during Phases 8–12** are typed stubs:
  - `convert()` keeps its exported signature (or a temporary v2-shaped one, depending on what Phase 13 needs), but the body throws: `throw new Error("pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13. v1 code is archived under src/_v1-archive/ for reference.")`
  - CLI prints the same message to stderr and exits non-zero.
  - Package still exports the function (so types resolve) and the `bin` still maps; consumers attempting to actually run it get a clear, intentional failure rather than silent v1 behavior or a missing module error.
- **D-13:** **Where the v2 stubs live during this phase:** `src/convert.ts` and `src/cli.ts` stay at their current paths. They no longer import anything from the v1-archive. They will be rewritten in Phase 13 once the real pipeline lands.

### Claude's Discretion

- Exact Zod schema layout (one file vs split per region type), TypeScript naming for internal helpers, file organization inside `src/geometry/`.
- Whether `FontAsset.bytes` is `Uint8Array` directly or `{ format: "ttf" | "otf" | "cff", bytes: Uint8Array }` — researcher/planner should match what Phase 10 will produce.
- How the LCD JSON Schema constraints (no `oneOf`/`anyOf`/recursive `$ref`) interact with the geometry-AST's `Region` discriminated union — researcher should re-check whether v2's region union needs a flattened JSON-Schema representation (it likely does, since LREG-02/03 will send tool-use schemas to vision LLMs in Phase 12).
- The exact license-clean font shipped with the spike sample.
- Whether the spike test code lives under `.planning/decisions/8-DGEN-LIB/` as a tiny standalone script, or under a temporary `scripts/spike/` folder.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase requirements & roadmap
- `.planning/REQUIREMENTS.md` §GAST-01..07 — geometry-AST shape and Zod-as-SSOT requirement.
- `.planning/REQUIREMENTS.md` §V1A-01..04 — what gets archived and how the package surface must look after.
- `.planning/REQUIREMENTS.md` §DGEN-01 — the spike requirement and where the decision must be recorded.
- `.planning/ROADMAP.md` — Phase 8 success criteria (1–4) and dependency shape into Phases 9, 10, 11.

### Project-level lockdowns
- `.planning/PROJECT.md` — Core Value (visual fidelity + editability jointly non-negotiable), Constraints (pdfjs-dist v5 legacy build, `@napi-rs/canvas`, LangChain.js only as chat-model layer, Node ≥22.12), Key Decisions table (absolute-positioned text frames, embed fonts with fsType respect, rasterize vectors per region, geometry-AST as sole pipeline contract, full-page-image fallback).
- `CLAUDE.md` (project root) — full tech stack with version pins, library "do/don't" list, alternatives considered.

### Phase 1 (v1) ground truth still applicable
- `.planning/STATE.md` "Phase 1 decisions (locked)" — `tsdown fixedExtension: false`, ESM `.js` output, dual exports map (`import.types → .d.ts`, `require.types → .d.cts`), `z.toJSONSchema(..., { unrepresentable: "any" })` workaround for `z.instanceof(Uint8Array)` (will recur in v2 for image/raster bytes), `biome.json` schema version pinning, exhaustiveness fixture pattern. The v2 AST should reuse these patterns; don't reinvent.

### Spike target (will be created by this phase)
- `.planning/decisions/8-DGEN-LIB/8-DGEN-LIB.md` — does not exist yet; this phase creates it. Phase 11 must read it before choosing its generator path.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- **`src/ast/schema.ts` + `src/ast/types.ts` pattern** — the v1 Zod-as-SSOT layout (schema → `z.infer` types → exhaustiveness helper `assertNever`) is exactly the structure the v2 `src/geometry/` should mirror. Copy the file layout; the content is entirely different. The v1 files will be archived in parallel.
- **`assertNever(value: never): never` helper** (currently in `src/ast/types.ts`) — same pattern carries over; v2 wants the same exhaustiveness behavior on `Region["kind"]`.
- **`tsdown.config.ts`, `tsconfig.json`, `biome.json`, `vitest.config.ts`** — Phase 1 already wired dual ESM+CJS, biome, vitest. Phase 8 only needs to add an `exclude` line per config; no new tooling.
- **`package.json` `exports` map** — already structured for dual publish. Phase 8 removes v1 export entries (Block, TextRun, PageContent, etc.) and adds v2 geometry-AST entries.

### Established Patterns

- **Zod 4 SSOT → `z.toJSONSchema` for LLM tool-use** — established in Phase 1, locked in `.planning/STATE.md`. v2 inherits this. The known landmine — `z.instanceof(Uint8Array)` produces `{}` in JSON Schema and needs `unrepresentable: "any"` — recurs because `ImageRegion.bytes` and `RasterRegion.bytes` will use `Uint8Array`. The Phase 4 LCD transformer pattern (substitute a base64 string schema for LLM consumption) will be needed again in Phase 12; Phase 8 should leave hooks for it but not implement it.
- **Discriminated union via `kind: "..."` literal** — established in `src/ast/schema.ts` for `Block`. v2's `Region` follows the same shape.

### Integration Points

- **Public package surface (`src/index.ts`)** — currently re-exports v1 AST types. After Phase 8: re-exports only `src/geometry/` types (`PageGeometry`, `Region`, `TextFrame`, `ImageRegion`, `RasterRegion`, `PageImage`, `DocumentGeometry`, `FontAsset`, `assertNever`). v1 archive is invisible from this entry.
- **CLI entry (`src/cli.ts`, `bin` in `package.json`)** — Phase 8 collapses it to the stub described in D-12. Bin entry remains so npm install still creates the binary; running it produces the intentional "v2 in progress" error.
- **`src/convert.ts`** — same collapse to a typed stub. Keeps the export so type imports across the package don't break, but the body throws.

</code_context>

<specifics>
## Specific Ideas

- Geometry-AST is **the** v2 contract. Every downstream phase reads regions, never the original pdfjs output. The extractor (Phase 9), the LLM region pipeline (Phase 12), and the fallback (Phase 13) all produce regions in the same shape. The generator (Phase 11) is source-blind per DGEN-07 — given the same `DocumentGeometry`, the output is byte-equal regardless of producer.
- The spike is the single highest-leverage decision in v2. Getting it wrong (e.g., declaring dolanmiu "good enough" when it's not) compounds into Phase 11 rewrite. Hence the strict ±2pt + Word-desktop-opens + visible-embedded-font triple gate.
- v1 archival is **disciplined preservation**, not a hedge. The archive exists for code archaeology, not for a future revival. Phase 13 will not re-import from it.

</specifics>

<deferred>
## Deferred Ideas

- **Per-region debug overlay tool** — a small dev utility that renders a `DocumentGeometry` as a colored bounding-box overlay on the source PDF for visual debugging. Mentioned implicitly by the bottom-left/PDF-points decision (it makes such a tool trivial). Not in Phase 8 scope; could become a maintainer script in Phase 9 once real geometry exists.
- **LCD JSON Schema transformer for `Region`** — the v2 equivalent of Phase 4's transformer (substitute base64 string for `Uint8Array`, flatten the discriminated union for providers that choke on `oneOf`). Belongs to Phase 12 when LLM tool-use lands.
- **OMML equation rendering, native `<w:tbl>` tables, DrawingML for vectors, Gemini provider** — explicitly out of scope per PROJECT.md "Out of Scope" section; not relitigated here.
- **`PositionedRun.advanceWidth` use** — captured in REQUIREMENTS.md GAST-02 but its consumer is Phase 11's generator (for OOXML `<w:tab>` / kerning). Phase 8 just defines the field; how it's used belongs in Phase 11.

</deferred>

---

*Phase: 8 - Geometry-AST Foundation + V1 Archival + OOXML Spike*
*Context gathered: 2026-05-13*
