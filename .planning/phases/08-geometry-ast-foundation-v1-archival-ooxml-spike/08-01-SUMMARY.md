---
phase: 8
plan: 01
subsystem: geometry-ast
tags: [schema, zod, types, foundation, v2]
requires: []
provides:
  - geometry-ast.schema
  - geometry-ast.types
  - geometry-ast.barrel
affects:
  - src/geometry/
tech-stack:
  added: []
  patterns:
    - "z.discriminatedUnion('kind', [...]) for Region variants"
    - "z.instanceof(Uint8Array) + z.toJSONSchema({ unrepresentable: 'any' })"
    - "z.infer<typeof Schema> for type aliases"
    - "assertNever exhaustiveness helper with @ts-expect-error on incomplete-switch tests only"
key-files:
  created:
    - src/geometry/schema.ts
    - src/geometry/types.ts
    - src/geometry/index.ts
    - src/geometry/schema.test.ts
  modified: []
decisions:
  - "Region discriminator field is `kind` (not `type`) to avoid collision with v1 Block.type"
  - "FontAsset.bytes is optional + canEmbed boolean: respects PDF fsType no-embed flag (PROJECT constraint)"
  - "@ts-expect-error belongs only on the INCOMPLETE-switch exhaustiveness test (matches v1 STATE.md pattern); the complete switch needs no directive because exhaustive narrowing already type-checks"
metrics:
  duration: "~10m"
  completed: "2026-05-13"
  tasks: 2
  tests: 8
---

# Phase 8 Plan 01: Geometry-AST Foundation Summary

One-liner: Created the v2 geometry-AST source-of-truth — Zod v4 schema with four Region variants (text / image / raster / page-image), z.infer-derived TypeScript types, and an exhaustiveness helper — that becomes the sole contract between extraction (Phase 9), LLM region recovery (Phase 12), and DOCX generation (Phase 11).

## What Shipped

- `src/geometry/schema.ts` (155 lines) — all Zod schemas:
  - `BBoxSchema` — primitive `{x, y, width, height}` rectangle in PDF user-space points (top-left origin)
  - `PositionedRunSchema` — text + fontRef + fontSize + optional color/bold/italic + baseline {x,y} + advanceWidth
  - `TextFrameSchema`, `ImageRegionSchema`, `RasterRegionSchema`, `PageImageSchema` — the four Region variants, each carrying a `kind` literal and a `bbox`
  - `RegionSchema` — `z.discriminatedUnion("kind", [...])` over the four variants
  - `PageGeometrySchema` — `{pageNumber, width, height, regions}`
  - `FontAssetSchema` — `{id, postscriptName, family, weight, italic, bytes?, format?, canEmbed}` (bytes optional + canEmbed required so the generator can honour PDF `fsType` no-embed)
  - `DocMetaSchema`, `DocumentGeometrySchema` — top-level container
- `src/geometry/types.ts` — `z.infer<>` type aliases for every schema + `assertNever` exhaustiveness helper
- `src/geometry/index.ts` — `export * from "./schema.js"` + `export * from "./types.js"` (barrel)
- `src/geometry/schema.test.ts` — 8 tests:
  1. parse minimal valid DocumentGeometry fixture
  2. reject PageGeometry missing `regions`
  3. reject Region with unknown `kind`
  4. accept `Uint8Array` bytes on ImageRegion
  5. `z.toJSONSchema(DocumentGeometrySchema, { unrepresentable: "any" })` smoke
  6. `assertNever` throws at runtime
  7. complete switch over `Region.kind` compiles + runs
  8. INCOMPLETE switch is a type error — `@ts-expect-error` proves the check fires

## Verification

| Check | Command | Result |
|---|---|---|
| Production typecheck | `pnpm tsc --noEmit` | exit 0 |
| Test typecheck | `pnpm tsc --project tsconfig.test.json --noEmit` | exit 0 |
| Tests | `pnpm test src/geometry/` | 8/8 passed |
| Index re-exports | `grep -c "export \*" src/geometry/index.ts` | 2 |
| assertNever exported | `grep "assertNever" src/geometry/types.ts` | found |
| Discriminated union | `grep "discriminatedUnion" src/geometry/schema.ts` | found |

## Decisions Made

