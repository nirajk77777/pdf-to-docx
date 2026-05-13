---
phase: 6
slug: remaining-providers-cli
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-05-13
---

# Phase 6 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. See `06-RESEARCH.md` § Validation Architecture for test-type mapping per success criterion.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.x |
| **Config file** | `vitest.config.ts` (Phase 5 — reuse) |
| **Quick run command** | `pnpm test --run` |
| **Full suite command** | `pnpm test --run && pnpm build && ./dist/cli.js --help` |
| **Estimated runtime** | ~30 seconds (unit + build smoke) |

---

## Sampling Rate

- **After every task commit:** Run `pnpm test --run`
- **After every plan wave:** Run full suite (`pnpm test --run && pnpm build && ./dist/cli.js --help`)
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

Populated by planner from each PLAN.md's `<automated>` verify blocks. Entries follow the canonical shape: Task ID · Plan · Wave · Requirement · Test Type · Automated Command · File Exists · Status. See `06-RESEARCH.md` § Validation Architecture for the criterion-to-test-type mapping (unit tests for provider factories + env-var resolution + CLI parsing; integration tests for mocked end-to-end per provider; opt-in live tests; CI smoke job).

---

## Wave 0 Requirements

- [ ] CI workflow file `.github/workflows/smoke.yml` (new) — three-provider live smoke gate on PRs
- [ ] Vitest already installed (Phase 5) — no framework install needed
- [ ] Provider factory test stubs (`src/llm/provider-openai.test.ts`) seeded for REQ LLM-06 / LLM-07
- [ ] CLI test stub (`src/cli.test.ts`) seeded for REQ API-04 / API-05

*Note: Existing Phase 5 infrastructure (vitest config, mock harness) covers most needs. Wave 0 adds smoke.yml + stub test files only.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Friendly env-var error text reads clearly | API-05 | Subjective UX | Run `pdf-to-docx in.pdf out.docx --provider openai` with `OPENAI_API_KEY` unset; confirm output names the env var and exits non-zero |
| Human-readable run report layout | API-04 | Visual review | Run a 3-page conversion with `--verbose`; confirm per-page rows are scannable |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
