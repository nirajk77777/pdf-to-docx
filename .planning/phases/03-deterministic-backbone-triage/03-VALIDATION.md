---
phase: 3
slug: deterministic-backbone-triage
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-05-12
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.x |
| **Config file** | vitest.config.ts (from Phase 1) |
| **Quick run command** | `pnpm vitest run --reporter=dot` |
| **Full suite command** | `pnpm vitest run` |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `pnpm vitest run --reporter=dot`
- **After every plan wave:** Run `pnpm vitest run`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

> Populated by gsd-planner during plan generation. Each plan task should add a row mapping task → requirement → automated command.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| TBD | TBD | TBD | DET-01..09, TRI-01..05 | — | N/A | unit / integration / golden | `pnpm vitest run <file>` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/fixtures/clean-text.pdf` — golden single-column text PDF for SC#1 end-to-end
- [ ] `tests/fixtures/multi-column.pdf` — must route to "llm" via triage
- [ ] `tests/fixtures/table-drawing.pdf` — must route to "llm"
- [ ] `tests/fixtures/scanned-image.pdf` — must route to "llm"
- [ ] `tests/fixtures/rotated-text.pdf` — must route to "llm"
- [ ] `tests/fixtures/pua-garbage.pdf` — must route to "llm"
- [ ] `src/deterministic/deterministic.test.ts` — unit tests for computeDocStats, heading bucketing, list detection, run styling, alignment
- [ ] `src/triage/triage.test.ts` — purity tests, signal detection, override handling, confidence decay
- [ ] `tests/integration/e2e-clean-text.test.ts` — extract → deterministic → generate golden DOCX assertion (OOXML XPath via jszip + fast-xml-parser, pattern from Phase 2)

*Vitest framework already installed in Phase 1.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `lowerAlpha`, `lowerRoman`, `upperRoman` lists render correctly in Microsoft Word | DET-05 (list styles beyond decimal/bullet) | OOXML numbering renders differently across Word/LibreOffice/Pages; visual confirmation required | Open generated DOCX in Word, verify numbering style matches source PDF |
| Visual fidelity of headings, alignment, hyperlinks against source PDF | DET-02..08 | Faithfulness is per-page visual; automated OOXML assertions verify structure, not visual match | Side-by-side compare source PDF and generated DOCX for the SC#1 fixture |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references (fixtures + test scaffolds)
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter once planner populates the verification map

**Approval:** pending
