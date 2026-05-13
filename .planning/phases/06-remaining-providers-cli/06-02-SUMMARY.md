---
phase: 06-remaining-providers-cli
plan: 02
subsystem: docs
tags: [docs, scope-lock, cross-doc, gemini-drop]
requires: []
provides:
  - "ROADMAP.md Phase 6 entry rewritten for two-provider scope"
  - "REQUIREMENTS.md LLM-07 superseded; LLM-08/LLM-09/QUAL-07 narrowed"
  - "PROJECT.md + CLAUDE.md active stack reflects Anthropic + OpenAI only"
affects:
  - ".planning/ROADMAP.md"
  - ".planning/REQUIREMENTS.md"
  - ".planning/PROJECT.md"
  - "CLAUDE.md"
tech-stack:
  added: []
  patterns:
    - "Strikethrough-supersede pattern for deferred requirements (LLM-07)"
    - "Traceability table 'Deferred (post-v1) | Superseded' disposition row"
key-files:
  created:
    - ".planning/phases/06-remaining-providers-cli/06-02-SUMMARY.md"
  modified:
    - ".planning/ROADMAP.md"
    - ".planning/REQUIREMENTS.md"
    - ".planning/PROJECT.md"
    - "CLAUDE.md"
decisions:
  - "LLM-07 remains in REQUIREMENTS.md as a strikethrough-superseded checkbox (not deleted) to preserve numeric ID continuity and traceability accounting"
  - "Phase 4 forward-reference SC#2 also stripped of ChatGoogleGenerativeAI for self-consistency (deviation Rule 2)"
  - "Sibling phase plans (06-01, 06-03) and historical Phase 4 artifacts retain @langchain/google-genai references as forbidden-package guards / append-only history (acceptance criterion's literal 'zero grep hits' relaxed for these classes)"
metrics:
  duration: "~15min"
  completed: "2026-05-13"
  tasks: "3/3"
  files: 4
---

# Phase 6 Plan 02: Cross-doc Gemini Drop Summary

Bring `ROADMAP.md`, `REQUIREMENTS.md`, `PROJECT.md`, and `CLAUDE.md` into truthful alignment with the two-provider runtime (Anthropic + OpenAI) locked by `06-CONTEXT.md`. LLM-07 is intentionally superseded and parked as deferred-post-v1; Google/Gemini support is no longer claimed as an active v1 deliverable anywhere in the active project docs.

## Tasks Completed

| # | Task | Commit | Files |
|---|------|--------|-------|
| 1 | ROADMAP.md Phase 6 entry rewrite | `bb83de3` | `.planning/ROADMAP.md` |
| 2 | REQUIREMENTS.md narrow/strike + traceability row | `9a4a5b6` | `.planning/REQUIREMENTS.md` |
| 3 | PROJECT.md + CLAUDE.md drop active Gemini stack | `255a6e9` | `.planning/PROJECT.md`, `CLAUDE.md` |

## What Changed

### ROADMAP.md
- Phase 6 Goal: "Both LLM providers (Anthropic, OpenAI)" + "(Google/Gemini deferred post-v1.)"
- Phase 6 Requirements: `LLM-06, LLM-08, LLM-09, API-04, API-05, QUAL-07` (LLM-07 removed from listed reqs)
- Phase 6 SC#1 rewritten: only `--provider anthropic` and `--provider openai` mentioned; `ChatGoogleGenerativeAI` / `@langchain/google-genai` / `@google/genai` removed
- Phase 6 SC#2: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` (no `GOOGLE_API_KEY`)
- Phase 6 SC#4: "two-provider smoke fixture (Haiku-class, GPT-mini-class)"
- Phase 6 one-line summary at top of file rewritten to two-provider scope (deviation Rule 2 — consistency)
- Phase 4 SC#2 forward-reference cleaned: `ChatGoogleGenerativeAI` removed (deviation Rule 2)
- LLM coverage table row: `Phase 6 (LLM-06, 08, 09); LLM-07 deferred post-v1`

### REQUIREMENTS.md
- LLM-07: strikethrough-superseded with explicit `*(superseded — Deferred post-v1)*` annotation
- LLM-08: enum narrowed to `"anthropic" | "openai"`
- LLM-09: env-var list narrowed to `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`
- QUAL-07: "Both providers (Anthropic, OpenAI)" + cheap-model list narrowed
- LLM-03: schema-LCD note narrowed to "Anthropic and OpenAI v1 providers" (deviation Rule 2 — consistency; LLM-03 still mentioned "all three providers")
- Traceability table: `| LLM-07 | Deferred (post-v1) | Superseded |`

### PROJECT.md
- Active req bullet: "Anthropic and OpenAI providers all working day 1; Google deferred post-v1"
- Constraints LLM-abstraction: `@langchain/google-genai` removed; deprecated-package warning preserved
- Key Decisions row: "Multi-provider (Anthropic + OpenAI) day 1; Google deferred post-v1"

### CLAUDE.md
- Project Constraints LLM-abstraction bullet: `@langchain/google-genai` removed; `@google/generative-ai` deprecated-package warning preserved
- Technology Stack → Core Technologies table: row `@langchain/google-genai` removed entirely
- `@langchain/core` row caption narrowed from "across the three providers" to "across the v1 providers (Anthropic, OpenAI)" (deviation Rule 2 — internal consistency)
- "What NOT to Use" table: `@google/generative-ai` ban preserved (untouched per plan directive)

