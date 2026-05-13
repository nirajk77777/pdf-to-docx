---
phase: 02-extract-generate-parallel
plan: 03
type: execute
wave: 3
depends_on:
  - 02-01
  - 02-02
files_modified:
  - src/index.ts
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
  - package.json
  - .gitignore
autonomous: true
requirements:
  - DIST-04
  - API-06
must_haves:
  truths:
    - "src/index.ts re-exports the extract and generate barrels so `import { openPdf, generateDocx } from 'pdf-to-docx'` resolves"
    - "pnpm pack produces a tarball pdf-to-docx-*.tgz"
    - "Installing the tarball into the CJS fixture and running smoke.cjs exits 0 and writes a valid DOCX"
    - "Installing the tarball into the ESM fixture and running smoke.mjs exits 0 and writes a valid DOCX"
    - "Running tsc --noEmit on tests/install-matrix/esm/index.ts against the installed tarball exits 0 (consumer-side .d.ts resolution proof)"
    - "Installing the tarball into the Next.js fixture and running smoke.sh (next build) exits 0"
    - "CI workflow runs all three install-matrix jobs on every PR"
    - "publint and attw remain green after the build"
  artifacts:
    - path: "src/index.ts"
      provides: "Public package barrel — re-exports ast, extract, generate (single-writer per CONTEXT.md wave-sequencing addendum)"
      contains: "extract/index.js"
    - path: "tests/install-matrix/cjs/smoke.cjs"
      provides: "CJS smoke test that requires('pdf-to-docx') and calls generateDocx"
      contains: "require(\"pdf-to-docx\")"
    - path: "tests/install-matrix/esm/smoke.mjs"
      provides: "ESM smoke test that imports generateDocx and openPdf"
      contains: "from \"pdf-to-docx\""
    - path: "tests/install-matrix/esm/index.ts"
      provides: "ESM consumer-side TypeScript file that imports generateDocx and openPdf with types — exercised by tsc --noEmit (WARNING-7 mitigation)"
      contains: "import type"
    - path: "tests/install-matrix/nextjs/next.config.mjs"
      provides: "Next config marking pdfjs-dist and @napi-rs/canvas as server-external"
      contains: "serverExternalPackages"
    - path: "tests/install-matrix/nextjs/app/api/convert/route.ts"
      provides: "Next route handler importing generateDocx (build-time consumer proof)"
    - path: ".github/workflows/install-matrix.yml"
      provides: "CI workflow that packs the tarball and runs all three install-matrix fixtures"
      contains: "pnpm pack"
  key_links:
    - from: "src/index.ts"
      to: "src/extract/index.ts and src/generate/index.ts"
      via: "export * from ./extract/index.js; export * from ./generate/index.js"
      pattern: "export \\* from \"\\./(extract|generate)/index\\.js\""
    - from: ".github/workflows/install-matrix.yml"
      to: "tests/install-matrix/{cjs,esm,nextjs}/"
      via: "matrix strategy fixture: [cjs, esm, nextjs]"
      pattern: "fixture:\\s*\\[cjs, esm, nextjs\\]|matrix.*fixture"
    - from: "tests/install-matrix/cjs/smoke.cjs"
      to: "dist/index.cjs (via tarball)"
      via: "require('pdf-to-docx')"
      pattern: "require\\(\"pdf-to-docx\"\\)"
    - from: "tests/install-matrix/esm/index.ts"
      to: "dist/index.d.ts (via tarball)"
      via: "import { generateDocx, openPdf } from 'pdf-to-docx' (typed)"
      pattern: "from \"pdf-to-docx\""
---

<objective>
Wire the public package surface and prove it works for real consumers. This plan is the Wave-3 convergence point:

