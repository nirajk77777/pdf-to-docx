---
phase: 01-foundations-ast-options-context-ci
verified: 2026-05-12T14:43:00Z
status: passed
score: 16/16 must-haves verified
overrides_applied: 0
---

# Phase 1: Foundations (AST, Options, Context, CI) Verification Report

**Phase Goal:** Stand up the package skeleton, AST schema, TypeScript/Biome/vitest/tsdown toolchain, and CI matrix that all downstream phases depend on.
**Verified:** 2026-05-12T14:43:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | `package.json` has `engines.node >=22.12`; pnpm install on Node 20 fails | ✓ VERIFIED | `"node": ">=22.12"` at package.json:7; `.npmrc` has `engine-strict=true`; `engine-floor.yml` proves inversion |
| 2 | TypeScript strict-mode compiles `src/index.ts` with NodeNext module resolution | ✓ VERIFIED | `tsconfig.json` has `"module": "NodeNext"`, `"strict": true`; `pnpm typecheck` exits 0 with no errors |
| 3 | Biome lint + format runs clean | ✓ VERIFIED | `pnpm lint` exits 0 — "Checked 15 files in 4ms. No fixes applied." |
| 4 | vitest passes a smoke test that imports from `src/index.ts` | ✓ VERIFIED | `pnpm test` — 20/20 tests pass across 3 test files |
| 5 | tsdown produces dual ESM (.js) + CJS (.cjs) output with .d.ts and .d.cts | ✓ VERIFIED | `dist/index.js`, `dist/index.cjs`, `dist/index.d.ts`, `dist/index.d.cts`, all 4 present |
| 6 | publint and @arethetypeswrong/cli pass on built dist/ artifacts | ✓ VERIFIED | `pnpm publint` → "All good!"; `pnpm attw --pack` → all 4 resolution modes green (node10, node16 CJS, node16 ESM, bundler) |
| 7 | MIT LICENSE file exists with year 2026 and project owner name | ✓ VERIFIED | `LICENSE` contains "MIT License\nCopyright (c) 2026 Niraj K" |
| 8 | `Block`, `TextRun`, `PageContent`, `DocumentAST` exported from `src/ast/` as TypeScript discriminated unions | ✓ VERIFIED | All 4 exported in `dist/index.d.ts` single `export {}` line; re-exported via `src/ast/index.ts` → `src/index.ts` |
| 9 | Block is a discriminated union over 7 variants: heading, paragraph, list, table, image, pageBreak, horizontalRule | ✓ VERIFIED | `src/ast/schema.ts:128-136` — `z.discriminatedUnion("type", [...])` with all 7 `z.literal(...)` members confirmed |
| 10 | TypeScript exhaustiveness check fires when a Block variant is missing from a switch — proven by compile-fail fixture | ✓ VERIFIED | `src/ast/types.test.ts` has `@ts-expect-error` on incomplete switch; `pnpm typecheck` exits 0 (comment is required, not unused) |
| 11 | A single Zod v4 schema in `src/ast/schema.ts` mirrors the AST | ✓ VERIFIED | `src/ast/schema.ts` is sole definition; `z.discriminatedUnion` with `z.lazy` for recursion; `BlockSchema: z.ZodType<BlockInput>` at line 128 |
| 12 | TypeScript types in `src/ast/types.ts` are derived from the Zod schema via `z.infer` | ✓ VERIFIED | 16 `z.infer<typeof ...Schema>` derivations in `src/ast/types.ts`; no manual type duplication |
| 13 | `z.toJSONSchema(BlockSchema)` is callable and returns a JSON Schema object | ✓ VERIFIED | `src/ast/schema.test.ts` tests this with `{ unrepresentable: "any" }`; test passes in the 20/20 run |
| 14 | `src/index.ts` re-exports the AST surface so consumers import from the package root | ✓ VERIFIED | `src/index.ts` contains `export * from "./ast/index.js"`; `dist/index.d.ts` exports Block, TextRun, DocumentAST, PageContent, assertNever, all schemas |
| 15 | CI matrix is exactly 3×2 (ubuntu/macos/windows × 22/24) with SHA-pinned actions and engine-floor proof | ✓ VERIFIED | `ci.yml` has `os: [ubuntu-latest, macos-latest, windows-latest]` and `node: [22, 24]`; all 3 third-party actions pinned to 40-hex-char commit SHAs |
| 16 | Dependabot is configured for github-actions and npm weekly updates | ✓ VERIFIED | `.github/dependabot.yml` with both `package-ecosystem: "github-actions"` and `"npm"` at `interval: "weekly"` |