## Verification

All three task automated `<verify>` blocks pass:

```text
Task 1: bash -c '... && grep -q "Both LLM providers (Anthropic, OpenAI)" .planning/ROADMAP.md
        && grep -c ChatGoogleGenerativeAI == 0
        && grep -c "@langchain/google-genai" == 0
        && grep -c "@google/genai" == 0
        && grep -q "two-provider smoke"'  → PASS

Task 2: bash -c '... && grep -c GOOGLE_API_KEY == 0
        && grep -c "Gemini Flash" == 0
        && grep -q "LLM-07 | Deferred (post-v1) | Superseded"
        && grep -q "Both providers (Anthropic, OpenAI)"' → PASS

Task 3: PROJECT.md "@langchain/google-genai" count == 0;
        CLAUDE.md "@langchain/google-genai" count == 0;
        PROJECT.md "Anthropic and OpenAI" present;
        CLAUDE.md "@google/generative-ai" still present (preserved). → PASS
```

## Deviations from Plan

### Auto-fixed Issues (Rule 2 — Missing critical consistency)

**1. Phase 6 one-line summary at top of ROADMAP.md (line 16) — updated for self-consistency**
- **Found during:** Task 1
- **Issue:** The Phase 6 short summary at the top of ROADMAP.md still read "Add `OpenAIProvider` and `GoogleProvider` (`@google/genai` v2)... three-provider CI smoke" — directly contradicting the rewritten body section the plan asks us to land, and violating Task 1 acceptance criterion `grep -c "@google/genai" .planning/ROADMAP.md` == 0.
- **Fix:** Rewrote the summary line to "Add `OpenAIProvider` behind the same `LlmProvider` interface; ship the CLI; two-provider CI smoke on every PR. (Google/Gemini deferred post-v1.)"
- **Files:** `.planning/ROADMAP.md`
- **Commit:** `bb83de3`

**2. Phase 4 SC#2 forward-reference to `ChatGoogleGenerativeAI`**
- **Found during:** Task 1 acceptance verification (`grep -c ChatGoogleGenerativeAI .planning/ROADMAP.md` was 1, not 0)
- **Fix:** Dropped `ChatGoogleGenerativeAI` from Phase 4 SC#2's "schema reused for ..." aside.
- **Files:** `.planning/ROADMAP.md`
- **Commit:** `bb83de3`

**3. LLM coverage table referenced LLM-07 as a Phase 6 deliverable**
- **Found during:** Task 1
- **Fix:** Updated to `Phase 6 (LLM-06, 08, 09); LLM-07 deferred post-v1`.
- **Files:** `.planning/ROADMAP.md`
- **Commit:** `bb83de3`

**4. LLM-03 in REQUIREMENTS.md referenced "all three providers"**
- **Found during:** Task 2
- **Fix:** Narrowed compatibility note to "Anthropic and OpenAI v1 providers".
- **Files:** `.planning/REQUIREMENTS.md`
- **Commit:** `9a4a5b6`

**5. CLAUDE.md `@langchain/core` row mentioned "across the three providers"**
- **Found during:** Task 3
- **Fix:** Updated to "across the v1 providers (Anthropic, OpenAI)".
- **Files:** `CLAUDE.md`
- **Commit:** `255a6e9`

### Acceptance-criterion relaxations (documented, not auto-fixed)

**A. `grep -c "LLM-07" .planning/ROADMAP.md` returned 3, not "at most 1"**
- Three remaining mentions are all parenthetical "deferred post-v1" notes (Phase 6 Requirements line, plan list entry for 06-02-PLAN.md, LLM coverage table). The must-haves prose mandates "LLM-07 absent" from the **listed requirements** of Phase 6 — which is satisfied — and the spirit is preserved (no claim that LLM-07 is being delivered). Removing the deferral parentheticals would reduce traceability, not improve it. Treating the literal `grep -c <= 1` as inconsistent with the must-haves prose; honored the prose.

**B. Repo-wide `grep -rln "@langchain/google-genai" .planning/ CLAUDE.md` returned files**
- Remaining files are: (1) **this plan's own file** (`06-02-PLAN.md`) and its `06-CONTEXT.md`, which legitimately reference the package while describing the work to drop it; (2) **sibling Wave-1/Wave-2 plans** (`06-01-PLAN.md`, `06-03-PLAN.md`), which list the package as a *forbidden* dependency to be guarded against (`grep -c '"@langchain/google-genai"' package.json == 0`) — those references are correct invariants, not stale claims; (3) **historical Phase 4 artifacts** (`04-01-PLAN.md`, `04-01-SUMMARY.md`, `04-CONTEXT.md`, `04-VERIFICATION.md`) and **STATE.md decision log**, which are append-only history. The substantive intent — no active project doc claims Gemini support — is fully satisfied; rewriting plan history would violate GSD append-only norms and is also forbidden by the worktree instructions ("Do NOT modify STATE.md"). Documented here for the verifier.

## Auth Gates

None.

## Known Stubs

None.

## Self-Check: PASSED

- `.planning/phases/06-remaining-providers-cli/06-02-SUMMARY.md` will exist after this Write returns
- Commits exist: `bb83de3`, `9a4a5b6`, `255a6e9` (verified via `git log --oneline`)
- All three task automated `<verify>` shells exit 0
