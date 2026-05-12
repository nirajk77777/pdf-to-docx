---
phase: 01-foundations-ast-options-context-ci
plan: "01"
subsystem: scaffold
tags: [package-json, typescript, biome, vitest, tsdown, dual-publish, changesets]
dependency_graph:
  requires: []
  provides: [package-scaffold, tsconfig, toolchain]
  affects: [02-ast-schema, 03-ci-matrix]
tech_stack:
  added:
    - zod@4.4.3
    - tsdown@0.22.0
    - vitest@4.1.6
    - typescript@5.9.3
    - "@biomejs/biome@2.4.15"
    - "@changesets/cli@2.31.0"
    - "@arethetypeswrong/cli@0.18.2"
    - publint@0.3.20
    - tsx@4.21.0
    - "@types/node@22.19.19"
  patterns:
    - dual ESM+CJS publish via tsdown with fixedExtension:false
    - per-condition exports map (import.types + require.types) for attw compliance
    - engine-strict=true in .npmrc for Node >=22.12 enforcement
    - Biome 2.4 for lint+format (replaces ESLint+Prettier)
    - verbatimModuleSyntax + NodeNext for honest ESM/CJS dual-publish
key_files:
  created:
    - package.json
    - tsconfig.json
    - biome.json
    - vitest.config.ts
    - tsdown.config.ts
    - src/index.ts
    - src/smoke.test.ts
    - LICENSE
    - .npmrc
    - .changeset/config.json
    - pnpm-lock.yaml
  modified:
    - .gitignore
decisions:
  - "Split exports map types per condition (import.types + require.types) to satisfy attw dual-publish check"
  - "Set fixedExtension: false in tsdown to output .js not .mjs for ESM (package.json type:module)"
  - "Biome schema pinned to 2.4.15 (installed version); ignore renamed to includes in files section"
metrics:
  duration: "~25 minutes"
  completed: "2026-05-12T10:24:45Z"
  tasks_completed: 3
  files_created: 11
  files_modified: 2
---

# Phase 01 Plan 01: Package Scaffold Summary

Package skeleton for pdf-to-docx established with dual ESM+CJS tsdown build, strict TypeScript NodeNext config, Biome 2.4 lint/format, vitest 4 smoke tests, and changesets release tooling — all six toolchain commands green.

## Files Created

| Path | Purpose |
|------|---------|
| `package.json` | Package manifest: pdf-to-docx, engines.node >=22.12, dual ESM+CJS exports map, all locked devDependencies |
| `tsconfig.json` | Strict TypeScript + NodeNext + exhaustiveness flags (noUncheckedIndexedAccess, exactOptionalPropertyTypes) |
| `biome.json` | Biome 2.4.15 lint+format: double quotes, 100 char width, noExplicitAny error, noNonNullAssertion warn |
| `vitest.config.ts` | Vitest 4 config targeting src/**/*.test.ts with v8 coverage |
| `tsdown.config.ts` | Dual ESM+CJS build, dts:true, fixedExtension:false for correct .js output |
| `src/index.ts` | Library entrypoint placeholder (`export {}`) |
| `src/smoke.test.ts` | Smoke test: zod v4 toJSONSchema present, Node >=22.12 verified |
| `LICENSE` | MIT License, year 2026, copyright Niraj K |
| `.npmrc` | `engine-strict=true` — makes pnpm refuse Node <22.12 |
| `.changeset/config.json` | Changesets config: access:public, baseBranch:main |
| `pnpm-lock.yaml` | Deterministic lockfile (pnpm 9.15.0, 238 packages) |

## Files Modified

| Path | Change |
|------|--------|
| `.gitignore` | Replaced old project ignores with node_modules, dist, .env, .DS_Store, coverage, .planning |
| `vitest.build.config.ts` | Deleted — leftover from old express-rest-decorators project |

## Resolved Dependency Versions (from pnpm-lock.yaml)

| Package | Resolved Version |
|---------|-----------------|
| zod | 4.4.3 |
| typescript | 5.9.3 |
| vitest | 4.1.6 |
| tsdown | 0.22.0 |
| @biomejs/biome | 2.4.15 |
| @changesets/cli | 2.31.0 |
| @arethetypeswrong/cli | 0.18.2 |
| publint | 0.3.20 |
| tsx | 4.21.0 |
| @types/node | 22.19.19 |

