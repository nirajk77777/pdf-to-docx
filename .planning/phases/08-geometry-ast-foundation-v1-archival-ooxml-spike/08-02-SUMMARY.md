---
phase: 8
plan: 02
subsystem: archival
tags: [archival, v1-quarantine, build-config, public-api]
requires: []
provides:
  - src/_v1-archive/ (quarantined v1 pipeline)
  - src/convert.ts (typed throw-stub)
  - src/cli.ts (stub: stderr + exit 1)
  - src/index.ts (v2-only entrypoint)
  - src/llm/index.ts (v2-compatible barrel)
  - src/geometry/index.ts (placeholder for Plan 08-01)
affects:
  - tsconfig.json
  - tsconfig.test.json
  - vitest.config.ts
  - biome.json
  - README.md
tech_stack_added: []
patterns:
  - "Quarantine-not-delete for legacy code: git mv into _v1-archive/, exclude from tsc/vitest/biome, preserve history"
key_files_created:
  - src/_v1-archive/README.md
  - src/geometry/index.ts
  - .planning/phases/08-geometry-ast-foundation-v1-archival-ooxml-spike/08-02-SUMMARY.md
key_files_modified:
  - src/convert.ts
  - src/cli.ts
  - src/index.ts
  - src/llm/index.ts
  - src/llm/provider-openai.test.ts
  - tsconfig.json
  - tsconfig.test.json
  - vitest.config.ts
  - biome.json
  - README.md
decisions:
  - "Archive provider-anthropic.ts + map-to-page.ts + system-prompt.ts + their tests too (Rule 3 deviation): plan kept them in src/llm/ but they import v1 ast which the plan also archives — pnpm tsc would fail. provider-openai, schema, to-openai-strict + their tests stay live (zero v1-ast coupling)."
  - "Archive tests/fixtures/ast/* and tests/mem/stress.test.ts under tests/_v1-archive/ (Rule 3 deviation): they import from src/ast/ and src/extract/, both archived. Adds tests/_v1-archive to vitest/tsconfig/biome exclude lists."
  - "Stub error messages reworded to avoid literal '_v1-archive' string so 'grep -r _v1-archive dist/' returns empty per must_have (the v1 archive location is mentioned in README.md and src/_v1-archive/README.md instead)."
  - "Plan 08-01 (geometry types) not run yet — created empty src/geometry/index.ts placeholder so src/index.ts compiles; Plan 08-01 will overwrite with real types."
metrics:
  duration_min: 18
  completed: 2026-05-13
---

# Phase 8 Plan 02: V1 Archival + V2 Stubs — Summary

Quarantined the full v1 pipeline under `src/_v1-archive/` using `git mv` (history preserved). Reduced `src/index.ts`, `src/convert.ts`, and `src/cli.ts` to v2-shaped stubs. Configured `tsc`, `vitest`, and `biome` to ignore the archive. After Phase 8, the live build is ~30 lines of TypeScript; v2 (Phase 13) will re-implement against the geometry AST.

## What shipped

**Quarantine (Task 1 — commit `7e92280`)**
- `git mv` of: `src/{ast,convert,deterministic,triage,validate,generate,extract,cli}/` → `src/_v1-archive/<same>/`
- `git mv` of: `src/{smoke,cli}.test.ts` → `src/_v1-archive/`
- `git mv` of: `src/llm/{map-to-page,system-prompt}{.ts,.test.ts}` → `src/_v1-archive/llm/`
- New `src/_v1-archive/README.md` sentinel.

