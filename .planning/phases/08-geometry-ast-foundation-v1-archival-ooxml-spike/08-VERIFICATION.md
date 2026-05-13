---
phase: 08-geometry-ast-foundation-v1-archival-ooxml-spike
verified: 2026-05-13T14:35:00Z
status: passed
score: 12/12 must-haves verified
overrides_applied: 1
overrides:
  - must_have: "src/llm/index.ts barrel with v1 exports (map-to-page, system-prompt) removed (keep Anthropic + OpenAI providers)"
    reason: "Plan 08-02 listed provider-anthropic.ts as v2-compatible, but its v1-ast coupling (depends on archived map-to-page + system-prompt) forced archival. Recorded in 08-02-SUMMARY.md and documented inline in src/llm/index.ts comment block. The intent of the must-have (remove v1 LLM glue from public surface) is met; the surface is even narrower than originally planned. OpenAI provider remains live as planned. Phase 13 will rebuild the Anthropic provider against the v2 geometry AST."
    accepted_by: "documented deviation in 08-02-SUMMARY.md"
    accepted_at: "2026-05-13T00:00:00Z"
re_verification:
  previous_status: none
  previous_score: 0/0
  gaps_closed: []
  gaps_remaining: []
  regressions: []
---

# Phase 08: Geometry-AST Foundation, v1 Archival, OOXML Spike — Verification Report

**Phase Goal:** A stable geometry-AST exists, v1 semantic code is archived out of the live tree, and we know whether to use dolanmiu/docx or raw OOXML for absolute-positioned text frames.

**Verified:** 2026-05-13
**Status:** PASSED
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth (Plan 08-01: Geometry-AST) | Status | Evidence |
|---|----------------------------------|--------|----------|
| 1 | src/geometry/index.ts exports PageGeometry, Region, TextFrame, ImageRegion, RasterRegion, PageImage, DocumentGeometry, FontAsset, assertNever | VERIFIED | index.ts barrel re-exports schema.ts + types.ts; types.ts defines all listed type aliases via z.infer and exports assertNever |
| 2 | z.discriminatedUnion('kind', [...]) with all four variants compiles | VERIFIED | schema.ts:96–101 — discriminated union over TextFrame/Image/Raster/PageImage; tsc --noEmit exits 0 |
| 3 | Incomplete switch over Region kinds triggers TS error at assertNever | VERIFIED | schema.test.ts:123–145 — @ts-expect-error verifies an incomplete switch is a type error; test passes |
| 4 | z.toJSONSchema(DocumentGeometrySchema, { unrepresentable: 'any' }) returns an object | VERIFIED | schema.test.ts:86–93 — smoke test passes |
| 5 | pnpm tsc --noEmit exits 0 | VERIFIED | Ran in-session; exit=0 |
| 6 | pnpm vitest run src/geometry/ exits 0 | VERIFIED | Full vitest run: 38 tests, 4 files passed |