1. **Single-writer rewrite of `src/index.ts`** (BLOCKER-2 resolution per CONTEXT.md wave-sequencing addendum) — append `export * from "./extract/index.js"` and `export * from "./generate/index.js"` after the existing AST barrel.
2. **Install-matrix fixtures + local orchestration** — pack the tarball, install into three fixture apps (CJS / ESM / Next.js), assert each smoke exits 0. Adds an ESM consumer-side `tsc --noEmit` check (WARNING-7 mitigation) so `.d.ts` resolution is genuinely exercised.
3. **CI workflow** — wire the same matrix into GitHub Actions on every PR. Adds the local `pnpm test:install-matrix` gate to Task 2's verify (WARNING-8 mitigation).
4. **Memory-stress CI step** — wraps `pnpm test:mem` in `continue-on-error: true` for Phase 2 (per CONTEXT.md). Defined here because this plan owns CI workflow changes for the phase.

Purpose: deliver SC#5 (dual ESM+CJS publish layout works in fresh CJS, ESM, and Next.js consumer projects), DIST-04, and finalize API-06 (the public re-export) from ROADMAP.md Phase 2.

Output:
- `src/index.ts` rewritten in a single commit to expose `openPdf`, `generateDocx`, error classes, and public types.
- `tests/install-matrix/{cjs,esm,nextjs}/` fixture apps with smoke scripts + ESM consumer-side TS file.
- `scripts/install-matrix.sh` local orchestration.
- `.github/workflows/install-matrix.yml` running `pnpm pack` + three matrix jobs.
- `.github/workflows/mem-stress.yml` running `pnpm test:mem` (continue-on-error: true in Phase 2).
- `package.json` adds a `test:install-matrix` script.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@CLAUDE.md
@.planning/ROADMAP.md
@.planning/REQUIREMENTS.md
@.planning/phases/02-extract-generate-parallel/02-CONTEXT.md
@.planning/phases/02-extract-generate-parallel/02-RESEARCH.md
@.planning/phases/02-extract-generate-parallel/02-PATTERNS.md
@.planning/phases/02-extract-generate-parallel/02-VALIDATION.md
@.planning/phases/02-extract-generate-parallel/02-01-extract-PLAN.md
@.planning/phases/02-extract-generate-parallel/02-02-generate-PLAN.md
@.planning/phases/02-extract-generate-parallel/02-01-SUMMARY.md
@.planning/phases/02-extract-generate-parallel/02-02-SUMMARY.md
@src/index.ts
@package.json
@.github/workflows/ci.yml
@.github/workflows/engine-floor.yml
@tsdown.config.ts

<interfaces>
Public surface this plan EXPOSES (built by plans 02-01 and 02-02; barrelled here):

```
// ESM
import { generateDocx, openPdf, PdfEncryptedError, PdfOpenError } from "pdf-to-docx";
import type { DocumentAST, Block, TextRun, PageContent } from "pdf-to-docx";

// CJS
const { generateDocx, openPdf } = require("pdf-to-docx");

// Both
generateDocx(ast): Promise<Buffer>
openPdf(input: string | Buffer | Uint8Array): Promise<PdfHandle>
```

Package layout (already wired by Phase 1, unchanged):

```
"exports": {
  ".": {
    "import": { "types": "./dist/index.d.ts",  "default": "./dist/index.js"  },
    "require": { "types": "./dist/index.d.cts", "default": "./dist/index.cjs" }
  }
}
```