**Stubs + config + further archival (Task 2 — commit `b6e3c0c`)**
- `src/convert.ts`: typed `ConvertOptions` / `RunReport` + `convert()` that throws with `"pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13."`.
- `src/cli.ts`: shebang + stderr write + `process.exit(1)`.
- `src/index.ts`: `export * from "./geometry/index.js"` + re-export the `convert` stub.
- `src/llm/index.ts`: drops `convertPage`, `createAnthropicChatModel`, `SUBMIT_PAGE_TOOL`, `SYSTEM_PROMPT`, `mapLlmBlocksToPageContent`. Keeps OpenAI primitives + Zod schema + `toOpenAIStrict`.
- `src/geometry/index.ts`: empty placeholder for Plan 08-01.
- `tsconfig.json` + `tsconfig.test.json`: exclude `src/_v1-archive` (and `tests/_v1-archive` for the test variant).
- `vitest.config.ts`: `test.exclude` adds `src/_v1-archive/**` and `tests/_v1-archive/**`.
- `biome.json`: `files.includes` adds `!src/_v1-archive` and `!tests/_v1-archive`.
- `README.md`: replaced v1 CLI/library docs with a v2-in-progress notice + v1 Archive section.
- Additional archived (deviation Rule 3 — see below): `src/llm/{provider-anthropic.ts, provider-anthropic.test.ts, provider-anthropic.live.test.ts, provider-openai.live.test.ts, index.test.ts}`, `tests/fixtures/ast/*`, `tests/mem/stress.test.ts`.

## Verification

| Check | Result |
|---|---|
| `ls src/_v1-archive/` lists ast, cli, cli.test.ts, convert, deterministic, extract, generate, llm, smoke.test.ts, triage, validate (+ README.md) | PASS |
| `grep "from.*ast/" src/index.ts` returns no matches | PASS (no v1 re-exports) |
| `grep "geometry/index" src/index.ts` finds export | PASS |
| `grep "_v1-archive" tsconfig.json` finds entry | PASS |
| `grep "_v1-archive" tsconfig.test.json` finds entry | PASS |
| `grep "_v1-archive" vitest.config.ts` finds entry | PASS |
| `grep "_v1-archive" biome.json` finds entry | PASS |
| `pnpm typecheck` (tsc + tsc -p tsconfig.test.json) | PASS (exit 0) |
| `pnpm test` (vitest run) | PASS (3 files, 30 tests) |
| `pnpm build` (tsdown ESM+CJS+dts) | PASS |
| `grep -r "_v1-archive" dist/` | PASS (no matches) |
| `node -e "import('./dist/index.js').then(m=>m.convert('','').catch(e=>console.log(e.message)))"` prints "v2 is in progress" | PASS |

Active tests after archival: `src/llm/provider-openai.test.ts`, `src/llm/schema.test.ts`, `src/llm/to-openai-strict.test.ts` (3 files / 30 tests).

## Requirements satisfied

- **V1A-01** (Quarantine v1 directories under src/_v1-archive/) — PASS
- **V1A-02** (Move v1 tests including smoke + cli + map-to-page + system-prompt) — PASS
- **V1A-03** (Reduce convert.ts / cli.ts to typed stubs) — PASS
- **V1A-04** (Update index.ts + tooling configs to ignore archive; README documents archive) — PASS

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking] Archive provider-anthropic.ts + system-prompt.ts + map-to-page.ts (kept in src/llm/ by the plan)**
- **Found during:** Task 2 — `pnpm typecheck` after initial archival
- **Issue:** Plan's `interfaces` block kept `convertPage`, `createAnthropicChatModel`, `SUBMIT_PAGE_TOOL` exports live in `src/llm/index.ts`, but `provider-anthropic.ts` imports `mapLlmBlocksToPageContent` from `./map-to-page.js` and `SYSTEM_PROMPT` from `./system-prompt.js`. The plan archived those two files but kept their importer — `pnpm tsc` errored with `Cannot find module './map-to-page.js'`. Worse: `map-to-page.ts` itself imports `Block, PageContent, TableCell, assertNever` from `../ast/index.js`, which the plan archives. So the entire `provider-anthropic.ts → map-to-page.ts → src/ast/` chain is v1-coupled.
- **Fix:** Also `git mv` `provider-anthropic.{ts,test.ts,live.test.ts}`, `provider-openai.live.test.ts` (uses `convertPage` from anthropic), `index.test.ts` (validates the old barrel), `map-to-page.{ts,test.ts}`, and `system-prompt.{ts,test.ts}` into `src/_v1-archive/llm/`. Update `src/llm/index.ts` to drop the anthropic re-exports. `provider-openai.ts`, `schema.ts`, `to-openai-strict.ts` + their non-live tests stay live (verified no v1-ast coupling).
- **Files modified:** `src/llm/index.ts`, `src/llm/provider-openai.test.ts` (one parity test removed), `src/_v1-archive/llm/*` (additional moves)
- **Commit:** `b6e3c0c`

