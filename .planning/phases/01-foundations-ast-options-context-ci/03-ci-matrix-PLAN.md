---
phase: 01-foundations-ast-options-context-ci
plan: 03
type: execute
wave: 2
depends_on: ["01"]
files_modified:
  - .github/workflows/ci.yml
  - .github/workflows/engine-floor.yml
  - .github/dependabot.yml
autonomous: true
requirements:
  - DIST-03
  - API-07
must_haves:
  truths:
    - "GitHub Actions CI workflow exists at .github/workflows/ci.yml"
    - "CI matrix is exactly: os in {ubuntu-latest, macos-latest, windows-latest} x node in {22, 24}"
    - "CI runs: pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test, pnpm lint, pnpm publint, pnpm attw --pack"
    - "All third-party actions are pinned to commit SHAs (not floating major tags) — supply-chain hardening"
    - "A separate workflow proves the engines floor: a Node 20 install attempt fails (proves API-07 is enforced end-to-end)"
    - "Dependabot is configured to keep github-actions and npm deps current"
  artifacts:
    - path: ".github/workflows/ci.yml"
      provides: "Primary CI workflow (matrix build/test/lint)"
      contains: "matrix:"
    - path: ".github/workflows/engine-floor.yml"
      provides: "Node 20 install-fails proof (API-07 end-to-end verification)"
      contains: "node-version: 20"
    - path: ".github/dependabot.yml"
      provides: "Weekly bumps for github-actions + npm"
      contains: "package-ecosystem"
  key_links:
    - from: ".github/workflows/ci.yml"
      to: "package.json scripts"
      via: "pnpm test / pnpm build / pnpm lint / pnpm publint / pnpm attw"
      pattern: "pnpm"
    - from: ".github/workflows/engine-floor.yml"
      to: "package.json engines.node + .npmrc engine-strict"
      via: "pnpm install on Node 20"
      pattern: "engine"
    - from: ".github/dependabot.yml"
      to: ".github/workflows/*.yml"
      via: "github-actions ecosystem updates"
      pattern: "github-actions"
---

<objective>
Stand up the CI matrix that satisfies DIST-03 (ubuntu/macos/windows × Node 22/Node 24) and provides end-to-end proof that API-07's `engines.node >=22.12` actually blocks Node 20 installs. Plus a Dependabot config so the matrix doesn't drift.

Purpose: This closes the Phase 1 quality gate (Success Criterion #4 — CI green on the full matrix for a hello-world build that imports the AST types). Subsequent phases extend this workflow rather than rewrite it.

Output: Three workflow/config files under `.github/`.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/REQUIREMENTS.md
@./CLAUDE.md
@.planning/ROADMAP.md

<interfaces>
<!-- Action SHA pins (current stable releases as of 2026-05-12). -->
<!-- These are the four actions used. Pinning to SHA blocks supply-chain attacks via tag rewrites. -->
<!--   actions/checkout@v4 (4.2.2)               → 11bd71901bbe5b1630ceea73d27597364c9af683 -->
<!--   actions/setup-node@v4 (4.1.0)             → 39370e3970a6d050c480ffad4ff0ed4d3fdee5af -->
<!--   pnpm/action-setup@v4 (4.0.0)              → fe02b34f77f8bc703788d5817da081398fad5dd2 -->
<!--   actions/cache@v4 (4.2.0)                  → 1bd1e32a3bdc45362d1e726936510720a7c30a57 -->
<!-- If the executor finds any of these have been superseded, USE the latest commit SHA from the matching MAJOR tag (v4) on the action's GitHub repo, NOT a tag, NOT a different major version. -->

CI script chain (each step exits 0):
  pnpm install --frozen-lockfile
  pnpm typecheck
  pnpm build
  pnpm test
  pnpm lint
  pnpm publint
  pnpm attw --pack
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create the primary CI matrix workflow</name>
  <files>.github/workflows/ci.yml</files>
  <read_first>
    - .planning/REQUIREMENTS.md (DIST-03 line 120)
    - ./CLAUDE.md ("Development Tools" → GitHub Actions row, "pnpm" row)
    - package.json (from Plan 01) — for the script names
  </read_first>
  <action>
Create `.github/workflows/ci.yml` with EXACTLY the matrix from DIST-03: `os ∈ {ubuntu-latest, macos-latest, windows-latest}` × `node ∈ {22, 24}`. Use this exact content:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

# Cancel in-flight runs for the same ref when a new commit is pushed.
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

permissions:
  contents: read

jobs:
  build:
    name: build-${{ matrix.os }}-node${{ matrix.node }}
    runs-on: ${{ matrix.os }}
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, macos-latest, windows-latest]
        node: [22, 24]
    steps:
      - name: Checkout
        uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2

      - name: Setup pnpm
        uses: pnpm/action-setup@fe02b34f77f8bc703788d5817da081398fad5dd2 # v4.0.0
        with:
          version: 9.15.0
          run_install: false

      - name: Setup Node ${{ matrix.node }}
        uses: actions/setup-node@39370e3970a6d050c480ffad4ff0ed4d3fdee5af # v4.1.0
        with:
          node-version: ${{ matrix.node }}
          cache: pnpm

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Typecheck
        run: pnpm typecheck

      - name: Build
        run: pnpm build

      - name: Test
        run: pnpm test

      - name: Lint
        run: pnpm lint

      - name: publint (dual-publish hygiene)
        run: pnpm publint

      - name: Are The Types Wrong (dual-publish typings)
        run: pnpm attw --pack
