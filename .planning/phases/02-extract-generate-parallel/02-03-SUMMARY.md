---
phase: 02-extract-generate-parallel
plan: 03
status: complete
requirements:
  - DIST-04
  - API-06
key-files:
  created:
    - tests/install-matrix/README.md
    - tests/install-matrix/cjs/package.json
    - tests/install-matrix/cjs/smoke.cjs
    - tests/install-matrix/cjs/tiny-ast.cjs
    - tests/install-matrix/esm/package.json
    - tests/install-matrix/esm/smoke.mjs
    - tests/install-matrix/esm/tiny-ast.mjs
    - tests/install-matrix/esm/index.ts
    - tests/install-matrix/esm/tsconfig.json
    - tests/install-matrix/nextjs/package.json
    - tests/install-matrix/nextjs/next.config.mjs
    - tests/install-matrix/nextjs/tsconfig.json
    - tests/install-matrix/nextjs/app/api/convert/route.ts
    - tests/install-matrix/nextjs/smoke.sh
    - scripts/install-matrix.sh
    - .github/workflows/install-matrix.yml
    - .github/workflows/mem-stress.yml
  modified:
    - src/index.ts
    - package.json
    - .gitignore
    - tsconfig.test.json
    - tests/mem/stress.test.ts
---

# 02-03 Publish Scaffold — SUMMARY

## What was built

Wave-3 convergence: public barrel + install-matrix proof-of-life + CI.

### Task 1 — public barrel + install-matrix fixtures
- `src/index.ts` extended (single-writer, BLOCKER-2 resolution): now re-exports `./ast`, `./extract`, `./generate`. Three `export *` lines verified.
- `dist/index.d.ts` exposes 7 symbols matching the {generateDocx, openPdf, PdfEncryptedError, PdfOpenError, DocumentAST, ...} contract (grep count = 7).
- CJS / ESM / Next.js install-matrix fixtures created with smoke scripts that install the **packed tarball** (not a workspace link) and exercise the published surface.
- `tests/install-matrix/esm/index.ts` — WARNING-7 mitigation. Real typed consumer file imported with `tsc --noEmit -p tsconfig.json` (bundler moduleResolution).
- `scripts/install-matrix.sh` orchestrates the local gauntlet; wired as `pnpm test:install-matrix`.

### Task 2 — CI workflows
- `.github/workflows/install-matrix.yml` — two jobs (`build-tarball` then `install-matrix` matrix over `[cjs, esm, nextjs]`, `needs: build-tarball`). All actions SHA-pinned (Pattern S7 / T-02-14). `permissions: contents: read`, concurrency with `cancel-in-progress: true`. ESM case runs `tsc --noEmit` before `node smoke.mjs`.
- `.github/workflows/mem-stress.yml` — single job wrapping `pnpm test:mem` in `continue-on-error: true` (Phase 2 only; Phase 7 promotes to release-blocker). Uploads `mem-stress.log` artifact regardless of outcome.

## Verification gate (all green)

| Check | Result |
|---|---|
| `pnpm typecheck` (tsconfig + tsconfig.test) | ✓ |
| `pnpm build` | ✓ — ESM 308 kB / CJS 309 kB |
| `pnpm lint` (biome) | ✓ |
| `pnpm test` | ✓ — 5 files, 41 tests |
| `pnpm publint` | ✓ All good |
| `pnpm attw --pack` | ✓ node10 / node16 (CJS) / node16 (ESM) / bundler all 🟢 |
| `pnpm pack` | ✓ `pdf-to-docx-0.0.0.tgz` (468 kB) |
| `pnpm test:install-matrix` — CJS fixture | ✓ `CJS smoke ok: bytes=8604` |
| `pnpm test:install-matrix` — ESM `tsc --noEmit` | ✓ |
| `pnpm test:install-matrix` — ESM fixture | ✓ `ESM smoke ok: bytes=8604` |
| `pnpm test:install-matrix` — Next.js `next build` | ✓ Compiled successfully, `/api/convert` route registered |

Tarball contents (verified by `pnpm pack`): `dist/index.{js,cjs,d.ts,d.cts,*.map}`, `LICENSE`, `package.json`, `README.md` — no pollution (T-02-13).

## Deviations / fixes applied beyond plan as-written

1. **`tsconfig.test.json` exclude** — Wave-2's broadened `include: ["tests/**/*.ts"]` swept in the install-matrix consumer fixtures, which are intended to typecheck only inside their *installed* scope (against `node_modules/pdf-to-docx`, not relative source). Added `exclude: ["dist", "node_modules", "tests/install-matrix/**"]`. The consumer-side TS proof still runs — via `tsc --noEmit -p tests/install-matrix/esm/tsconfig.json` inside the orchestrator script, against the *installed tarball*, which is the actual WARNING-7 contract.
2. **`tests/mem/stress.test.ts`** import path `../../src/extract/index.ts` → `.js`. The Wave-2 tsconfig.test.json change pulled `tests/mem/` into the strict typecheck which rejected `.ts` extensions. Aligns with the rest of the repo's `.js`-suffix convention under NodeNext.
3. **`route.ts` Buffer → Uint8Array** in the Next.js fixture (`new Response(new Uint8Array(buf), ...)`). Next 15's strict TS reads `BodyInit` and rejects bare Node `Buffer` because of upstream `@types/node` Buffer-as-non-Uint8Array narrowing. The published surface is unchanged; this is consumer-side ergonomics.
4. **`smoke.cjs` / `smoke.mjs` template-literal** auto-fix via biome (`useTemplate`) — cosmetic.

## CI workflows (Pattern S7 compliance)

Every third-party `uses:` in `.github/workflows/install-matrix.yml` and `.github/workflows/mem-stress.yml` is pinned to a 40-char commit SHA:

- `actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683` (v4.2.2) — same as `ci.yml`
- `pnpm/action-setup@fe02b34f77f8bc703788d5817da081398fad5dd2` (v4.0.0) — same as `ci.yml`
- `actions/setup-node@39370e3970a6d050c480ffad4ff0ed4d3fdee5af` (v4.1.0) — same as `ci.yml`
- `actions/upload-artifact@b4b15b8c7c6ac21ea08fcf65892d2ee8f75cf882` (v4.4.3)
- `actions/download-artifact@fa0a91b85d4f404e444e00e005971372dc801d16` (v4.1.8)

## Self-Check

| must_have (truth) | status |
|---|---|
| `src/index.ts` re-exports extract + generate | ✓ |
| `pnpm pack` produces tarball | ✓ `pdf-to-docx-0.0.0.tgz` |
| CJS fixture smoke exits 0 | ✓ bytes=8604 |
| ESM fixture smoke exits 0 | ✓ bytes=8604 |
| ESM `tsc --noEmit` exits 0 | ✓ |
| Next.js `next build` exits 0 | ✓ |
| CI workflow runs all three matrix jobs | ✓ matrix `[cjs, esm, nextjs]` defined |
| publint + attw remain green | ✓ |

## Self-Check: PASSED

## Wave-3 executor note

This plan was started by a parallel `gsd-executor` worktree agent (id `aa2d23ff…`) which executed Task 1 (commit `3da9cd0`) and most of Task 2's fixture authoring before hitting a session usage limit. The orchestrator merged the worktree branch, finished Task 2 (CI workflows + the four deviation fixes above), validated the full install-matrix gauntlet locally, and authored this SUMMARY.