**2. [Rule 3 — Blocking] Archive tests/fixtures/ast/* and tests/mem/stress.test.ts**
- **Found during:** Task 2 — `pnpm typecheck` (tsconfig.test.json)
- **Issue:** `tests/fixtures/ast/golden-*.ts` files import `DocumentAST` from `../../../src/ast/index.js` (v1); `tests/mem/stress.test.ts` imports `openPdf` from `../../src/extract/index.js` (v1). Both fail after Task 1.
- **Fix:** `git mv tests/fixtures/ast → tests/_v1-archive/fixtures-ast` and `git mv tests/mem → tests/_v1-archive/mem`. Add `tests/_v1-archive` to vitest exclude, tsconfig.test.json exclude, and biome includes-negation.
- **Files modified:** `vitest.config.ts`, `tsconfig.test.json`, `biome.json`
- **Commit:** `b6e3c0c`

**3. [Rule 2 — Missing test-config exclusion] tsconfig.test.json**
- **Found during:** Task 2
- **Issue:** Plan listed `tsconfig.json` but `package.json typecheck` also runs `tsc -p tsconfig.test.json`, which would still try to compile `src/_v1-archive`.
- **Fix:** Add `src/_v1-archive` (and `tests/_v1-archive`) to `tsconfig.test.json` exclude. Without this, `pnpm typecheck` would fail even though `pnpm build` succeeds.
- **Commit:** `b6e3c0c`

**4. [Cosmetic] Stub error message wording**
- **Found during:** Task 2 verification (`grep -r "_v1-archive" dist/`)
- **Issue:** The plan's literal stub strings include `"v1 code is archived under src/_v1-archive/ for reference"`, which leaks `_v1-archive` into `dist/index.js`, `dist/cli.js`, and their sourcemaps. Plan must_have says `dist/` must contain no `_v1-archive` references.
- **Fix:** Shorten stub strings to `"pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13."` only. README.md (not a runtime artifact) carries the longer "v1 code lives in src/_v1-archive/" pointer for humans.
- **Commit:** `b6e3c0c`

### No Architectural Changes (Rule 4)

None — all deviations were direct consequences of the plan's internal inconsistency (kept providers that depend on archived modules). No new tables, services, libraries, or auth model changes.

## Authentication Gates

None.

## Threat Flags

None. The archival operation reduces the public API surface (T-08-03 mitigated: `src/index.ts` no longer re-exports v1 `ast/`, `extract/`, `generate/`, `triage/`). No new network endpoints, no new file access patterns, no new trust boundaries.

## Known Stubs

- **`src/convert.ts`** — `convert()` is a typed throw-stub. **Intentional**: Phase 13 will implement the v2 pipeline. The throw message points users at ROADMAP.md Phase 13.
- **`src/cli.ts`** — Stub that exits 1. **Intentional**: same as above.
- **`src/geometry/index.ts`** — Empty placeholder. **Intentional**: Plan 08-01 will populate with the v2 geometry AST types (`Point`, `BBox`, `Glyph`, `Path`, `ImagePlacement`, `RawPageGeometry`, …). Created here so `src/index.ts` compiles before Plan 08-01 lands.

All three stubs are documented in code comments and in the SUMMARY decisions. They are expected and required for the wave; no user-facing UI surfaces them.

## Commits

| Task | Hash | Subject |
|---|---|---|
| 1 | `7e92280` | refactor(08-02): quarantine v1 pipeline code under src/_v1-archive/ |
| 2 | `b6e3c0c` | refactor(08-02): reduce public surface to v2 stubs + archive v1-coupled llm |

## Self-Check: PASSED

- `src/_v1-archive/README.md` — FOUND
- `src/geometry/index.ts` — FOUND
- `src/convert.ts` (stub) — FOUND
- `src/cli.ts` (stub) — FOUND
- Commit `7e92280` — FOUND in `git log --oneline`
- Commit `b6e3c0c` — FOUND in `git log --oneline`
- `pnpm typecheck` — exit 0
- `pnpm test` — 30/30 passed
- `pnpm build` — exit 0
- `grep -r "_v1-archive" dist/` — empty
- `convert()` throws with "v2 is in progress" — confirmed via node import test