```

Notes the executor must NOT change without grounds:
- The matrix `[22, 24]` matches DIST-03 verbatim — Node 22 LTS + Node 24 next-current.
- All four third-party actions are pinned to commit SHA with a major-version comment. If the executor's Context7/web check finds a newer commit on the same major tag, that newer commit may be substituted; do NOT change to a different major version without a roadmap update.
- `fail-fast: false` is required so a flake on one OS doesn't hide failures on another.
- `permissions: contents: read` is least-privilege; no other token scopes are needed.
- `concurrency` block cancels superseded runs (saves CI minutes; standard 2026 hygiene).
- `pnpm install --frozen-lockfile` is non-negotiable for supply-chain integrity (Phase 1 threat T-01-01).
  </action>
  <verify>
    <automated>node -e "const yaml=require('fs').readFileSync('.github/workflows/ci.yml','utf8'); const checks=[/os: \[ubuntu-latest, macos-latest, windows-latest\]/,/node: \[22, 24\]/,/fail-fast: false/,/pnpm install --frozen-lockfile/,/pnpm typecheck/,/pnpm build/,/pnpm test/,/pnpm lint/,/pnpm publint/,/pnpm attw --pack/,/actions\/checkout@[0-9a-f]{40}/,/actions\/setup-node@[0-9a-f]{40}/,/pnpm\/action-setup@[0-9a-f]{40}/]; for(const r of checks){ if(!r.test(yaml)){ console.error('missing pattern:',r); process.exit(1);} } console.log('ok');"</automated>
  </verify>
  <acceptance_criteria>
    - `.github/workflows/ci.yml` exists
    - `grep -q 'os: \[ubuntu-latest, macos-latest, windows-latest\]' .github/workflows/ci.yml` exits 0
    - `grep -q 'node: \[22, 24\]' .github/workflows/ci.yml` exits 0
    - `grep -q 'fail-fast: false' .github/workflows/ci.yml` exits 0
    - `grep -q 'pnpm install --frozen-lockfile' .github/workflows/ci.yml` exits 0
    - `grep -q 'pnpm typecheck' .github/workflows/ci.yml` exits 0
    - `grep -q 'pnpm build' .github/workflows/ci.yml` exits 0
    - `grep -q 'pnpm test' .github/workflows/ci.yml` exits 0
    - `grep -q 'pnpm lint' .github/workflows/ci.yml` exits 0
    - `grep -q 'pnpm publint' .github/workflows/ci.yml` exits 0
    - `grep -q 'pnpm attw --pack' .github/workflows/ci.yml` exits 0
    - `grep -E 'actions/checkout@[0-9a-f]{40}' .github/workflows/ci.yml` exits 0 (SHA-pinned)
    - `grep -E 'actions/setup-node@[0-9a-f]{40}' .github/workflows/ci.yml` exits 0 (SHA-pinned)
    - `grep -E 'pnpm/action-setup@[0-9a-f]{40}' .github/workflows/ci.yml` exits 0 (SHA-pinned)
    - `grep -q 'permissions:' .github/workflows/ci.yml` exits 0
    - `grep -q 'concurrency:' .github/workflows/ci.yml` exits 0
  </acceptance_criteria>
  <done>The CI matrix workflow exists, runs the full 6-os/node combinations, executes the seven script steps, and pins all third-party actions to commit SHAs.</done>
</task>

<task type="auto">
  <name>Task 2: Engine-floor proof workflow + Dependabot</name>
  <files>.github/workflows/engine-floor.yml, .github/dependabot.yml</files>
  <read_first>
    - .planning/REQUIREMENTS.md (API-07 line 104)
    - package.json (engines.node) and .npmrc (engine-strict=true) from Plan 01
    - .github/workflows/ci.yml (just created — for action SHA pins to reuse)
  </read_first>
  <action>
Create `.github/workflows/engine-floor.yml` — a short job that PROVES Node 20 cannot install the package. This is end-to-end proof for API-07 (Phase 1 Success Criterion #3).

```yaml
name: Engine Floor Proof

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

