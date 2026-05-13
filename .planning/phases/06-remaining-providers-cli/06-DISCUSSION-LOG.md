# Phase 6 Discussion Log — Remaining Providers + CLI

**Date:** 2026-05-13
**Phase:** 06 — Remaining Providers + CLI

## Overview

Discussion focused on resolving a project-level scope question carried over from Phase 4 (Gemini drop) and locking the implementation pattern for the second LLM provider and CLI.

## Pre-discussion gray area surfaced

**Carryover from Phase 4 CONTEXT.md:** Phase 4 proposed dropping Gemini for v1, but the cross-doc updates were never executed — ROADMAP, REQUIREMENTS, PROJECT, CLAUDE still spec three providers.

## Questions & Selections

### Q1 — Provider scope

**Question:** Three providers (per ROADMAP) or two providers (drop Gemini)?

Options presented:
- Three providers (per ROADMAP)
- Two providers (drop Gemini)
- Decide after researching schema impact

**Selected:** Two providers (drop Gemini)

**Implication:** Locks scope to Anthropic + OpenAI for v1. Triggers cross-doc updates (ROADMAP, REQUIREMENTS, PROJECT, CLAUDE, package.json) which become part of Phase 6 implementation as a dedicated plan.

### Q2 — OpenAI factory shape

**Question:** How should `OpenAIProvider` be shaped relative to `createAnthropicChatModel`?

Options presented:
- Symmetric thin factory
- Provider registry
- Each provider exports its own `convertPage`

**Selected:** Symmetric thin factory

**Implication:** `createOpenAIChatModel` mirrors Anthropic factory 1:1. `convertPage()` remains a single function that takes a `BaseChatModel`. `src/convert.ts`'s lazy resolver gets one new branch keyed by `opts.llm.provider`.

### Q3 — OpenAI schema reuse

**Question:** How should the LCD JSON Schema be reused for OpenAI?

Options presented:
- Strict-mode by default, derived from same Zod SSOT
- Non-strict OpenAI tools
- Researcher decides

**Selected:** Strict-mode by default, derived from same Zod SSOT

**Implication:** Single Zod SSOT remains canonical. A pure transform (additionalProperties:false + required-fill) is applied at bind time inside the OpenAI factory. Researcher must verify exact Zod 4 emission shape and OpenAI strict constraints at plan time.

### Q4 — Error normalization (LLM-11)

**Question:** Implement provider-specific 429 / auth error normalization now, or continue passing LangChain typed errors through?

Options presented:
- Yes — normalize now
- No — still pass through LangChain typed errors
- Partial — only auth errors

**Selected:** No — still pass through LangChain typed errors

**Implication:** LLM-11 satisfied for v1 via factory-level friendly auth-error throws + LangChain's built-in retry-on-429. No new error class hierarchy. Full normalization deferred to a future phase if a concrete consumer asks.

### Q5 — CI smoke wiring

**Question:** How should QUAL-07 two-provider CI smoke be wired?

Options presented:
- Live smoke gated by repo secrets, skipped on forks
- Mock-based smoke + manual live on release
- Recorded fixtures (nock/msw)

**Selected:** Live smoke gated by repo secrets, skipped on forks

**Implication:** Workflow runs on PR + push to main using cheap models (Haiku-class, gpt-4o-mini class) on a tiny single-page fixture. Fork PRs skip automatically when secrets are absent. Phase 4's existing mock-based unit tests remain.

### Q6 — CLI shape

**Question:** How should the CLI bin entry and argument parsing be structured?

Options presented:
- Single bin, commander, positional in/out + flags
- Subcommand structure
- Config file support too

**Selected:** Single bin, commander, positional in/out + flags

**Implication:** `src/cli.ts` → `dist/cli.js`, `package.json#bin` registers `pdf-to-docx`. commander v14, all API-04 flags + `--json` + `--cost-budget`. No `--config` file support in v1 (deferred). No subcommands.

### Q7 — Defaults / cost knobs

**Question:** Where does the OpenAI default model live, and should we expose any cost knobs at the CLI?

Options presented:
- Default `gpt-4o-mini` or current cheap vision model, no CLI cost flags
- Per-provider defaults table in code + README
- No default, require `--model`

**Selected:** Default `gpt-4o-mini` or current cheap vision model, no CLI cost flags

**Implication:** Factory hardcodes a sensible cheap default (researcher confirms exact id at plan time). Only `--cost-budget` is exposed for cost control — wires to existing `opts.llm.costBudgetUSD` from Phase 5. RunReport stays minimal (no per-run actual-cost telemetry in v1, per saved feedback_v1_minimal memory).

## Deferred Ideas

- GoogleProvider / Gemini support — post-v1 phase
- Full project-owned error normalization across providers (`LlmRateLimitError` etc.) — post-v1 if needed
- CLI `--config <path>` config-file support — post-v1
- Per-run actual-cost telemetry on RunReport (`costEstimateUSD`) — post-v1
- Subcommand CLI structure — revisit in Phase 7 if corpus benchmark wants its own subcommand
- CLI bin install-matrix verification — nice-to-have, planner discretion

## Claude's Discretion (not user-decided)

- Plan decomposition sketch (Plans A/B/C, Wave 1/2) — planner refines
- Exact pino TTY-detection wiring (programmatic vs `pino-pretty` transport)
- Exit-code policy (`0` for flagged-but-converted, `1` for hard failures)
- `package.json#bin` path + tsdown shebang config — researcher confirms
- Friendly-throw message wording for missing API keys (mirror Anthropic factory)
- Whether to fold CLI-bin into the existing Phase 2 install-matrix or skip