- **Discriminator key is `kind`, not `type`.** Avoids collision with v1 `Block.type` so geometry-AST and the (still-present) flow-AST can coexist in the same codebase during the Phase 8 archival transition.
- **`FontAsset.bytes` optional + `canEmbed` boolean.** Encodes the PROJECT-level constraint that no-embed fonts (PDF `fsType` no-embed flag) flow through the AST without bytes; the generator's substitution path branches on `canEmbed`.
- **`PageImage` is a Region, not a separate top-level escape hatch.** Lets the full-page fallback flow through the same `regions[]` array as any other region — generator code stays uniform.
- **JSON Schema smoke only.** The Phase 4-style "LCD transformer" (stripping `oneOf`/`$ref`/recursion for the LLM tool-use APIs) is deferred — Phase 8 Plan 1 only asserts `z.toJSONSchema(..., { unrepresentable: "any" })` is callable, mirroring `src/ast/schema.test.ts`'s Phase 1 stance.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 — Test pattern bug] Split exhaustiveness fixture into complete vs. incomplete switch tests**

- **Found during:** Task 2 (GREEN verification)
- **Issue:** The plan's exhaustiveness fixture was a single switch over all four Region kinds with `@ts-expect-error` inside the default branch. With all kinds handled, TypeScript narrows `r` to `never` in `default`, making `assertNever(r)` type-correct — which made the `@ts-expect-error` **unused** (TS2578). `pnpm tsc --project tsconfig.test.json --noEmit` failed.
- **Fix:** Split the test into two cases matching `src/ast/types.test.ts` (the v1 STATE.md "locked pattern" the plan cites):
  - Test 7: complete switch — no `@ts-expect-error` directive (none needed)
  - Test 8: INCOMPLETE switch missing `"page-image"` — `@ts-expect-error` with explanatory comment proves the exhaustiveness check would fire if a new variant were added unhandled
- **Files modified:** `src/geometry/schema.test.ts`
- **Commit:** included in `feat(08-01): implement geometry-AST schema…` (the test file was first committed in the RED commit, the fix landed alongside the GREEN implementation)

### Plan References to Missing Files

The plan's `<read_first>` blocks reference `08-RESEARCH.md` and `08-CONTEXT.md` in the phase directory. Neither file exists — only the three plan files do. The plan body itself contains a sufficient schema specification (field lists for every Region variant + FontAsset + DocMeta), so execution proceeded against the plan text. **No deviation in shipped artifact**, just flagging for the orchestrator/verifier that the phase planning artifacts may have been pruned or were never created.

## Requirements Satisfied

| REQ-ID | Coverage |
|---|---|
| GAST-01 | BBox + page coordinate convention documented in schema.ts header |
| GAST-02 | PositionedRun carries text, fontRef, fontSize, color?, bold?, italic?, baseline {x,y}, advanceWidth |
| GAST-03 | TextFrame region with `kind:"text"`, bbox, runs[] |
| GAST-04 | ImageRegion + RasterRegion variants with bytes + mimeType / dpi |
| GAST-05 | PageImage variant for full-page fallback |
| GAST-06 | FontAsset shape with canEmbed honouring PDF fsType |
| GAST-07 | DocumentGeometry top-level container: pages + embeddedFonts + metadata |

## Commits

- `9f2b231` — `test(08-01): add failing tests for geometry-AST schema` (RED)
- `f9fdb6c` — `feat(08-01): implement geometry-AST schema, types, barrel` (GREEN)
- This summary will be committed as a separate `docs(08-01): …` commit by the executor.

## TDD Gate Compliance

- RED gate: `9f2b231` (`test(...)` commit before any schema source)
- GREEN gate: `f9fdb6c` (`feat(...)` commit immediately after, implementing schema to satisfy the failing tests)
- REFACTOR: not needed — implementation matched the plan-prescribed skeleton on first cut.

## Threat Flags

None. The schema is an internal pipeline contract with no external trust boundary in this phase (matching the plan's `<threat_model>` dispositions T-08-01 and T-08-02).

## Self-Check: PASSED

- `src/geometry/schema.ts` — FOUND
- `src/geometry/types.ts` — FOUND
- `src/geometry/index.ts` — FOUND
- `src/geometry/schema.test.ts` — FOUND
- Commit `9f2b231` — FOUND
- Commit `f9fdb6c` — FOUND