**Score:** 16/16 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `package.json` | engines.node, exports map, scripts | ✓ VERIFIED | All present; exports map uses per-condition types (intentional deviation from plan template — attw compliance) |
| `tsconfig.json` | NodeNext + strict mode | ✓ VERIFIED | `"module": "NodeNext"`, `"strict": true`, `"noUncheckedIndexedAccess": true`, `"exactOptionalPropertyTypes": true` |
| `biome.json` | Biome 2.4 config | ✓ VERIFIED | Exists with schema pinned to installed version 2.4.15; files uses `includes` not `ignore` (biome 2.4.15 API) |
| `vitest.config.ts` | vitest 4 config | ✓ VERIFIED | 7 lines, `include: ["src/**/*.test.ts"]`, `environment: "node"` |
| `tsdown.config.ts` | Dual ESM+CJS build | ✓ VERIFIED | `format: ["esm", "cjs"]`, `dts: true`, `fixedExtension: false` (deviation to produce `.js` not `.mjs`) |
| `src/index.ts` | Public entrypoint with AST re-exports | ✓ VERIFIED | `export * from "./ast/index.js"` — substantive, not stub |
| `LICENSE` | MIT 2026 Niraj K | ✓ VERIFIED | Exact content matches |
| `.gitignore` | node_modules, dist, .env | ✓ VERIFIED | All 3 patterns present plus .DS_Store, coverage, .planning |
| `src/ast/schema.ts` | Zod v4 schemas for all types | ✓ VERIFIED | 16+ exported consts; z.discriminatedUnion; z.lazy; z.url() for href |
| `src/ast/types.ts` | z.infer-derived types + assertNever | ✓ VERIFIED | 16 z.infer derivations; `assertNever` exported |
| `src/ast/index.ts` | Barrel re-exports | ✓ VERIFIED | 21 lines; re-exports schemas from schema.js and types from types.js |
| `src/ast/schema.test.ts` | Zod parse/reject tests; toJSONSchema | ✓ VERIFIED | Exists with describe blocks; included in passing 20/20 test run |
| `src/ast/types.test.ts` | @ts-expect-error exhaustiveness fixture | ✓ VERIFIED | Contains `@ts-expect-error`; typecheck confirms it is required (not unused) |
| `.github/workflows/ci.yml` | 3×2 matrix CI | ✓ VERIFIED | Exact matrix; all steps present; SHA-pinned; fail-fast: false; concurrency; permissions: contents: read |
| `.github/workflows/engine-floor.yml` | Node 20 install fails proof | ✓ VERIFIED | node-version: 20; inverted exit code logic; "should FAIL" in step name |
| `.github/dependabot.yml` | Weekly bumps for actions + npm | ✓ VERIFIED | Both ecosystems; weekly interval; dev-dependencies group |
| `pnpm-lock.yaml` | Deterministic lockfile | ✓ VERIFIED | Present at repo root (238 packages per SUMMARY) |
| `.changeset/config.json` | Changesets config access:public | ✓ VERIFIED | `"access": "public"`, `"baseBranch": "main"` |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `package.json#engines.node` | pnpm install behavior | `.npmrc` engine-strict=true | ✓ WIRED | `.npmrc` has `engine-strict=true`; `engine-floor.yml` provides end-to-end proof |
| `package.json#exports` | `src/index.ts` via tsdown build | dual ESM/CJS exports map | ✓ WIRED | Per-condition exports map with `import.types` and `require.types`; attw confirms all 4 resolution modes green |
| `package.json#scripts.prepublishOnly` | publint + attw | prepublish validation | ✓ WIRED | `"pnpm build && pnpm publint && pnpm attw"` in prepublishOnly |
| `src/ast/types.ts` | `src/ast/schema.ts` | `z.infer<typeof ...Schema>` | ✓ WIRED | 16 `z.infer` calls import from `./schema.js` |
| `src/ast/schema.ts` (BlockSchema) | future LLM tool-use JSON Schema (Phase 4) | `z.toJSONSchema()` | ✓ WIRED | `z.toJSONSchema` is callable (with `unrepresentable: "any"` for Phase 1); LCD transformation deferred to Phase 4 per plan |
| `src/index.ts` | `src/ast/index.ts` | barrel re-export | ✓ WIRED | `export * from "./ast/index.js"` confirmed in src/index.ts |
| `.github/workflows/ci.yml` | `package.json` scripts | pnpm step commands | ✓ WIRED | 7 steps: install, typecheck, build, test, lint, publint, attw --pack |
| `.github/workflows/engine-floor.yml` | `package.json` engines + `.npmrc` | pnpm install on Node 20 | ✓ WIRED | Inverted exit code verifies engine-strict enforcement end-to-end |
| `.github/dependabot.yml` | `.github/workflows/*.yml` | github-actions ecosystem | ✓ WIRED | `package-ecosystem: "github-actions"` with weekly schedule |

### Data-Flow Trace (Level 4)

