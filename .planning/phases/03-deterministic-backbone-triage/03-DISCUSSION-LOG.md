# Phase 3 Discussion Log — Deterministic Backbone + Triage

**Phase:** 03 — Deterministic Backbone + Triage
**Date:** 2026-05-12
**Mode:** default (interactive AskUserQuestion)

This document captures the questions asked, options presented, and the user's selections during `/gsd-discuss-phase 3`. For human reference only — not consumed by downstream agents.

---

## Gray-area selection

**Question:** Which areas do you want to discuss for Phase 3?
**Options presented (multi-select):**
1. E2E wiring + plan waves
2. Heading-level mapping policy
3. Confidence decrement model
4. List + triage config surface

**User selected:** All four.

---

## Area 1 — E2E wiring + plan waves

**Q1.1 — How should Phase 3 satisfy SC#1 (clean PDF → DOCX end-to-end with zero LLM) before Phase 5 builds `convert()`?**
- Options: Internal `runDeterministic` (not exported) [Recommended] / Test-only composition / Public `runDeterministic` export now
- **Selected:** Internal `runDeterministic`, not exported

**Q1.2 — How should plans be decomposed and waved?**
- Options: 3 plans / 2 waves [Recommended] / 2 plans / 1 wave / 4 plans / 3 waves
- **Selected:** 3 plans, 2 waves

---

## Area 2 — Heading-level mapping policy

**Q2.1 — How should `headingSizes` map to H1/H2/H3 when there are >3 distinct heading sizes?**
- Options: Cap at H3, largest=H1 [Recommended] / Allow H1–H6 ladder / H1–H3 with overflow demotion
- **Selected:** Allow H1–H6 ladder
- **Verification:** confirmed `src/ast/schema.ts:20` accepts level 1–6 and `src/generate/render-block.ts:36-41` already maps to `HeadingLevel.HEADING_1..6` — no AST/generator surface expansion needed.

**Q2.2 — Consistency invariant strictness**
- Options: Strict, doc-wide [Recommended] / Strict with ±0.5pt size-tolerance
- **Selected:** Strict, doc-wide

---

## Area 3 — Confidence decrement model

**Q3.1 — Confidence decrement model**
- Options: Coarse 3-bucket [Recommended] / Per-signal weighted / Floor heuristic only
- **Selected:** Coarse 3-bucket (-0.10 each for images, drawing density >10/page, PUA in [1%, 2%])

**Q3.2 — Observability + floor**
- Options: On `PageContent`, floor 0.5 [Recommended] / On RunReport only, floor 0.0
- **Selected:** On `PageContent`, floor 0.5
- **Verification:** confirmed `PageContent.confidence` already exists in `src/ast/schema.ts:150`.

---

## Area 4 — List + triage config surface

**Q4.1 — List-marker handling (DET-05)**
- Options: Strip marker, flat lists only [Recommended] / Strip marker + 2-level nesting / Keep marker in text
- **Selected:** Strip marker, flat lists only

**Q4.2 — Config surface this phase**
- Options: Phase-3 local option bags [Recommended] / Hardcoded defaults / Single PhaseOptions module
- **Selected:** Phase-3 local option bags

---

## Scope-creep guard

No scope-creep proposals surfaced during the discussion. Nested list detection was actively declined; it lives in Deferred Ideas.

## Claude's discretion items (deferred to researcher / planner)

- Exact pdfjs API for bold/italic detection, link annotation overlap, drawing-operator codes, rotation detection — captured as researcher questions in CONTEXT.md.
- Column-count estimation heuristic (N% page-width gap threshold) — researcher to recommend a default.
- Median computation strategy (streaming vs two-pass) — researcher to recommend given the 200-page RSS stress discipline.
- Upper-alpha (`A.` etc.) ordered-list markers collapse to `decimal` in v1 — recorded as a deferred idea (no separate numbering-bank entry until corpora demand it).
- The `noLLM` override's deterministic-low-confidence warning is logged this phase but only surfaces in the user-facing run report at Phase 5.
