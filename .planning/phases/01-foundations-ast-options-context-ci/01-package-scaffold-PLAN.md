---
phase: 01-foundations-ast-options-context-ci
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - package.json
  - tsconfig.json
  - biome.json
  - .npmrc
  - .gitignore
  - vitest.config.ts
  - tsdown.config.ts
  - LICENSE
  - src/index.ts
  - .changeset/config.json
autonomous: true
requirements:
  - API-07
  - DIST-03
must_haves:
  truths:
    - "package.json has engines.node >=22.12; pnpm install on Node 20 fails"
    - "TypeScript strict-mode compiles src/index.ts with NodeNext module resolution"
    - "Biome lint + format runs clean on a minimal hello-world src/index.ts"
    - "vitest passes a smoke test that imports from src/index.ts"
    - "tsdown produces dual ESM (.js) + CJS (.cjs) output with .d.ts and .d.cts"
    - "publint and @arethetypeswrong/cli pass on the built dist/ artifacts"
    - "MIT LICENSE file exists with year 2026 and the project owner name"
  artifacts:
    - path: "package.json"
      provides: "Workspace manifest with locked versions, engines, exports map, scripts"
      contains: '"engines"'
    - path: "tsconfig.json"
      provides: "TypeScript strict mode + NodeNext module + Node 22 lib"
      contains: '"module": "NodeNext"'
    - path: "biome.json"
      provides: "Lint + format config (Biome 2.4)"
      contains: '"$schema"'
    - path: "vitest.config.ts"
      provides: "Vitest 4 config, native TS/ESM"
      min_lines: 3
    - path: "tsdown.config.ts"
      provides: "Dual ESM + CJS build with .d.ts and .d.cts"
      contains: "format"
    - path: "src/index.ts"
      provides: "Library entrypoint (currently empty placeholder for re-exports)"
      min_lines: 1
    - path: "LICENSE"
      provides: "MIT license"
      contains: "MIT"
    - path: ".gitignore"
      provides: "Ignore node_modules, dist, .env"
      contains: "node_modules"
  key_links:
    - from: "package.json#engines.node"
      to: "pnpm install behavior"
      via: "pnpm engine-strict=true (via .npmrc)"
      pattern: "engine-strict"
    - from: "package.json#exports"
      to: "src/index.ts via tsdown build"
      via: "dual ESM/CJS exports map"
      pattern: '"types"'
    - from: "package.json#scripts.prepublishOnly"
      to: "publint + @arethetypeswrong/cli"
      via: "prepublish validation"
      pattern: "publint"
---

<objective>
Stand up the package skeleton that downstream plans (AST schema, CI, and all future phases) depend on. This is pure scaffolding: package.json with locked dependency ranges and engines floor, TypeScript NodeNext config, Biome 2 lint/format, vitest 4, tsdown 0.22 dual-publish build, MIT LICENSE, and an empty src/index.ts so type imports compile.

Purpose: Establish the single project root that satisfies API-07 (engines.node >=22.12 enforced) and unblocks Plan 02 (AST schema needs tsconfig) and Plan 03 (CI matrix runs the scripts defined here).

Output: A pnpm-installable package skeleton that builds, lints, and tests on a minimal hello-world.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/ROADMAP.md
@.planning/REQUIREMENTS.md
@.planning/STATE.md
@./CLAUDE.md
@plan.md
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create package.json with locked stack versions and engines floor</name>
  <files>package.json, .npmrc, .gitignore, LICENSE</files>
  <read_first>
    - ./CLAUDE.md (sections "Recommended Stack" and "Installation" for the locked versions)
    - plan.md (Dependencies section, lines 178-185)
    - .planning/REQUIREMENTS.md (API-07, DIST-03 lines 103-104, 120)
  </read_first>
  <action>
Create the package.json verbatim with the locked versions from CLAUDE.md. This file is FROZEN by this task — Task 3 will NOT mutate package.json; it only adds `.changeset/config.json` and the smoke test. Therefore `@changesets/cli` and its scripts are included here.

Use this exact content:

