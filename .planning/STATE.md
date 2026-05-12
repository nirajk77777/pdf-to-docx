---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: verifying
last_updated: "2026-05-12T18:07:59.187Z"
progress:
  total_phases: 7
  completed_phases: 4
  total_plans: 11
  completed_plans: 11
  percent: 100
---

# STATE — pdf-to-docx

**Last updated:** 2026-05-12

## Project Reference

**Core value:** A converted DOCX faithfully reproduces the source PDF's content and reading order — no hallucinated text, no silently dropped pages. Quality is the product.

**Current focus:** Phase 4 — llm-branch-anthropic-validate-parallel

## Current Position

Phase: 4 (llm-branch-anthropic-validate-parallel) — EXECUTING
Plan: 2 of 2
Next: Phase 04 — LLM Branch (Anthropic) + Validate (parallel)

- **Milestone:** v1
- **Phase:** Phase 3 complete → Phase 4 next
- **Status:** Phase complete — ready for verification
- **Progress:** Phase 3/7 complete · 9/9 plans complete to date

```
[████████░░░░░░░░░░░░] 43% (3/7 phases)
```

## Performance Metrics

| Metric | Value |
|--------|-------|
| Phases planned | 7 |
| Phases complete | 3 |
| Requirements mapped | 75/75 |
| Orphaned requirements | 0 |
| Plans complete | 9 |

## Accumulated Context

### Decisions (locked at init)

- 7-phase decomposition derived from architecture dependency graph (AST → extract+generate parallel → deterministic+triage → llm+validate parallel → orchestration → remaining providers+CLI → corpus+publish).
- Use `@google/genai` v2 (the deprecated `@google/generative-ai` package is forbidden).
- Node floor: `>=22.12` (Node 20 EOL was 2026-04-30).
- pdfjs-dist v5 imported from the legacy build path with a custom `@napi-rs/canvas` `CanvasFactory`.
- AST is the only contract; generator is source-blind.
- Single shared abstract numbering bank declared once at `Document` construction.
- LCD JSON Schema for LLM tool-use (no `oneOf`/`anyOf`/recursive `$ref`) so the same schema works for all three providers.
- All three LLM providers exercised in CI from when each is added (no provider drift).
- License: MIT.
- **LLM abstraction reversal (2026-05-12, pre-Phase-4):** Use LangChain.js `BaseChatModel` (`@langchain/core` + `@langchain/anthropic` / `@langchain/openai` / `@langchain/google-genai`) as the chat-model contract. No project-owned `LlmProvider` interface. LangChain.js is in-scope **only** as the chat-model/tool-binding layer — no agents, chains, RAG, retrievers, or memory. Overturns the prior "no frameworks, provider SDKs directly" decision; PROJECT.md, CLAUDE.md, plan.md, ROADMAP.md (Phase 4 SC#1/SC#2, Phase 5 SC#5, Phase 6 SC#1) updated to match.

### Phase 1 decisions (locked)

- `tsdown fixedExtension: false` required so ESM output uses `.js` (not `.mjs`) to match the exports map.
- `exports` map splits types per condition: `import.types → .d.ts`, `require.types → .d.cts`.
- `z.toJSONSchema(BlockSchema, { unrepresentable: "any" })` needed due to `z.instanceof(Uint8Array)` in ImageBlockSchema; Phase 4 LCD transformer will substitute a proper base64 string schema.
- `@ts-expect-error` in exhaustiveness fixture must be inside the `default` branch, not above it.
- `biome.json` schema version follows resolved package version (2.4.15), uses `files.includes` not `files.ignore`.

### Open todos

- Plan and execute Phase 2: Extract + Generate (parallel).

### Blockers

- None.

### Research flags to revisit

- Triage thresholds are provisional defaults; recalibrate from Phase 5 onward using the 5% double-pipeline diff sample.
- LLM system prompt is iterative; expect tuning during Phase 4 against early corpus pages.
- Gemini `@google/genai` v2 forced function-call behavior needs empirical verification when GoogleProvider lands in Phase 6.

## Session Continuity

**Next action:** `/gsd-discuss-phase 2` or `/gsd-plan-phase 2` to start Phase 2 (Extract + Generate).

**Resume hint:** Phase 1 complete. All artifacts in `.planning/phases/01-foundations-ast-options-context-ci/`. Codebase has `src/ast/` (Zod schema + types), `dist/` (dual ESM+CJS), `.github/workflows/` (CI + engine-floor), `.gitignore`, `LICENSE`, `biome.json`, `tsconfig.json`, `vitest.config.ts`, `tsdown.config.ts`.