## Toolchain Commands Verified Green

| Command | Result |
|---------|--------|
| `pnpm install` | 238 packages, 0 errors |
| `pnpm build` | dist/index.js, dist/index.cjs, dist/index.d.ts, dist/index.d.cts |
| `pnpm test` | 2/2 tests pass (zod v4 + Node version floor) |
| `pnpm lint` | 9 files checked, no errors |
| `pnpm publint` | All good |
| `pnpm attw --pack` | No problems found (all 4 resolution modes green) |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed exports map for attw dual-publish compliance**
- **Found during:** Task 3 (pnpm attw --pack run)
- **Issue:** Plan specified a top-level `"types"` key in the exports condition. This causes attw to report "Masquerading as ESM" for the CJS path because `.d.ts` is treated as ESM types.
- **Fix:** Split into `import.types: ./dist/index.d.ts` and `require.types: ./dist/index.d.cts` per-condition entries.
- **Files modified:** `package.json`
- **Commit:** 6511a2f

**2. [Rule 1 - Bug] Fixed tsdown ESM output extension**
- **Found during:** Task 2/3 verification (pnpm build produced .mjs not .js)
- **Issue:** tsdown defaults to `fixedExtension: true` when `target: "node22"` (which implies `platform: node`). This causes ESM output to use `.mjs` instead of `.js`, mismatching the exports map pointing to `./dist/index.js`.
- **Fix:** Added `fixedExtension: false` to `tsdown.config.ts` to use `.js` for ESM (correct for `"type": "module"` packages).
- **Files modified:** `tsdown.config.ts`
- **Commit:** 6511a2f

**3. [Rule 1 - Bug] Fixed Biome config for installed version 2.4.15**
- **Found during:** Task 3 (pnpm lint run)
- **Issue:** Plan specified schema `2.4.0` but pnpm installed `2.4.15` (satisfies `^2.4.0`). Biome 2.4.15 renamed `files.ignore` to `files.includes` and enforces schema version match.
- **Fix:** Updated schema URL to `2.4.15`, changed `ignore: [...]` to `includes: ["**", "!dist", "!node_modules", "!coverage"]`.
- **Files modified:** `biome.json`
- **Commit:** 6511a2f

**4. [Rule 3 - Blocking] Removed vitest.build.config.ts leftover**
- **Found during:** Task 3 (pnpm lint run)
- **Issue:** Old express-rest-decorators `vitest.build.config.ts` referenced `unplugin-swc` (not in package.json) and failed Biome formatting check.
- **Fix:** Deleted the file — it has no role in the pdf-to-docx project.
- **Files modified:** `vitest.build.config.ts` (deleted)
- **Commit:** 6511a2f

## Deferred Items

- `README.md` — deferred to Phase 7 (publish phase). Listed in `package.json#files` but not yet created.
- `tsdown` peer dependency warning: `rolldown-plugin-dts@0.25.0` expects `typescript@^6.0.0` but `5.9.3` is installed. Builds and dts generation work correctly; will re-evaluate when upgrading TypeScript.
- Engine-strict Node 20 rejection — cannot be auto-tested in this environment (running Node 24.3.0). CI matrix in Plan 03 will cover this.

## Threat Flags

None — this plan creates no network endpoints, auth paths, or trust boundaries. The `.npmrc` `engine-strict=true` and `.gitignore` exclusion of `.env` address T-01-01 and T-01-04 from the threat register.

## Known Stubs

- `src/index.ts` contains only `export {}` — intentional placeholder. Plan 02 (AST schema) will add first real exports.

## Self-Check: PASSED

All files verified present. All commits verified in git log.
- `62eafe0` — Task 1: package.json, .npmrc, .gitignore, LICENSE
- `0baea0e` — Task 2: tsconfig.json, biome.json, vitest.config.ts, tsdown.config.ts, src/index.ts
- `6511a2f` — Task 3: pnpm-lock.yaml, .changeset/config.json, src/smoke.test.ts + deviations