permissions:
  contents: read

jobs:
  node20-must-fail:
    name: pnpm install on Node 20 must fail (proves engines floor)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2

      - name: Setup pnpm
        uses: pnpm/action-setup@fe02b34f77f8bc703788d5817da081398fad5dd2 # v4.0.0
        with:
          version: 9.15.0
          run_install: false

      - name: Setup Node 20 (EOL — must be rejected by engines.node)
        uses: actions/setup-node@39370e3970a6d050c480ffad4ff0ed4d3fdee5af # v4.1.0
        with:
          node-version: 20

      - name: pnpm install should FAIL (engine-strict=true + engines.node>=22.12)
        shell: bash
        run: |
          set +e
          pnpm install --frozen-lockfile
          rc=$?
          set -e
          if [ "$rc" -eq 0 ]; then
            echo "::error::pnpm install succeeded on Node 20, but engines.node should have rejected it."
            echo "API-07 is NOT enforced. Check package.json engines.node and .npmrc engine-strict=true."
            exit 1
          fi
          echo "OK: pnpm install correctly refused to run on Node 20 (rc=$rc)."
```

The inverted exit code (`success when pnpm fails`) is the proof. If someone weakens `engine-strict` or lowers `engines.node`, this workflow turns red and blocks the merge.

Create `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
    labels:
      - "dependencies"
      - "github-actions"

  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
    labels:
      - "dependencies"
      - "npm"
    versioning-strategy: "increase"
    groups:
      dev-dependencies:
        dependency-type: "development"