Current state of `src/index.ts` at plan start (verify):
```typescript
export * from "./ast/index.js";
```
After this plan, in order:
```typescript
export * from "./ast/index.js";
export * from "./extract/index.js";
export * from "./generate/index.js";
```
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Public barrel rewrite + install-matrix fixtures (CJS, ESM, Next.js) + local orchestration</name>
  <files>src/index.ts, tests/install-matrix/README.md, tests/install-matrix/cjs/package.json, tests/install-matrix/cjs/smoke.cjs, tests/install-matrix/cjs/tiny-ast.cjs, tests/install-matrix/esm/package.json, tests/install-matrix/esm/smoke.mjs, tests/install-matrix/esm/tiny-ast.mjs, tests/install-matrix/esm/index.ts, tests/install-matrix/esm/tsconfig.json, tests/install-matrix/nextjs/package.json, tests/install-matrix/nextjs/next.config.mjs, tests/install-matrix/nextjs/tsconfig.json, tests/install-matrix/nextjs/app/api/convert/route.ts, tests/install-matrix/nextjs/smoke.sh, scripts/install-matrix.sh, package.json, .gitignore</files>
  <read_first>
    - .planning/phases/02-extract-generate-parallel/02-CONTEXT.md §"Plan decomposition" wave-sequencing addendum (the single-writer rationale)
    - .planning/phases/02-extract-generate-parallel/02-RESEARCH.md section Install-Matrix Fixture Design
    - .planning/phases/02-extract-generate-parallel/02-CONTEXT.md section Install matrix (DIST-04) — includes ESM consumer-side tsc --noEmit requirement
    - .planning/phases/02-extract-generate-parallel/02-PATTERNS.md per-file entries for tests/install-matrix/**
    - .planning/phases/02-extract-generate-parallel/02-01-extract-PLAN.md (the openPdf surface this fixture imports)
    - .planning/phases/02-extract-generate-parallel/02-02-generate-PLAN.md (the generateDocx surface this fixture imports)
    - src/index.ts (verify current state is just `export * from "./ast/index.js";` before rewrite)
    - src/extract/index.ts (verify exists from 02-01)
    - src/generate/index.ts (verify exists from 02-02)
    - package.json (exports map — do NOT modify it; verify import/require both resolve)
    - .gitignore (preserve existing rules)
  </read_first>
  <action>
    1. **BLOCKER-2 fix — rewrite `src/index.ts` (single writer).** Append two lines after the existing AST barrel. Final content of `src/index.ts`:
       ```typescript
       export * from "./ast/index.js";
       export * from "./extract/index.js";
       export * from "./generate/index.js";
       ```
       Order matters for documentation (ast → extract → generate) but does not affect resolution. Commit this as a discrete step so the diff is small and reviewable. Then run `pnpm typecheck && pnpm build && pnpm lint` and confirm `dist/index.{js,cjs,d.ts,d.cts}` now expose `openPdf`, `generateDocx`, `PdfEncryptedError`, `PdfOpenError`, and the public types (`DocumentAST`, `Block`, `TextRun`, `PageContent`, `RawPage`, etc.).

    2. Create `tests/install-matrix/README.md` explaining: what each fixture proves, how to run locally (`pnpm test:install-matrix`), and that CI is the canonical runner. Two-paragraph maximum.

    3. **CJS fixture** at `tests/install-matrix/cjs/`:

       `package.json`:
       ```
       {
         "name": "pdf-to-docx-cjs-smoke",
         "private": true,
         "version": "0.0.0",
         "type": "commonjs",
         "dependencies": {}
       }
       ```
       (`pdf-to-docx` installed via tarball at runtime — `npm install ../../../pdf-to-docx-*.tgz`.)

       `tiny-ast.cjs`:
       ```
       module.exports = {
         pages: [
           {
             pageNumber: 1,
             blocks: [{ type: "paragraph", runs: [{ text: "Hello from CJS install-matrix" }] }],
             source: "deterministic",
             confidence: 1.0,
           },
         ],
         metadata: { title: "CJS smoke", creator: "pdf-to-docx-install-matrix" },
       };
       ```

       `smoke.cjs`:
       ```
       const { generateDocx } = require("pdf-to-docx");
       const fs = require("node:fs");
       const ast = require("./tiny-ast.cjs");
       (async () => {
         const buf = await generateDocx(ast);
         if (!Buffer.isBuffer(buf)) { console.error("smoke fail: generateDocx did not return a Buffer"); process.exit(1); }
         if (buf.subarray(0, 4).toString("hex") !== "504b0304") { console.error("smoke fail: output is not a ZIP"); process.exit(1); }
         fs.writeFileSync("out.docx", buf);
         console.log("CJS smoke ok: bytes=" + buf.length);
       })().catch((e) => { console.error(e); process.exit(1); });
       ```

    4. **ESM fixture** at `tests/install-matrix/esm/`:

       `package.json`:
       ```
       {
         "name": "pdf-to-docx-esm-smoke",
         "private": true,
         "version": "0.0.0",
         "type": "module",
         "dependencies": {},
         "devDependencies": { "typescript": "^5.7.0", "@types/node": "^22.10.0" }
       }
       ```

       `tiny-ast.mjs` — same shape as CJS (Hello from ESM install-matrix).

       `smoke.mjs`:
       ```
       import { generateDocx, openPdf, PdfEncryptedError, PdfOpenError } from "pdf-to-docx";
       import fs from "node:fs";
       import ast from "./tiny-ast.mjs";

       for (const [name, val] of Object.entries({ generateDocx, openPdf, PdfEncryptedError, PdfOpenError })) {
         if (val === undefined) { console.error(`smoke fail: missing export ${name}`); process.exit(1); }
       }
       const buf = await generateDocx(ast);
       if (!(buf instanceof Uint8Array)) { console.error("smoke fail: not a Buffer/Uint8Array"); process.exit(1); }
       if (Buffer.from(buf.subarray(0, 4)).toString("hex") !== "504b0304") { console.error("smoke fail: not a ZIP"); process.exit(1); }
       fs.writeFileSync("out.docx", buf);
       console.log("ESM smoke ok: bytes=" + buf.length);
       ```

       **WARNING-7 mitigation — `tests/install-matrix/esm/index.ts`** (consumer-side TypeScript file that exercises published `.d.ts` against a bundler/NodeNext resolution):
       ```typescript
       // This file is type-checked via `tsc --noEmit` against the installed tarball.
       // Its job is to prove that consumer-side .d.ts resolution works for both
       // value and type-only imports under "moduleResolution": "bundler" and that
       // the public types are reachable from the package surface.
       import { generateDocx, openPdf, PdfEncryptedError, PdfOpenError } from "pdf-to-docx";
       import type { DocumentAST, Block, TextRun, PageContent } from "pdf-to-docx";

       export async function consumerEntry(astArg: DocumentAST, pdfPath: string): Promise<Buffer> {
         // Use openPdf for type-resolution proof (do not actually call at type-check time).
         const _open: typeof openPdf = openPdf;
         void _open; void PdfEncryptedError; void PdfOpenError;

         const blocks: Block[] = astArg.pages.flatMap((p: PageContent) => p.blocks);
         void blocks;
         const _run: TextRun = { text: "typed" };
         void _run; void pdfPath;
         return generateDocx(astArg);
       }
       ```

       `tsconfig.json` (consumer-side; bundler resolution is the strictest common case):
       ```json
       {
         "compilerOptions": {
           "target": "ES2022",
           "module": "ESNext",
           "moduleResolution": "bundler",
           "strict": true,
           "esModuleInterop": true,
           "skipLibCheck": true,
           "noEmit": true,
           "types": ["node"]
         },
         "include": ["index.ts"]
       }
       ```

    5. **Next.js fixture** at `tests/install-matrix/nextjs/`:

       `package.json`:
       ```
       {
         "name": "pdf-to-docx-nextjs-smoke",
         "private": true,
         "version": "0.0.0",
         "dependencies": {
           "next": "^15.0.0",
           "react": "^19.0.0",
           "react-dom": "^19.0.0"
         },
         "devDependencies": {
           "typescript": "^5.7.0",
           "@types/node": "^22.10.0",
           "@types/react": "^19.0.0"
         }
       }
       ```

       `next.config.mjs`:
       ```
       /** @type {import('next').NextConfig} */
       export default {
         serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
       };
       ```

       `tsconfig.json` — standard Next 15 minimal TS config (target ES2022, jsx preserve, moduleResolution bundler, strict, noEmit).

       `app/api/convert/route.ts`:
       ```
       import { generateDocx } from "pdf-to-docx";
       import type { DocumentAST } from "pdf-to-docx";

       export const runtime = "nodejs";

       export async function POST(): Promise<Response> {
         const ast: DocumentAST = {
           pages: [{
             pageNumber: 1,
             blocks: [{ type: "paragraph", runs: [{ text: "Hello from Next.js install-matrix" }] }],
             source: "deterministic",
             confidence: 1.0,
           }],
           metadata: { title: "Next smoke" },
         };
         const buf = await generateDocx(ast);
         return new Response(buf, {
           headers: {
             "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
             "Content-Disposition": "attachment; filename=out.docx",
           },
         });
       }
       ```

       `smoke.sh`:
       ```
       #!/usr/bin/env bash
       set -euo pipefail
       cd "$(dirname "$0")"
       echo "[next-smoke] Running next build"
       npx next build
       echo "[next-smoke] OK"
       ```
       Make it executable: `chmod +x tests/install-matrix/nextjs/smoke.sh`.

    6. Add to `.gitignore` (append; preserve existing entries; do not duplicate `*.tgz` if 02-01 already added it):
       ```
       tests/install-matrix/*/node_modules/
       tests/install-matrix/*/out.docx
       tests/install-matrix/nextjs/.next/
       tests/install-matrix/nextjs/next-env.d.ts
       ```

    7. Create `scripts/install-matrix.sh` (`mkdir -p scripts`). This is the WARNING-7 + WARNING-8 enforcement point — it runs the per-fixture smoke AND the ESM consumer-side `tsc --noEmit`:
       ```bash
       #!/usr/bin/env bash
       set -euo pipefail
       pnpm build
       rm -f pdf-to-docx-*.tgz
       pnpm pack
       TARBALL=$(ls pdf-to-docx-*.tgz | head -n1)
       TARBALL_ABS="$(pwd)/$TARBALL"
       for fixture in cjs esm nextjs; do
         echo "[install-matrix] $fixture"
         pushd "tests/install-matrix/$fixture" >/dev/null
         rm -rf node_modules
         npm install --no-audit --no-fund "$TARBALL_ABS"
         case "$fixture" in
           cjs)    node smoke.cjs ;;
           esm)
             # WARNING-7 mitigation: consumer-side .d.ts resolution proof under bundler moduleResolution.
             # The installed tarball's dist/index.d.ts is the resolution target.
             npx --yes tsc --noEmit -p tsconfig.json
             node smoke.mjs
             ;;
           nextjs) bash smoke.sh ;;
         esac
         popd >/dev/null
       done
       echo "[install-matrix] all green"
       ```
       Make it executable: `chmod +x scripts/install-matrix.sh`.

       Add `package.json` script (alongside existing scripts):
       ```
       "test:install-matrix": "bash scripts/install-matrix.sh"
       ```
  </action>
  <verify>
    <automated>grep -q 'export \* from "\./extract/index\.js"' src/index.ts &amp;&amp; grep -q 'export \* from "\./generate/index\.js"' src/index.ts &amp;&amp; pnpm typecheck &amp;&amp; pnpm build &amp;&amp; pnpm test:install-matrix</automated>
  </verify>
  <acceptance_criteria>
    - **BLOCKER-2 proof**: `src/index.ts` contains three lines in order: `./ast/index.js`, `./extract/index.js`, `./generate/index.js`. `grep -c "export \\* from \"./" src/index.ts` >= 3.
    - `pnpm typecheck` and `pnpm build` exit 0 after the rewrite; `dist/index.d.ts` exposes `generateDocx`, `openPdf`, `PdfEncryptedError`, `PdfOpenError`, `DocumentAST` (verify via `grep -E "(generateDocx|openPdf|PdfEncryptedError|PdfOpenError|DocumentAST)" dist/index.d.ts | wc -l` >= 5).
    - `pnpm pack` (invoked by the script) produces `pdf-to-docx-*.tgz` at repo root.
    - `tests/install-matrix/cjs/smoke.cjs` exits 0 and writes a non-empty `out.docx` whose first 4 bytes are `50 4B 03 04` (asserted inline in the script).
    - `tests/install-matrix/esm/smoke.mjs` exits 0 and asserts all four named exports.
    - **WARNING-7 proof**: `tests/install-matrix/esm/index.ts` exists with typed `import { generateDocx, openPdf, ... }` AND `import type { DocumentAST, ... }`, and `npx tsc --noEmit -p tests/install-matrix/esm/tsconfig.json` (executed by the script after install) exits 0. The orchestration script's `case esm)` block contains the literal `tsc --noEmit` (`grep -q 'tsc --noEmit' scripts/install-matrix.sh`).
    - `tests/install-matrix/nextjs/smoke.sh` exits 0 (i.e., `npx next build` completes without errors).
    - All three smoke scripts and the orchestration script are executable (`test -x tests/install-matrix/nextjs/smoke.sh && test -x scripts/install-matrix.sh`).
    - `next.config.mjs` includes the literal string `serverExternalPackages`.
    - `.gitignore` excludes `tests/install-matrix/*/node_modules/` and `.next/`.
    - `package.json.scripts['test:install-matrix']` is set.
  </acceptance_criteria>
  <done>Public barrel exposes openPdf + generateDocx; all three fixtures install the tarball and pass their smoke scripts locally; ESM consumer-side `tsc --noEmit` proves .d.ts resolution; orchestration runs via `pnpm test:install-matrix`.</done>
</task>

<task type="auto">
  <name>Task 2: CI workflows for install-matrix and memory stress (every PR)</name>
  <files>.github/workflows/install-matrix.yml, .github/workflows/mem-stress.yml</files>
  <read_first>
    - .github/workflows/ci.yml (pin-by-SHA action style; concurrency; permissions; pnpm 9.15.0 setup)
    - .github/workflows/engine-floor.yml (separate-workflow precedent — Pattern S7)
    - .planning/phases/02-extract-generate-parallel/02-PATTERNS.md Pattern S7 (CI matrix style)
    - .planning/phases/02-extract-generate-parallel/02-RESEARCH.md CI orchestration sketch
    - .planning/phases/02-extract-generate-parallel/02-CONTEXT.md install-matrix CI section + memory stress section (CI wraps `pnpm test:mem` in continue-on-error: true for Phase 2)
    - scripts/install-matrix.sh (the local orchestration this CI workflow mirrors — WARNING-8 gates on this)
  </read_first>
  <action>
    **A. `.github/workflows/install-matrix.yml`** — SEPARATE workflow (matching `engine-floor.yml` precedent). Triggers: `push` to `main` and `pull_request` to `main`. `permissions: contents: read`. Concurrency: `${{ github.workflow }}-${{ github.ref }}` with `cancel-in-progress: true`.

    Jobs:

    - `build-tarball` (ubuntu-latest):
      - Checkout (pin by SHA — use the same SHAs already pinned in `ci.yml` for `actions/checkout`, `pnpm/action-setup`, `actions/setup-node`).
      - Setup pnpm 9.15.0; Setup Node 22; cache: pnpm.
      - `pnpm install --frozen-lockfile`.
      - `pnpm build`.
      - `pnpm pack`.
      - Upload artifact `pdf-to-docx-tarball` containing `pdf-to-docx-*.tgz` via `actions/upload-artifact@<sha-pinned>` (reuse SHA from another workflow or pin the current v4 release SHA).

    - `install-matrix` (ubuntu-latest; needs: build-tarball; fail-fast: false; matrix.fixture: [cjs, esm, nextjs]):
      - Checkout (SHA-pinned).
      - Setup Node 22.
      - Download artifact `pdf-to-docx-tarball` into the working tree.
      - Resolve tarball path: `TARBALL=$(ls pdf-to-docx-*.tgz | head -n1)`.
      - `cd tests/install-matrix/${{ matrix.fixture }} && npm install --no-audit --no-fund "$GITHUB_WORKSPACE/$TARBALL"`.
      - Per-fixture step via `case "${{ matrix.fixture }}"`:
        - `cjs` -> `node smoke.cjs`
        - `esm` -> `npx tsc --noEmit -p tsconfig.json && node smoke.mjs` (WARNING-7 mitigation also runs in CI)
        - `nextjs` -> `bash smoke.sh`

    Top-of-file comment documents that install-matrix is BLOCKING on PR (unlike mem-stress).

    Do NOT add the install-matrix job to the existing `.github/workflows/ci.yml`.

    **B. `.github/workflows/mem-stress.yml`** — SEPARATE workflow. Triggers: `push` to `main` and `pull_request` to `main`. `permissions: contents: read`. Concurrency: same pattern as install-matrix. Single job `mem-stress` (ubuntu-latest):
      - Checkout (SHA-pinned).
      - Setup pnpm 9.15.0; Setup Node 22.
      - `pnpm install --frozen-lockfile`.
      - Generate fixture: `pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts`.
      - **Run stress with `continue-on-error: true` for Phase 2** (per CONTEXT.md): the step uses `continue-on-error: true` at the step level so a failed assertion in `stress.test.ts` does NOT fail the workflow. The HARNESS itself is binding (asserts spreadPct ≤ 20); the CI WRAPPER is the part that's lenient.
        ```yaml
        - name: Run memory stress harness (continue-on-error in Phase 2 — see CONTEXT.md)
          continue-on-error: true
          run: pnpm test:mem 2>&1 | tee mem-stress.log
        ```
      - Upload `mem-stress.log` as an artifact regardless of outcome.

    Top-of-file comment for `mem-stress.yml`: "Phase 2 only: `continue-on-error: true` keeps PRs unblocked while the discipline beds in. Phase 7 removes the wrapper and promotes this to a release-blocker."
  </action>
  <verify>
    <automated>test -f .github/workflows/install-matrix.yml &amp;&amp; test -f .github/workflows/mem-stress.yml &amp;&amp; grep -q "fixture: \[cjs, esm, nextjs\]" .github/workflows/install-matrix.yml &amp;&amp; grep -q "pnpm pack" .github/workflows/install-matrix.yml &amp;&amp; grep -q "needs: build-tarball" .github/workflows/install-matrix.yml &amp;&amp; grep -qE "uses: actions/checkout@[a-f0-9]{40}" .github/workflows/install-matrix.yml &amp;&amp; grep -qE "uses: pnpm/action-setup@[a-f0-9]{40}" .github/workflows/install-matrix.yml &amp;&amp; grep -qE "uses: actions/setup-node@[a-f0-9]{40}" .github/workflows/install-matrix.yml &amp;&amp; grep -q "permissions:" .github/workflows/install-matrix.yml &amp;&amp; grep -q "contents: read" .github/workflows/install-matrix.yml &amp;&amp; grep -q "concurrency:" .github/workflows/install-matrix.yml &amp;&amp; grep -q "tsc --noEmit" .github/workflows/install-matrix.yml &amp;&amp; grep -q "continue-on-error: true" .github/workflows/mem-stress.yml &amp;&amp; grep -q "pnpm test:mem" .github/workflows/mem-stress.yml &amp;&amp; pnpm test:install-matrix</automated>
  </verify>
  <acceptance_criteria>
    - `.github/workflows/install-matrix.yml` exists.
    - `.github/workflows/mem-stress.yml` exists.
    - Install-matrix workflow defines exactly two jobs: `build-tarball` and `install-matrix`; the second has `needs: build-tarball`.
    - Matrix strategy iterates `fixture: [cjs, esm, nextjs]`.
    - Every third-party action is pinned by 40-char commit SHA in both workflow files — `grep -nE "uses: [^@]+@(v[0-9]+|main|master|latest|HEAD)$" .github/workflows/install-matrix.yml .github/workflows/mem-stress.yml` returns no matches.
    - Install-matrix workflow contains the literal `permissions:` + `contents: read` + `concurrency:` block + `cancel-in-progress: true`.
    - **WARNING-7 (CI side)**: install-matrix workflow includes `tsc --noEmit` in the `esm` case (`grep -q "tsc --noEmit" .github/workflows/install-matrix.yml`).
    - **WARNING-8 (local gate)**: the task verify command includes `pnpm test:install-matrix` as the final step — running the local orchestration before the task is marked done (`grep -q 'pnpm test:install-matrix' .planning/phases/02-extract-generate-parallel/02-03-publish-scaffold-PLAN.md`). The CI workflow run remains the gold standard but is no longer the only verification.
    - mem-stress workflow contains `continue-on-error: true` and `pnpm test:mem`.
    - `actionlint .github/workflows/*.yml` exits 0 if `actionlint` is available locally (skip gracefully if not).
  </acceptance_criteria>
  <done>Install-matrix and mem-stress workflows exist, follow Pattern S7 (pin-by-SHA, permissions, concurrency), and the local `pnpm test:install-matrix` gate runs as part of this task's verify.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| pnpm pack tarball -> install-matrix fixture node_modules | The tarball content includes everything in `files: ["dist","LICENSE","README.md"]` — pollution risk if extra files are accidentally included |
| Consumer install (Next.js bundling) -> serverless runtime | Bundler may try to pull native bindings into the build; `serverExternalPackages` is the explicit allowlist |
| GitHub Actions third-party action invocation | Unpinned actions can be hijacked via tag-move attacks |
| Public `src/index.ts` surface -> consumer | Newly exposed `openPdf`/`generateDocx` form the API contract; backward-compat starts now |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-13 | T (Tampering — tarball pollution) | pnpm pack output | mitigate | `package.json.files = ["dist","LICENSE","README.md"]` is already locked. `pnpm publint` continues to pass — publint flags unexpected tarball contents. |
| T-02-14 | S (Spoofing — third-party action hijack) | install-matrix.yml + mem-stress.yml | mitigate | Every third-party `uses:` is pinned by 40-char commit SHA, matching Pattern S7. Acceptance criterion enforces this via grep across both workflow files. |
| T-02-15 | E (Elevation — Next.js bundling native binaries) | nextjs fixture build | mitigate | `serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"]` keeps native code out of the serverless bundle. |
| T-02-16 | I (Info disclosure — leaking dev secrets) | install-matrix + mem-stress scripts | accept | Smoke scripts and stress harness contain no secrets; tarball install uses public package surface only. |
| T-02-17 | D (DoS — runaway next build) | nextjs smoke.sh | accept | `next build` is bounded by the fixture's tiny app surface. GitHub Actions default job timeout (6 hours) is the backstop. |
| T-02-18 | T (Tampering — public surface drift) | src/index.ts barrel | mitigate | ESM consumer-side `tsc --noEmit` against `tests/install-matrix/esm/index.ts` (WARNING-7) ensures the typed surface is actually reachable from outside. Adding a non-exported value or removing an exported type breaks this check. |
</threat_model>

<verification>
- Local: `pnpm build && pnpm test:install-matrix` exits 0; all three fixtures green; ESM `tsc --noEmit` green.
- CI: `install-matrix.yml` workflow green on three matrix jobs.
- CI: `mem-stress.yml` runs (may pass or fail; `continue-on-error: true` keeps PR unblocked in Phase 2).
- `pnpm publint` and `pnpm attw --pack` remain green.
- `package.json.files` unchanged from Phase 1.
- All third-party `uses:` in workflow files pinned by SHA.
- `src/index.ts` is the only commit-time edit to that file across the entire phase (single-writer per CONTEXT.md addendum).
</verification>

<success_criteria>
1. `src/index.ts` exposes `openPdf`, `generateDocx`, error classes, and public types; the dual ESM+CJS publish works end-to-end through `dist/index.{js,cjs,d.ts,d.cts}`.
2. CJS fixture: `require("pdf-to-docx")` resolves and `generateDocx` produces a valid DOCX Buffer.
3. ESM fixture: `import { generateDocx, openPdf, PdfEncryptedError, PdfOpenError } from "pdf-to-docx"` resolves all four named exports AND `tsc --noEmit` on `index.ts` (real typed consumer file) exits 0.
4. Next.js fixture: `next build` succeeds with `pdfjs-dist` and `@napi-rs/canvas` marked as server-external.
5. CI runs all three fixture smokes on every PR via `.github/workflows/install-matrix.yml`; memory stress runs via `.github/workflows/mem-stress.yml` (continue-on-error: true in Phase 2).
</success_criteria>

<output>
After completion, create `.planning/phases/02-extract-generate-parallel/02-03-SUMMARY.md` covering: src/index.ts rewrite diff, fixture inventory, tarball size, smoke script wall-clock, ESM tsc --noEmit outcome, Next.js build output size, mem-stress numbers from the CI artifact (or local run), and any consumer-side gotchas discovered.
</output>
