---
phase: 05
slug: orchestration
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-05-13
---

# Phase 05 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Planner will fill in the per-task verification map once plan tasks are written.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.x |
| **Config file** | `vitest.config.ts` |
| **Quick run command** | `pnpm test --run` |
| **Full suite command** | `pnpm test --run && pnpm build && pnpm typecheck` |
| **Estimated runtime** | ~25–45 seconds |

---

## Sampling Rate

- **After every task commit:** Run `pnpm test --run`
- **After every plan wave:** Run `pnpm test --run && pnpm build && pnpm typecheck`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 45 seconds

---

## Per-Task Verification Map

*Planner populates this table when writing PLAN.md tasks. Reference research-derived requirements:*

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 05-01-XX | 01 | 1 | ORCH-01..04, ORCH-06, API-01..03 | — | N/A (library; no network/auth boundary) | unit + integration | `pnpm test --run` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/convert/page-range.test.ts` — page-range parser strict-mode coverage (ORCH-06)
- [ ] `tests/convert/options-merge.test.ts` — Zod ConvertOptions deep-merge precedence (API-03)
- [ ] `tests/convert/concurrency.test.ts` — p-limit wraps full per-page LLM attempt (ORCH-02)
- [ ] `tests/convert/retry.test.ts` — exactly-one DPI-bump retry on validation flag (ORCH-03)
- [ ] `tests/convert/convert.integration.test.ts` — end-to-end `convert()` with `noLLM:true` against Phase 3 single-column fixture (ORCH-01, ORCH-04, API-01)
- [ ] `tests/convert/convert.mocked-llm.test.ts` — mixed-page PDF, mocked `ChatAnthropic`, asserts RunReport totals + flagged + retried (ORCH-01..03)
- [ ] `tests/convert/convert.live.test.ts` — opt-in (skipped without `ANTHROPIC_API_KEY`) — 2–3 page PDF through real Anthropic (existence proof)

*Existing vitest infrastructure covers all Phase 5 testing.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `convert()` produces a DOCX that opens in Microsoft Word desktop **and** Word Online | ORCH-01, API-01 | Already covered by Phase 2 generator UAT; Phase 5 inherits via generator stability. No new manual gate this phase. | (none) |

*All phase behaviors have automated verification beyond the inherited Phase 2 generator UAT.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 45s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