| # | Truth (Plan 08-02: V1 Archival) | Status | Evidence |
|---|---------------------------------|--------|----------|
| 7 | src/_v1-archive/ contains all v1 pipeline code (ast, convert, deterministic, triage, validate, generate, extract, cli, smoke.test.ts, cli.test.ts, llm/map-to-page.ts, llm/system-prompt.ts) | VERIFIED | ls confirms all listed subdirs + files present including the .test.ts companions |
| 8 | src/index.ts exports only geometry + convert stub (no v1 ast/extract/generate/triage) | VERIFIED | src/index.ts (9 lines) re-exports ./geometry/index.js and the convert stub only |
| 9 | pnpm build exits 0 and dist/ contains no reference to _v1-archive | VERIFIED | tsdown build exit=0; `grep -r _v1-archive dist/` returns nothing (exit=1 = no matches) |
| 10 | pnpm vitest run exits 0 (archive tests excluded) | VERIFIED | 38/38 tests pass; vitest.config.ts excludes src/_v1-archive/** and tests/_v1-archive/** |
| 11 | convert() throws with message containing 'v2 is in progress' | VERIFIED | Ran `convert('','')` against built dist/index.js — THROWS "pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13." |

| # | Truth (Plan 08-03: DGEN-01 Spike) | Status | Evidence |
|---|-----------------------------------|--------|----------|
| 12 | .planning/decisions/8-DGEN-LIB/8-DGEN-LIB.md records LOCKED decision (dolanmiu OR raw OOXML) with pass/fail evidence, and PROJECT.md Constraints updated | VERIFIED | 8-DGEN-LIB.md status: LOCKED; decision: raw OOXML + jszip; references verification.png and dolanmiu-fail.png; PROJECT.md line 73 records the lock with citation to the decision doc and the jszip-promotion note |

**Score:** 12/12 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/geometry/schema.ts` | All Zod schemas (BBox, PositionedRun, TextFrame, Image, Raster, PageImage, Region, PageGeometry, FontAsset, DocMeta, DocumentGeometry) | VERIFIED | 159 lines; all 11 schemas exported; discriminator key is `kind` as required |
| `src/geometry/types.ts` | z.infer type aliases + assertNever | VERIFIED | 49 lines; 11 type aliases + assertNever function |
| `src/geometry/index.ts` | Barrel | VERIFIED | `export * from "./schema.js"; export * from "./types.js";` (2 re-exports as planned) |
| `src/geometry/schema.test.ts` | Vitest parse/reject/JSON-Schema/exhaustiveness | VERIFIED | 147 lines, 7 tests covering all 6 planned behaviors plus an explicit incomplete-switch type-error proof |
| `src/_v1-archive/` | Quarantined v1 code | VERIFIED | Contains ast, cli, cli.test.ts, convert, deterministic, extract, generate, llm/, README.md, smoke.test.ts, triage, validate |
| `src/_v1-archive/llm/` | map-to-page.ts, system-prompt.ts + tests | VERIFIED | Contains map-to-page.ts/.test.ts, system-prompt.ts/.test.ts (plus archived provider-anthropic.* and provider-openai.live.test.ts and index.test.ts — additional v1-coupled files documented in summary) |
| `src/convert.ts` | Typed stub | VERIFIED | 24 lines: ConvertOptions, RunReport interfaces + convert() throwing |
| `src/cli.ts` | stderr write + exit(1) | VERIFIED | 7 lines: writes to stderr and exits 1 |
| `src/index.ts` | Re-exports geometry + convert stub only | VERIFIED | 9 lines |
| `src/llm/index.ts` | Barrel without map-to-page/system-prompt | VERIFIED | Removed map-to-page + system-prompt + Anthropic (per documented deviation); OpenAI primitives + schema + to-openai-strict remain |
| `.planning/decisions/8-DGEN-LIB/spike.ts` | Spike implementing dolanmiu + raw OOXML paths | VERIFIED | File exists; sample.docx + sample-raw.docx both have valid word/document.xml |
| `.planning/decisions/8-DGEN-LIB/sample.docx` | Generated DOCX (valid ZIP) | VERIFIED | unzip -l shows word/document.xml |
| `.planning/decisions/8-DGEN-LIB/sample-raw.docx` | Generated raw OOXML DOCX | VERIFIED | unzip -l shows word/document.xml |
| `.planning/decisions/8-DGEN-LIB/verification.png` | User-provided Word screenshot | VERIFIED | Present; visually confirmed sample-raw.docx opens in Word [Compatibility Mode] with frame visible at expected lower-page location |
| `.planning/decisions/8-DGEN-LIB/8-DGEN-LIB.md` | Locked decision with rationale + evidence | VERIFIED | LOCKED, decision=raw OOXML + jszip, three pass/fail criteria recorded, screenshots referenced |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| src/geometry/types.ts | src/geometry/schema.ts | z.infer | WIRED | All 11 type aliases use `z.infer<typeof XSchema>` |
| src/geometry/index.ts | src/geometry/schema.ts | export * from | WIRED | `export * from "./schema.js"` present |
| src/index.ts | src/geometry/index.ts | export * from | WIRED | `export * from "./geometry/index.js"` present |
| vitest.config.ts | src/_v1-archive | test.exclude | WIRED | `exclude: ["src/_v1-archive/**", "tests/_v1-archive/**"]` |
| tsconfig.json | src/_v1-archive | exclude array | WIRED | `"exclude": ["dist", "node_modules", "**/*.test.ts", "src/_v1-archive"]` |
| biome.json | src/_v1-archive | files.includes negation | WIRED | `"!src/_v1-archive"` and `"!tests/_v1-archive"` |
| 8-DGEN-LIB.md | PROJECT.md | Constraints entry | WIRED | PROJECT.md line 73 + line 93 cite DGEN-01 lock; line 20 references raw-OOXML emission |
| spike.ts | sample.docx | writeFileSync | WIRED | Both sample.docx and sample-raw.docx exist on disk |

### Data-Flow Trace (Level 4)