```json
{
  "name": "pdf-to-docx",
  "version": "0.0.0",
  "description": "Hybrid (deterministic + vision-LLM) PDF to DOCX converter for Node.js.",
  "type": "module",
  "license": "MIT",
  "engines": {
    "node": ">=22.12"
  },
  "packageManager": "pnpm@9.15.0",
  "main": "./dist/index.cjs",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "require": "./dist/index.cjs"
    }
  },
  "files": [
    "dist",
    "LICENSE",
    "README.md"
  ],
  "scripts": {
    "build": "tsdown",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "biome check .",
    "lint:fix": "biome check --write .",
    "format": "biome format --write .",
    "publint": "publint",
    "attw": "attw --pack",
    "changeset": "changeset",
    "version-packages": "changeset version",
    "prepublishOnly": "pnpm build && pnpm publint && pnpm attw"
  },
  "dependencies": {
    "zod": "^4.4.0"
  },
  "devDependencies": {
    "@arethetypeswrong/cli": "^0.18.0",
    "@biomejs/biome": "^2.4.0",
    "@changesets/cli": "^2.27.0",
    "@types/node": "^22.10.0",
    "publint": "^0.3.0",
    "tsdown": "^0.22.0",
    "tsx": "^4.21.0",
    "typescript": "^5.7.0",
    "vitest": "^4.1.0"
  }
}
```

Notes on the choices (do not modify without grounds):
- `engines.node`: `>=22.12` matches API-07 and CLAUDE.md "Node version".
- `packageManager`: pnpm pin (CLAUDE.md "Development Tools").
- `type: module`: ESM-first project; tsdown emits both flavors.
- `exports` order: `types` first, then `import`, then `require` — this is the order publint expects.
- `zod` is the ONLY runtime dep added in Phase 1 (needed for the AST schema in Plan 02). Other runtime deps (`pdfjs-dist`, `@napi-rs/canvas`, `docx`, provider SDKs, `p-limit`, `commander`, `pino`) are added in later phases when first consumed.
- `@changesets/cli` is in devDeps here (not added in Task 3) so package.json is frozen by the end of this task. Task 3 only creates `.changeset/config.json` and runs the toolchain.

Also create `.npmrc` with exactly:
```
engine-strict=true
```
(`engine-strict=true` is what makes pnpm refuse to install on Node 20.)

Create `.gitignore` with exactly:
```
node_modules
dist
.env
.DS_Store
coverage
```

