---
phase: 01-foundations-ast-options-context-ci
plan: "03"
subsystem: ci
tags: [ci, github-actions, dependabot, supply-chain]
dependency_graph:
  requires: ["01"]
  provides: [ci-matrix, engine-floor-proof, dependabot]
  affects: []
tech_stack:
  added: []
  patterns: [sha-pinned-actions, frozen-lockfile, inverted-exit-code-proof]
key_files:
  created:
    - .github/workflows/ci.yml
    - .github/workflows/engine-floor.yml
    - .github/dependabot.yml
  modified: []
decisions:
  - "SHA-pinned all third-party actions to commit hashes (not floating tags) per T-01-09"
  - "engine-floor workflow uses inverted exit code pattern to prove API-07 enforcement"
  - "Dependabot dev-dependencies group reduces PR noise from patch-level bumps"
metrics:
  duration: "~5 minutes"
  completed: "2026-05-12"
  tasks_completed: 2
  tasks_total: 2
---

# Phase 01 Plan 03: CI Matrix Summary

Stand up GitHub Actions CI (3x2 matrix) + Node 20 engine-floor proof + Dependabot weekly bumps.

## What Was Built

### `.github/workflows/ci.yml` — Primary CI matrix
- **Matrix:** `os ∈ {ubuntu-latest, macos-latest, windows-latest}` × `node ∈ {22, 24}` = 6 concurrent jobs
- **Steps per job:** install → typecheck → build → test → lint → publint → attw --pack
- **Supply-chain hardening:** all three third-party actions pinned to commit SHAs
- **Concurrency:** cancel-in-progress on push to same ref (saves CI minutes)
- **Permissions:** `contents: read` (least-privilege, per T-01-10)
- **Lockfile integrity:** `--frozen-lockfile` rejects any drift (per T-01-11)

### `.github/workflows/engine-floor.yml` — API-07 end-to-end proof
- Installs Node 20 (EOL) and runs `pnpm install --frozen-lockfile`
- **Inverted exit code:** workflow PASSES only if pnpm install FAILS on Node 20
- If anyone weakens `engines.node` or `engine-strict=true` in `.npmrc`, this job turns red and blocks the merge
- Single job on ubuntu-latest (no matrix needed — this is a regression guard, not a compatibility test)

### `.github/dependabot.yml` — Automated dependency hygiene
- **github-actions ecosystem:** weekly PRs to bump action SHAs (aligns with T-01-13 human review gate)
- **npm ecosystem:** weekly PRs for runtime + dev deps
- **dev-dependencies group:** consolidates biome/vitest/tsdown patch bumps into one PR/week (avoids spam)
- `open-pull-requests-limit: 5` per ecosystem to avoid overwhelming the queue

## Action SHA Pins (baseline for future Dependabot diffs)

| Action | Tag | Commit SHA |
|--------|-----|------------|
| `actions/checkout` | v4.2.2 | `11bd71901bbe5b1630ceea73d27597364c9af683` |
| `actions/setup-node` | v4.1.0 | `39370e3970a6d050c480ffad4ff0ed4d3fdee5af` |
| `pnpm/action-setup` | v4.0.0 | `fe02b34f77f8bc703788d5817da081398fad5dd2` |

## Threat Mitigations Applied

| Threat | Status |
|--------|--------|
| T-01-09 (action retag attack) | Mitigated — all actions SHA-pinned |
| T-01-10 (GITHUB_TOKEN over-scope) | Mitigated — `permissions: contents: read` |
| T-01-11 (mutated lockfile) | Mitigated — `--frozen-lockfile` required |
| T-01-12 (engines floor bypass) | Mitigated — engine-floor.yml proves Node 20 fails |
| T-01-13 (Dependabot malicious bump) | Accepted — PRs require human review; SHA diffs are visible |

## First CI Run

First push to `main` will trigger both workflows. CI URL will appear at:
`https://github.com/<org>/pdf-to-docx/actions`

The engine-floor job is expected to PASS (i.e., Node 20 install correctly fails).

## Deferred Items

- **npm publish workflow** — deferred to Phase 7 (needs OIDC trusted publishing with `id-token: write` scope)
- **Three-provider LLM smoke test in CI** — deferred to Phase 6 (requires secrets/credentials)
- **`dependency-review-action`** for stricter Dependabot PR gating — noted in T-01-13, Phase 7 candidate

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check

- [x] `.github/workflows/ci.yml` exists with exact 3x2 matrix
- [x] All actions SHA-pinned (40-hex-char commit hashes)
- [x] `.github/workflows/engine-floor.yml` with inverted exit code
- [x] `.github/dependabot.yml` covers github-actions + npm weekly
- [x] All YAML files validated via pyyaml (no parse errors)
- [x] Task 1 commit: `d503010`
- [x] Task 2 commit: `3ce7b1f`
- [x] STATE.md not modified
- [x] ROADMAP.md not modified

## Self-Check: PASSED
