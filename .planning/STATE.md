---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: ready_to_plan
last_updated: "2026-05-12T11:58:40.709Z"
progress:
  total_phases: 7
  completed_phases: 2
  total_plans: 6
  completed_plans: 3
  percent: 29
---

# STATE — pdf-to-docx

**Last updated:** 2026-05-12

## Project Reference

**Core value:** A converted DOCX faithfully reproduces the source PDF's content and reading order — no hallucinated text, no silently dropped pages. Quality is the product.

**Current focus:** Phase 02 — extract-generate-parallel

## Current Position

Phase: 02 (extract-generate-parallel) — EXECUTING
Plan: Not started
Next: Phase 02 — Extract + Generate (parallel)

- **Milestone:** v1
- **Phase:** 3
- **Status:** Ready to plan
- **Progress:** Phase 1/7 complete · Plan 3/3 in last phase

```
[███░░░░░░░░░░░░░░░░░] 14% (1/7 phases)
```

## Performance Metrics

| Metric | Value |
|--------|-------|
| Phases planned | 7 |
| Phases complete | 1 |
| Requirements mapped | 75/75 |
| Orphaned requirements | 0 |
| Plans complete | 3 |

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