Not applicable — Phase 1 produces no dynamic-data-rendering components. All artifacts are schema definitions, type exports, toolchain configs, and CI workflows. No user-visible rendering surfaces exist.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| vitest 20 tests pass (smoke + AST schema + AST types) | `pnpm test` | "20 passed (20)" | ✓ PASS |
| TypeScript strict compilation exits 0 | `pnpm typecheck` | exit 0, no errors | ✓ PASS |
| Biome lint exits clean | `pnpm lint` | "No fixes applied" exit 0 | ✓ PASS |
| publint reports "All good!" | `pnpm publint` | "All good!" | ✓ PASS |
| attw all 4 resolution modes green | `pnpm attw --pack` | node10/node16-CJS/node16-ESM/bundler all green | ✓ PASS |
| dist/ contains all 4 output files | `ls dist/` | index.js, index.cjs, index.d.ts, index.d.cts (plus maps) | ✓ PASS |
| `export * from "./ast/index.js"` wires src/index.ts | read src/index.ts | exact match | ✓ PASS |
| All 7 Block variants present as z.literal | grep per variant | all 7 PASS | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|---------|
| AST-01 | 01-02-PLAN.md | `Block` discriminated union covering 7 variants with all specified fields | ✓ SATISFIED | `z.discriminatedUnion("type", [7 members])` in schema.ts:128-136; level, runs, alignment, colSpan/rowSpan/header, etc. all present |
| AST-02 | 01-02-PLAN.md | `TextRun` with text/bold/italic/underline/strike/superscript/subscript/fontSize/fontFamily/color/equation/href | ✓ SATISFIED | `TextRunSchema` at schema.ts:5-18 includes all 12 fields; `href: z.url()` (Zod 4 z.url, not deprecated z.string().url()) |
| AST-03 | 01-02-PLAN.md | `PageContent { pageNumber, blocks, source, confidence, notes? }` and `DocumentAST { pages, metadata }` | ✓ SATISFIED | Both schemas present at schema.ts:138-157; source enum `["deterministic", "llm"]` present |
| AST-04 | 01-02-PLAN.md | Single Zod v4 schema as source of truth; TypeScript types via z.infer; z.toJSONSchema callable | ✓ SATISFIED | schema.ts is sole definition; types.ts has 16 z.infer derivations; schema.test.ts tests z.toJSONSchema callability |
| API-07 | 01-01-PLAN.md | `engines.node >= 22.12` enforced in package.json | ✓ SATISFIED | package.json:7 has `"node": ">=22.12"`; .npmrc has `engine-strict=true`; engine-floor.yml proves enforcement |
| DIST-03 | 01-03-PLAN.md | CI matrix: ubuntu/macOS/windows × Node 22 / Node 24 | ✓ SATISFIED | ci.yml has `os: [ubuntu-latest, macos-latest, windows-latest]` × `node: [22, 24]` = exactly 6 jobs |

All 6 Phase 1 requirements satisfied. No orphaned requirements for Phase 1.

### Anti-Patterns Found

| File | Pattern | Severity | Impact |
|------|---------|----------|--------|
| None | — | — | — |

No TODO/FIXME/placeholder comments found in any Phase 1 source files. The one intentional stub (`src/index.ts` containing only `export {}` at Plan 01 end) was resolved in Plan 02 when AST re-exports were wired — the final `src/index.ts` contains `export * from "./ast/index.js"` with full downstream wiring.

Noted deviations (all intentional and documented in SUMMARY files — not anti-patterns):
- **Exports map structure:** Plan 01 template specified a single top-level `"types"` key; actual implementation uses per-condition `import.types` / `require.types` to satisfy attw's dual-publish typings check. attw confirms all green.
- **tsdown `fixedExtension: false`:** Added to produce `.js` (not `.mjs`) for ESM output, matching the `exports` map pointing to `./dist/index.js`.
- **biome.json schema version 2.4.15:** Biome installed at 2.4.15 (satisfies `^2.4.0`) enforces schema version match; `files.includes` used instead of `files.ignore` per 2.4.15 API.
- **z.toJSONSchema with `{ unrepresentable: "any" }`:** Required because `z.instanceof(Uint8Array)` in ImageBlockSchema has no direct JSON Schema equivalent; option added to test call only. LCD transformation deferred to Phase 4 per plan.

### Human Verification Required

No items require human verification. All Phase 1 must-haves are programmatically verifiable and have been confirmed via direct code inspection and live toolchain execution.

### Gaps Summary

No gaps. All 16 must-haves verified. Phase 1 goal is achieved.

The package skeleton is fully functional: dual ESM+CJS build produces all 4 artifacts, strict TypeScript compiles clean, Biome lints clean, 20 vitest tests pass (smoke test proving Zod v4 + Node version floor, 13 AST schema parse/reject tests, and 3 exhaustiveness tests), publint and attw both pass, CI matrix is exactly 3×2 with SHA-pinned actions, engine-floor proof is wired, and Dependabot is configured. The Zod schema is the single source of truth with all 6 PLAN-declared requirements satisfied.

---

_Verified: 2026-05-12T14:43:00Z_
_Verifier: Claude (gsd-verifier)_