```

The `dev-dependencies` group consolidates dev-dep bumps into one PR per week (avoids Dependabot spam from biome/vitest/tsdown patch releases).
  </action>
  <verify>
    <automated>node -e "const fs=require('fs'); const ef=fs.readFileSync('.github/workflows/engine-floor.yml','utf8'); if(!/node-version: 20/.test(ef)) process.exit(1); if(!/pnpm install/.test(ef)) process.exit(2); if(!/should FAIL/i.test(ef) && !/must-fail/i.test(ef)) process.exit(3); const db=fs.readFileSync('.github/dependabot.yml','utf8'); if(!/github-actions/.test(db)) process.exit(4); if(!/npm/.test(db)) process.exit(5); console.log('ok');"</automated>
  </verify>
  <acceptance_criteria>
    - `.github/workflows/engine-floor.yml` exists
    - `grep -q 'node-version: 20' .github/workflows/engine-floor.yml` exits 0
    - `grep -q 'pnpm install --frozen-lockfile' .github/workflows/engine-floor.yml` exits 0
    - `grep -qi 'must fail\|must-fail\|should FAIL' .github/workflows/engine-floor.yml` exits 0
    - `.github/dependabot.yml` exists
    - `grep -q 'package-ecosystem: "github-actions"' .github/dependabot.yml` exits 0
    - `grep -q 'package-ecosystem: "npm"' .github/dependabot.yml` exits 0
    - `grep -q 'interval: "weekly"' .github/dependabot.yml` exits 0
    - All workflow YAML files parse: `node -e "const yaml=require('yaml'); for(const f of ['.github/workflows/ci.yml','.github/workflows/engine-floor.yml','.github/dependabot.yml']){ try{ yaml.parse(require('fs').readFileSync(f,'utf8')); }catch(e){ console.error(f,e.message); process.exit(1);} } console.log('ok');"` exits 0 (if `yaml` package isn't on PATH, fallback: any YAML linter or `python -c "import yaml,sys; [yaml.safe_load(open(f)) for f in sys.argv[1:]]" .github/workflows/*.yml .github/dependabot.yml`)
  </acceptance_criteria>
  <done>Engine-floor proof workflow guarantees a Node 20 install attempt fails (end-to-end proof of API-07); Dependabot keeps actions and dev-deps current weekly.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Third-party GitHub Action → CI runner | Workflow code with secrets, write-on-pull-requests, can publish to npm |
| npm registry → CI runner | Build executes scripts from installed packages |
| Dependabot PR → main | Auto-generated PRs touching action SHAs and dep versions |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-01-09 | Tampering | Third-party GitHub Action retag attack | mitigate | All actions pinned to commit SHAs (not floating tags). A retagged `v4` cannot affect us; only the explicit SHA runs |
| T-01-10 | Elevation of Privilege | Default GITHUB_TOKEN scopes | mitigate | `permissions: contents: read` at workflow top — least privilege. Phase 7 (npm publish) will scope a separate `id-token: write` job for OIDC trusted publishing |
| T-01-11 | Tampering | pnpm install pulling a mutated lockfile | mitigate | `--frozen-lockfile` rejects any drift between `pnpm-lock.yaml` and `package.json` |
| T-01-12 | Spoofing | Engines floor bypass | mitigate | `engine-floor.yml` workflow proves Node 20 install fails — regression of API-07 turns CI red |
| T-01-13 | Tampering | Dependabot bumping a malicious action | accept | Dependabot PRs require human review; SHA pins make malicious bumps visible in the diff. Phase 7 may add `dependency-review-action` for stricter gating |
</threat_model>

<verification>
- `.github/workflows/ci.yml` exists with the exact 3×2 matrix (ubuntu/macos/windows × node 22/24)
- All third-party actions are SHA-pinned with version comments
- `.github/workflows/engine-floor.yml` proves Node 20 install fails (inverted exit code)
- `.github/dependabot.yml` covers github-actions + npm weekly
- YAML files parse without syntax errors
</verification>

<success_criteria>
1. DIST-03 satisfied: CI matrix is exactly `os ∈ {ubuntu-latest, macos-latest, windows-latest}` × `node ∈ {22, 24}` = 6 jobs.
2. API-07 end-to-end proof: `engine-floor.yml` fails the build if a future PR weakens `engines.node` or `engine-strict`.
3. Supply-chain hygiene: every third-party action pinned to a commit SHA; permissions least-privilege; `--frozen-lockfile` required.
4. The workflow runs the full Plan 01 toolchain: typecheck → build → test → lint → publint → attw.
</success_criteria>

<output>
After completion, create `.planning/phases/01-foundations-ast-options-context-ci/01-03-SUMMARY.md` covering:
- Workflow files created and what each protects against
- Action SHA pins recorded (so future Dependabot bumps have a clear diff baseline)
- First green CI run URL (after the executor pushes the branch — if running headless, note "first push will produce CI URL")
- Anything deferred (e.g., npm publish workflow → Phase 7; three-provider smoke → Phase 6)
</output>
