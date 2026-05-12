# Phase 4 Discussion Log

**Phase:** 04 — LLM Branch (Anthropic) + Validate
**Date:** 2026-05-12

Audit log of the discuss-phase session that produced 04-CONTEXT.md. Not consumed by downstream agents.

---

## Areas selected by user

LCD schema shape, Test strategy, Validator tokenization, LLM page outputs + plans (all four offered; user selected all).

## Pre-discussion flag

Claude flagged a conflict between REQUIREMENTS LLM-01 ("Define `LlmProvider` interface") and ROADMAP Phase 4 SC#1 ("there is no project-owned `LlmProvider` interface"). User did not push back; ROADMAP treated as authoritative. Captured as supersession in CONTEXT.md.

---

## Discussion: LCD schema shape

**Initial framing:** Claude presented 4 options for shaping `Block[]` under the constraint "no `oneOf`/`anyOf`/recursive `$ref`" (Gemini-driven).

**User response:** "for now drop gemini completely, focus on openai and anthropic"

**Decision:** Project-level scope change. Gemini removed from v1. Constraint relaxes — OpenAI strict supports `anyOf` with discriminator. Reframed question with new option set.

**Reframed options:**
- Mirror AST via Zod → JSON Schema **(selected, Recommended)**
- Fat single-Block object
- Defer to researcher

**User chose:** Mirror AST via Zod. Approved the preview snippet showing `LlmTextRun` / `LlmCell` / `LlmBlock` as a Zod discriminated union with table cells flat (`runs: TextRun[]` only, no recursive Block[]).

**Cross-doc impact captured** in CONTEXT.md "Cross-Doc Updates Triggered" section: ROADMAP P6, REQUIREMENTS LLM-07/08/09/QUAL-07, PROJECT.md, CLAUDE.md, package.json.

---

## Discussion: Test strategy

**Question:** How to exercise ChatAnthropic in CI without burning credits.

**Options:**
- Mock BaseChatModel + opt-in live test **(selected, Recommended)**
- Recorded fixtures (nock / msw)
- Live API call in CI behind a CI-only env

**User chose:** Mock BaseChatModel + opt-in live test. Default tests use `vi.mock('@langchain/anthropic')`; opt-in live test gated by `ANTHROPIC_API_KEY` env, skipped in CI by default.

---

## Discussion: Validator tokenization

**Two coupled questions presented:**

1. Canonical tokenization for token-recall + ordered-LCS:
   - Unicode-word split, case-folded, punctuation stripped (Recommended)
   - Whitespace split, case-folded
   - Defer to researcher **(selected)**

2. Numeric-token regex:
   - Integers + decimals + scientific (Recommended)
   - Integers + decimals only
   - Defer to researcher **(selected)**

**Outcome:** Both deferred to researcher. CONTEXT.md flags this as a hard prerequisite for 04-02 plan execution — researcher must propose final regexes + normalization with citations from comparable PDF-faithfulness eval prior art (Marker, Docling, Nougat eval, IBM PDF benchmarks) before 04-02 can execute.

---

## Discussion: LLM page outputs + plan decomposition

**Two coupled questions presented in one turn:**

1. PageContent shape from LLM + validator surface:
   - source="llm", confidence=0.85, validatePage returns separate result **(selected, Recommended)**
   - source="llm:anthropic", confidence carries retry count
   - validatePage mutates PageContent

2. Plan decomposition:
   - 2 parallel plans, no Wave 2 wiring **(selected, Recommended)**
   - 2 parallel + Wave 2 internal harness
   - 1 combined plan

**User chose:** Recommended on both. Source is `"llm"` (no provider tag). Confidence fixed 0.85 for happy-path. `validatePage` returns immutable `ValidationResult`. Plan decomposition mirrors Phase 2 (parallel, no harness) — Phase 5's `convert()` is the integration point.

---

## Deferred ideas captured

See CONTEXT.md "Deferred Ideas" section. None added beyond the listed items during this discussion.

## Claude's discretion items

- Default `maxRetries: 3`, `timeoutMs: 120_000` for ChatAnthropic factory (subject to researcher confirmation).
- Anthropic vision model id default: `claude-sonnet-4-5` family (researcher to confirm exact id).
- `ValidationResult` shape (4-check object + skipped + reasons) — not user-asked, but follows from the "separate result" decision; researcher/planner can refine if needed.
- Decision to keep the supersession of LLM-01 in CONTEXT.md rather than editing REQUIREMENTS.md mid-discuss-phase (cleaner — REQUIREMENTS edits are batched into the post-Gemini cleanup).