Create `LICENSE` (MIT). Use this exact template, substituting the year `2026` and the copyright holder `Niraj K`:
```
MIT License

Copyright (c) 2026 Niraj K

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
  </action>
  <verify>
    <automated>node -e "const p=require('./package.json'); if(p.engines.node!=='>=22.12') process.exit(1); if(p.type!=='module') process.exit(2); if(!p.dependencies.zod) process.exit(3); if(!p.scripts.build || !p.scripts.test || !p.scripts.lint) process.exit(4); if(!p.devDependencies['@changesets/cli']) process.exit(5); if(!p.scripts.changeset) process.exit(6); console.log('ok');"</automated>
  </verify>
  <acceptance_criteria>
    - `grep -q '"node": ">=22.12"' package.json` exits 0
    - `grep -q '"type": "module"' package.json` exits 0
    - `grep -q '"zod"' package.json` exits 0 (under `dependencies`)
    - `grep -q '"tsdown"' package.json` exits 0
    - `grep -q '"vitest"' package.json` exits 0
    - `grep -q '"@biomejs/biome"' package.json` exits 0
    - `grep -q '"@changesets/cli"' package.json` exits 0
    - `grep -q '"changeset": "changeset"' package.json` exits 0
    - `grep -q 'engine-strict=true' .npmrc` exits 0
    - `grep -q 'node_modules' .gitignore` exits 0
    - `grep -q 'MIT License' LICENSE` exits 0
    - `grep -q 'Copyright (c) 2026' LICENSE` exits 0
  </acceptance_criteria>
  <done>package.json declares the locked stack from CLAUDE.md (including @changesets/cli + changeset scripts), engines.node enforces >=22.12, .npmrc engine-strict=true is set, MIT LICENSE present, .gitignore excludes build artifacts. package.json is FROZEN — Task 3 will not modify it.</done>
</task>

<task type="auto">
  <name>Task 2: Create TypeScript, Biome, vitest, and tsdown configuration files</name>
  <files>tsconfig.json, biome.json, vitest.config.ts, tsdown.config.ts, src/index.ts</files>
  <read_first>
    - ./CLAUDE.md (TypeScript and "Version Compatibility" sections)
    - package.json (just created in Task 1 — types/import/require exports map)
  </read_first>
  <action>
Create `tsconfig.json` with exactly:
```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2023"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "./dist",
    "rootDir": "./src",
    "types": ["node"]
  },
  "include": ["src/**/*"],
  "exclude": ["dist", "node_modules", "**/*.test.ts"]
}
```

`strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes` are non-negotiable — they are what makes the AST exhaustiveness check (Success Criteria #1) fire on a missing variant. `verbatimModuleSyntax` keeps ESM/CJS dual-publish honest. `module: NodeNext` is required by CLAUDE.md.

Create `biome.json` with exactly:
```json
{
  "$schema": "https://biomejs.dev/schemas/2.4.0/schema.json",
  "vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true },
  "files": { "ignoreUnknown": true, "ignore": ["dist", "node_modules", "coverage"] },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "javascript": {
    "formatter": { "quoteStyle": "double", "semicolons": "always", "trailingCommas": "all" }
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "style": { "noNonNullAssertion": "warn" },
      "suspicious": { "noExplicitAny": "error" }
    }
  }
}
```

Create `vitest.config.ts` with exactly:
```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    coverage: { provider: "v8", reporter: ["text", "html"] },
  },
});
```

Create `tsdown.config.ts` with exactly:
```ts
import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  sourcemap: true,
  target: "node22",
  outDir: "dist",
});
```

Create the entrypoint `src/index.ts` with exactly:
```ts
// Public library entrypoint for pdf-to-docx.
// Re-exports land here as downstream phases ship.
export {};
```

`export {}` makes it a module under `isolatedModules` even though it has no exports yet.
  </action>
  <verify>
    <automated>npx --yes -p typescript@5.7 tsc --noEmit -p tsconfig.json && node -e "const fs=require('fs'); for(const f of ['tsconfig.json','biome.json','vitest.config.ts','tsdown.config.ts','src/index.ts']){ if(!fs.existsSync(f)){ console.error('missing',f); process.exit(1);} } console.log('ok');"</automated>
  </verify>
  <acceptance_criteria>
    - `grep -q '"module": "NodeNext"' tsconfig.json` exits 0
    - `grep -q '"strict": true' tsconfig.json` exits 0
    - `grep -q '"noUncheckedIndexedAccess": true' tsconfig.json` exits 0
    - `grep -q '"exactOptionalPropertyTypes": true' tsconfig.json` exits 0
    - `grep -q '"outDir": "./dist"' tsconfig.json` exits 0
    - `grep -q '"\$schema": "https://biomejs.dev/schemas/2.4.0/schema.json"' biome.json` exits 0
    - `grep -q 'defineConfig' vitest.config.ts` exits 0
    - `grep -q 'format: \["esm", "cjs"\]' tsdown.config.ts` exits 0
    - `grep -q 'dts: true' tsdown.config.ts` exits 0
    - `grep -q 'target: "node22"' tsdown.config.ts` exits 0
    - `src/index.ts` exists and contains `export {};`
    - `npx tsc --noEmit -p tsconfig.json` exits 0 (no type errors on the empty entrypoint)
  </acceptance_criteria>
  <done>Strict TypeScript config with NodeNext + exhaustiveness flags, Biome 2.4 config, vitest 4 config, tsdown 0.22 dual-publish config, and src/index.ts placeholder all compile cleanly.</done>
</task>

<task type="auto">
  <name>Task 3: Install dependencies and smoke-test build + lint + test toolchain</name>
  <files>pnpm-lock.yaml, .changeset/config.json, src/smoke.test.ts</files>
  <read_first>
    - package.json (Task 1 — frozen; do NOT modify it in this task)
    - vitest.config.ts (Task 2) — for test include glob
  </read_first>
  <action>
Run `pnpm install` to generate `pnpm-lock.yaml`. If pnpm is not on PATH, first install via `corepack enable && corepack prepare pnpm@9.15.0 --activate`. The install must succeed on Node >=22.12; if running on Node 20 it MUST fail (that proves engine-strict works — but this task assumes the developer environment is Node 22+ already; if it isn't, surface that as a checkpoint).

**Do NOT modify package.json in this task.** `@changesets/cli` and its scripts were already added in Task 1. This task only creates the `.changeset/config.json` file, the smoke test, and runs the toolchain.

Set up changesets configuration. Create `.changeset/config.json` with exactly:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
  "changelog": "@changesets/cli/changelog",
  "commit": false,
  "fixed": [],
  "linked": [],
  "access": "public",
  "baseBranch": "main",
  "updateInternalDependencies": "patch",
  "ignore": []
}
```

Create a smoke test at `src/smoke.test.ts` with exactly:
```ts
import { describe, expect, it } from "vitest";

describe("phase 1 scaffold smoke", () => {
  it("loads zod v4 with toJSONSchema", async () => {
    const { z } = await import("zod");
    expect(typeof z.toJSONSchema).toBe("function");
    const schema = z.object({ ok: z.literal(true) });
    const json = z.toJSONSchema(schema);
    expect(json).toBeTruthy();
  });

  it("Node version is >=22.12", () => {
    const [major, minor] = process.versions.node.split(".").map(Number);
    expect(major).toBeGreaterThanOrEqual(22);
    if (major === 22) expect(minor).toBeGreaterThanOrEqual(12);
  });
});
```

