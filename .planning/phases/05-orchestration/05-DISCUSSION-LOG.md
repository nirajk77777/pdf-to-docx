# Phase 5 Discussion Log — Orchestration

**Date:** 2026-05-12
**Mode:** default (interactive)

---

## Areas Selected for Discussion

User selected all four proposed gray areas:
- RunReport shape & retry semantics
- Cost guard mechanics (ORCH-05)
- Page lifecycle & memory
- Double-pipeline diff sample + config-file layer

## Pivot — "Functionality first"

On the first batch of detailed sub-questions (RunReport richness, retry replace-policy, retry-trigger scope), user pushed back: *"we don't need all this reporting in v1 just focus on functionality first."* This collapsed several areas into a single direction: ship the minimum viable orchestrator, defer telemetry/calibration features.

Reframed remaining gray areas around scope-trimming, then locked the rest with single-question turns.

---

## Q&A

### Q1: Which Phase 5 features stay in v1?
**Options:**
- Keep: bounded LLM concurrency (ORCH-02)
- Keep: re-render-at-higher-DPI retry (ORCH-03)
- Keep: `--pages` subset (ORCH-06)
- Defer: `costBudgetUSD` guard + double-pipeline diff sample

**Selected:** Keep concurrency, keep retry, keep `--pages`. (Defer option not selected — reading as "yes defer them"; confirmed in Q4.)

### Q2: Retry policy
**Options:**
- Retry always replaces; still-flagged pages stay flagged (Recommended)
- Retry replaces only if validation passes; else keep first attempt
- Retry replaces only if validation passes; else fall back to deterministic AST

**Selected:** Retry always replaces; still-flagged pages stay flagged. Rationale: simplest, no comparison branch, no fallback path that contradicts triage routing.

### Q3: Retry trigger
**Options:**
- Validation failure only (Recommended)
- Validation failure OR Zod schema parse failure

**Selected:** Validation failure only. LLM errors (auth, schema, network) propagate as exceptions; LangChain already retries 429s.

### Q4: Confirm defer ORCH-05 + VAL-04 to Phase 7
**Options:**
- Yes, defer both to Phase 7 (Recommended)
- Defer only the double-pipeline diff; keep cost guard
- Keep both, minimal implementations

**Selected:** Defer both to Phase 7. Triggers cross-doc updates on ROADMAP.md + REQUIREMENTS.md.

### Q5: Page lifecycle / memory model
**Options:**
- Stream per-page: open → process → close (Recommended)
- Materialize all RawPages up front (Phase 3 pattern)
- Two-pass: rawText for triage only, then heavy work streamed

**Selected:** Stream per-page. Researcher must resolve the doc-stats sub-problem (heading-size consistency requires data from all pages before per-page processing) — three options laid out in CONTEXT.md "Pipeline shape — stream per-page" section; recommendation is option (c) two-pass with cached lightweight projections.

### Q6: Config-file layer (API-03)
**Options:**
- Defer config-file loading to Phase 6 (CLI) (Recommended)
- Implement now: `pdf-to-docx.config.json` in cwd

**Selected:** Defer to Phase 6. Phase 5 implements only `defaults < programmatic` deep merge.

---

## Claude's Discretion (not asked, locked by analysis)

- `RunReport` minimal shape: `{ pagesTotal, pagesDeterministic, pagesLlm, pagesFlagged[], pagesRetried[], totalDurationMs }`. No cost, no per-page records, no token counts.
- `ConvertOptions` field-nesting follows Phase 3 direction (nested `triage`/`deterministic`/`validate`/`llm` bags); flat surface explicitly avoided.
- `pino` stays out — keep the structural `Logger` interface from Phase 3.
- No project `LlmProvider` interface (Phase 4 lock).
- `src/llm/` and `src/validate/` stay internal; only `convert`, `ConvertOptions`, `RunReport`, `TriageDecision` get added to `src/index.ts` exports.
- `runDeterministic` recommendation: delete after `convert()` absorbs it; let `convert({ noLLM: true })` be the new no-LLM path. Final disposition left to researcher.

---

## Deferred Ideas

Captured in CONTEXT.md "Deferred Ideas" section. Highlights:
- ORCH-05 cost guard → Phase 7
- VAL-04 double-pipeline diff sample → Phase 7
- Config file → Phase 6
- CLI surface, OpenAI/Google providers, rich run report, `pino` → Phase 6
- Multi-`convert()` concurrency stress test → Phase 7 (QUAL-03)
