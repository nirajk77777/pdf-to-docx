---
phase: 8
slug: geometry-ast-foundation-v1-archival-ooxml-spike
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-05-13
---

# Phase 8 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest ^4.1 |
| **Config file** | `vitest.config.ts` (existing) |
| **Quick run command** | `pnpm vitest run --changed` |
| **Full suite command** | `pnpm vitest run` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `pnpm vitest run --changed`
- **After every plan wave:** Run `pnpm vitest run` + `pnpm tsc --noEmit`
- **Before `/gsd-verify-work`:** Full suite + typecheck + `pnpm build` must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

> Filled in by the planner. Each PLAN.md task gets a row.

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | Status |
|---------|------|------|-------------|-----------|-------------------|--------|
| _to be filled by planner_ | | | | | | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] No new framework install — vitest already configured
- [ ] `src/geometry/schema.test.ts` — stub asserting schema parses minimal fixtures (GAST-01..07)
- [ ] `src/geometry/exhaustiveness.test-d.ts` (or inline `// @ts-expect-error`) — proves missing Region variant is a compile error
- [ ] V1 test files relocated alongside archived code or marked `.skip()` (V1A-01, V1A-02)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| docx text-frame opens in Word at expected `(x, y, w, h)` | DGEN-01 | Word/LibreOffice rendering cannot be reliably scripted; user validates via screenshot per project memory | (1) Run spike script. (2) Open output `.docx` in Word. (3) Verify text frame appears at PDF-point coordinates. (4) Paste screenshot into `.planning/decisions/8-DGEN-LIB.md`. |
| OOXML fallback (if needed) opens without errors | DGEN-01 | Same — Word's repair dialog is the ground truth | (1) Build raw OOXML zip. (2) Open in Word. (3) Confirm no "needs repair" dialog. (4) Screenshot. |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter after planner fills task map

**Approval:** pending