This smoke test proves three things:
1. The dependency graph installed.
2. Zod v4 specifically is in the tree (`z.toJSONSchema` is a v4 API — v3 does not have it).
3. The runtime version matches the engines floor.

Then run end-to-end: `pnpm install && pnpm build && pnpm test && pnpm lint && pnpm publint && pnpm attw --pack`. All six commands must exit 0. Fix any toolchain issues that surface. The `publint` and `attw` checks validate the dual-publish exports map produced by tsdown.

**Verification that package.json was not mutated:** Before exiting, confirm `git diff --stat package.json` shows no changes since Task 1.
  </action>
  <verify>
    <automated>pnpm install --frozen-lockfile=false && pnpm build && pnpm test && pnpm lint && pnpm publint && pnpm attw --pack && test -z "$(git diff --name-only package.json 2>/dev/null | grep package.json)" || echo "package.json modified — Task 1 was supposed to freeze it"</automated>
  </verify>
  <acceptance_criteria>
    - `pnpm-lock.yaml` exists at repo root
    - `pnpm install` exits 0 on Node >=22.12
    - `pnpm build` exits 0 and produces `dist/index.js`, `dist/index.cjs`, `dist/index.d.ts`, `dist/index.d.cts`
    - `test -f dist/index.js && test -f dist/index.cjs && test -f dist/index.d.ts && test -f dist/index.d.cts` exits 0
    - `pnpm test` exits 0 with at least 2 passing tests in `src/smoke.test.ts`
    - `pnpm lint` exits 0
    - `pnpm publint` exits 0
    - `pnpm attw --pack` exits 0
    - `.changeset/config.json` exists with `"access": "public"`
    - package.json unmodified by this task (changesets devDep + scripts already present from Task 1)
  </acceptance_criteria>
  <done>The full toolchain (install → build → test → lint → publint → attw) runs green on a hello-world; pnpm-lock.yaml is committed; changesets config exists; smoke test confirms zod v4 + Node version floor. package.json is not touched by this task.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| npm registry → local dev | Third-party packages cross into our build/runtime |
| GitHub Actions runner → repository | Workflow code with secrets / write access |
| Developer machine → published artifact | What we build is what users install |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-01-01 | Tampering | npm dependencies | mitigate | `pnpm install --frozen-lockfile` in CI (Plan 03); `pnpm-lock.yaml` committed; engine-strict prevents wrong-Node installs |
| T-01-02 | Spoofing | Typosquatted deps | mitigate | All deps from CLAUDE.md vetted Recommended Stack table; no new deps added without entry in that table |
| T-01-03 | Elevation of Privilege | `prepublishOnly` script running install scripts | accept | Only the package owner runs `pnpm publish`; Phase 7 will revisit with `--ignore-scripts` posture before first publish |
| T-01-04 | Information Disclosure | Accidental commit of `.env` / API keys | mitigate | `.gitignore` excludes `.env`; CLAUDE.md forbids `dotenv` as a library dep |
| T-01-05 | Denial of Service | Build supply-chain rug-pull (a dep yanks a release) | accept | Locked semver ranges in package.json plus `pnpm-lock.yaml` give us a known-good snapshot; revisit on actual failure |
</threat_model>

<verification>
- `pnpm install --frozen-lockfile=false` succeeds on Node 22.12+
- `pnpm install` on Node 20 fails with `unsupported engine` (manual spot-check; CI covers this in Plan 03)
- `pnpm build && pnpm test && pnpm lint && pnpm publint && pnpm attw --pack` all exit 0
- `dist/` contains both `.js` and `.cjs` plus `.d.ts` and `.d.cts`
</verification>

<success_criteria>
1. `package.json` declares `engines.node >=22.12`, `.npmrc` sets `engine-strict=true`, and pnpm refuses to install on Node 20 (satisfies API-07; verified end-to-end in Plan 03's CI matrix).
2. The toolchain (tsdown build, vitest test, Biome lint, publint, attw) runs clean on an empty `src/index.ts`.
3. MIT LICENSE file exists.
4. pnpm-lock.yaml is committed so downstream waves install deterministically.
</success_criteria>

<output>
After completion, create `.planning/phases/01-foundations-ast-options-context-ci/01-01-SUMMARY.md` listing:
- Files created (paths, why each exists)
- Exact dependency versions resolved (from pnpm-lock.yaml — read with `grep '"version"' pnpm-lock.yaml | head -20` and pick the top-level dep versions)
- Toolchain commands verified green
- Anything deferred (e.g., README.md is Phase 7)
</output>