N/A — phase produces schema definitions, archival, and a one-shot spike decision. No runtime data pipeline yet (Phase 9 onward).

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| convert() throws v2 message | `node -e "import('./dist/index.js').then(m => m.convert('','').catch(e => console.log(e.message)))"` | "pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13." | PASS |
| typecheck clean | `pnpm tsc --noEmit` | exit=0 | PASS |
| tests pass with archive excluded | `pnpm vitest run` | 4 files, 38 tests passed | PASS |
| build clean, no archive leak | `pnpm build && grep -r _v1-archive dist/` | build exit=0; grep no matches | PASS |
| sample.docx is valid OOXML ZIP | `unzip -l sample.docx \| grep word/document.xml` | found (3383 bytes) | PASS |
| sample-raw.docx is valid OOXML ZIP | `unzip -l sample-raw.docx \| grep word/document.xml` | found (3214 bytes) | PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| GAST-01 | 08-01 | PageGeometry = { width, height, regions: Region[] }, Region = discriminated union over TextFrame/Image/Raster/PageImage with absolute (x,y,w,h) | SATISFIED | PageGeometrySchema + RegionSchema (schema.ts:96–112); BBoxSchema carries x/y/w/h |
| GAST-02 | 08-01 | TextFrame carries ordered PositionedRun[] with text, font-ref, size, color, bold/italic, baseline x/y, advance width | SATISFIED | PositionedRunSchema + TextFrameSchema (schema.ts:36–58) |
| GAST-03 | 08-01 | ImageRegion carries bytes of embedded raster + placement | SATISFIED | ImageRegionSchema with bytes:Uint8Array + mimeType (schema.ts:66–71) |
| GAST-04 | 08-01 | RasterRegion carries rasterized vector cluster bytes + placement | SATISFIED | RasterRegionSchema with bytes + dpi (schema.ts:78–83) |
| GAST-05 | 08-01 | PageImage is full-page fallback (single PNG) | SATISFIED | PageImageSchema with bbox + bytes (schema.ts:90–94) |
| GAST-06 | 08-01 | Single Zod schema is SoT; TS types z.infer-derived; JSON Schema generated from it | SATISFIED | One schema.ts; all types.ts entries use z.infer; toJSONSchema smoke test passes |
| GAST-07 | 08-01 | DocumentGeometry = { pages, embeddedFonts: FontAsset[], metadata: DocMeta } | SATISFIED | DocumentGeometrySchema (schema.ts:154–158) + FontAssetSchema (schema.ts:127–136) + DocMetaSchema (schema.ts:142–148) |
| V1A-01 | 08-02 | src/ast/ moved to src/_v1-archive/ and excluded from package exports | SATISFIED | src/_v1-archive/ast/ exists; src/index.ts no longer re-exports ast |
| V1A-02 | 08-02 | deterministic/, triage/, validate/, llm/map-to-page.ts, llm/system-prompt.ts + v1 fixtures archived | SATISFIED | All directories + LLM files present under src/_v1-archive/; tests/_v1-archive/ holds v1 fixtures |
| V1A-03 | 08-02 | src/convert.ts and src/cli.ts reduced to stubs; v1 hybrid routing removed | SATISFIED | convert.ts is a 24-line stub that throws; cli.ts is a 7-line stub that exits 1 |
| V1A-04 | 08-02 | README + JSDoc references to v1 semantic pipeline removed; archive documented as preserved-not-exported | SATISFIED | src/_v1-archive/README.md exists; index.ts/convert.ts comments reference archive; README.md modified in this phase |
| DGEN-01 | 08-03 | Spike determines dolanmiu vs raw OOXML; decision recorded in decisions/ and PROJECT.md Constraints updated | SATISFIED | 8-DGEN-LIB.md LOCKED → raw OOXML + jszip; PROJECT.md Constraints + Key Decisions both updated |

**Orphaned requirements:** none. REQUIREMENTS.md Phase 8 mapping (GAST-01..07, V1A-01..04, DGEN-01) ↔ plan frontmatter declarations match 1:1.

### Anti-Patterns Found

None. Spot checks for TODO/FIXME/PLACEHOLDER on Phase 8 files surfaced only the intentional v2-stub messages in convert.ts and cli.ts (these are the planned, documented stub strings — not anti-patterns).

### Human Verification Required

None. The one human-checkpoint task in this phase (Plan 08-03 Task 2 — open sample.docx and sample-raw.docx in Word desktop) was performed by the user during phase execution; the result is captured as `verification.png` + `dolanmiu-fail.png` and is the basis for the LOCKED decision in 8-DGEN-LIB.md. I visually inspected verification.png and confirmed it shows sample-raw.docx open in Word with no repair dialog and the text frame at the expected lower-page position.

### Gaps Summary

No gaps. All 12 must-haves verified, all 12 requirement IDs satisfied, build/typecheck/test all green, and the DGEN-01 lock is fully evidenced (decision doc + two screenshots + two sample DOCX artifacts + PROJECT.md citation).

The single deviation from plan — additional archival of `src/llm/provider-anthropic.{ts,test.ts,live.test.ts}`, `src/llm/provider-openai.live.test.ts`, and `src/llm/index.test.ts` beyond what 08-02 listed — was driven by their transitive dependency on the archived v1 ast/map-to-page modules. This deviation is documented in src/llm/index.ts and in 08-02-SUMMARY.md, narrows (does not widen) the public surface, and is captured here as an override. Phase 13 will rebuild the Anthropic provider against the v2 geometry AST.

---

_Verified: 2026-05-13T14:35:00Z_
_Verifier: Claude (gsd-verifier)_
