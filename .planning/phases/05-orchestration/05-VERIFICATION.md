---
phase: 05-orchestration
verified: 2026-05-13T00:59:00Z
status: passed
score: 8/8 must-haves verified
overrides_applied: 1
overrides:
  - must_have: "API-02 includes LlmProvider in public type exports"
    reason: "Phase 4 lock removed the project-level LlmProvider interface; LangChain.js BaseChatModel is the chat-model contract (CLAUDE.md, Phase 4 CONTEXT, Phase 5 CONTEXT line 146). REQUIREMENTS.md text is stale relative to that lock. BaseChatModel is consumed through opts.llm.chatModel (type imported from @langchain/core), so no project-defined provider interface is needed or exported."
    accepted_by: "Phase 4 + Phase 5 CONTEXT.md"
    accepted_at: "2026-05-12T00:00:00Z"
re_verification:
  previous_status: none
  previous_score: 0/0
  gaps_closed: []
  gaps_remaining: []
  regressions: []
---

# Phase 5: Orchestration — Verification Report

**Phase Goal:** Wire all prior-phase modules (extract, triage, deterministic, llm, validate, generate) behind a single public `convert(input, output, options) → Promise<RunReport>` entry — bounded LLM concurrency, one DPI-bump validation retry, `--pages` subset, Zod-validated options, stable public type exports, concurrent-`convert()`-safe (no module globals).

**Verified:** 2026-05-13T00:59:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (in-scope per CONTEXT.md; ORCH-05 + VAL-04 deferred to Phase 7)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | ORCH-01: `convert(input, output, options)` is the single internal pipeline entry; reads a PDF, writes a DOCX | VERIFIED | `src/convert.ts:48-176` defines `export async function convert(...)`; opens PDF, runs two-pass pipeline, writes DOCX via `writeFile(output, await generateDocx(ast))`; `src/convert/convert.test.ts` end-to-end on `deterministic-showcase.pdf` passes. |
| 2 | ORCH-02: Bounded LLM concurrency wraps the **full** per-page LLM attempt (render + convert + validate + retry) — not just the API call | VERIFIED | `src/convert.ts:110` `const limit = pLimit(opts.llm.concurrency)`; `src/convert.ts:142-149` wraps `processLlmPage(...)` (which itself contains render→convert→validate→retry render→retry convert→retry validate, `src/convert/pipeline.ts:38-72`) inside the limiter closure. `convert.mocked-llm.test.ts` strict-serialization assertion (`maxInflight ≤ 1` at `concurrency: 1`) passes. |
| 3 | ORCH-03: Exactly one DPI-bump retry on validation failure; replaces unconditionally; no second retry | VERIFIED | `src/convert/pipeline.ts:48-72`: returns after attempt-2 regardless of outcome; retry condition `if (v.ok) return` then re-render at `retryDpi`. Tests `pipeline.test.ts` cover success-first-try, retry-then-success, retry-then-still-fails (flag), and `convert.mocked-llm.test.ts` "retries exactly once" + "flags when retry also fails" with exactly 2 invokes assertion. |
| 4 | ORCH-04: `RunContext` threaded; zero module-level mutable state; per-call `pLimit`; safe for concurrent `convert()` calls | VERIFIED | `grep '^const limit = pLimit' src/convert.ts` → 0 hits (no module-level limiter). `pLimit(opts.llm.concurrency)` constructed inside the function (`src/convert.ts:110`). `RunContext` (`src/convert/run-context.ts:20-24`) is per-call literal, passed to `processLlmPage(ctx, …)`. Logger + signal carried on ctx only. |
| 5 | ORCH-06: `--pages 1-10,15,20-22` subset honored end-to-end; bad ranges throw `InvalidPageRangeError` | VERIFIED | `src/convert/page-range.ts` (strict: descending, overlap, out-of-range, non-integer all throw). `src/convert.ts:70-72` uses parser when `opts.pages` set. Tests in `page-range.test.ts` and `convert.test.ts` "respects --pages subset (1-2)" + "rejects out-of-range page spec" pass. |
| 6 | API-01: `convert` exported from `src/index.ts` as the primary library entry | VERIFIED | `src/index.ts:8` `export { convert } from "./convert.js"`. `pnpm publint` + `pnpm attw --pack` green per 05-03 SUMMARY (re-run on this snapshot: typecheck + tests green). |
| 7 | API-02: Public type exports `Block`, `TextRun`, `PageContent`, `DocumentAST`, `ConvertOptions`, `RunReport`, `TriageDecision` from `src/index.ts` (LlmProvider intentionally omitted — override above) | VERIFIED | `src/index.ts:6` `export * from "./ast/index.js"` (Block, TextRun, PageContent, DocumentAST); `src/index.ts:7` `export type { ConvertOptions, RunReport }`; `src/index.ts:11` `export type { TriageDecision }`. |
| 8 | API-03: `ConvertOptions` Zod-validated with deep merge (defaults < programmatic); config-file + CLI layers deferred to Phase 6 | VERIFIED | `src/convert/options.ts:90-103` `ConvertOptionsSchema`; `parseConvertOptions` (line 154) is the single trust boundary; `src/convert.ts:54` `const opts = parseConvertOptions(options)`. Sub-bag spread merge (triage/deterministic) + atomic replace for `lengthRatioRange` tuple (line 180). Tests in `options.test.ts` cover merge precedence. |

**Score:** 8/8 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/convert.ts` | Public orchestrator | VERIFIED | 176 lines; exports `convert`, `RunReport`, re-exports `ConvertOptions`. Two-pass streaming, per-call pLimit, AbortSignal wiring, try/finally on handle.close(). |
| `src/convert/pipeline.ts` | `processLlmPage` per-page LLM unit with DPI-bump retry | VERIFIED | 73 lines; exact retry semantics per CONTEXT lock; signal.throwIfAborted at three boundaries; noValidate honored. |
| `src/convert/options.ts` | Zod schema + parseConvertOptions + defaults | VERIFIED | 192 lines; duck-typed predicates for chatModel/logger/signal; stripUndefined helper; tuple replaced atomically. |
| `src/convert/page-range.ts` | Strict parser + `InvalidPageRangeError` | VERIFIED | 61 lines; typed-error pattern; preserves user order; rejects overlap/descending/out-of-range. |
| `src/convert/run-context.ts` | `RunContext` + `Logger` interfaces | VERIFIED | Plain readonly interfaces; no class; structural Logger contract. |
| `src/index.ts` | Barrel exports updated | VERIFIED | convert, ConvertOptions, RunReport, TriageDecision exported; triage/llm/validate stay internal. |
| `src/pipeline/run-deterministic.ts` | Deleted (absorbed by convert) | VERIFIED | `src/pipeline/` directory removed entirely. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| convert.ts | processLlmPage | limit(() => processLlmPage(ctx, handle, n, model)) | WIRED | src/convert.ts:144 inside limit closure. |
| convert.ts | parseConvertOptions | direct call at function entry | WIRED | src/convert.ts:54 — single trust boundary. |
| convert.ts | parsePageRange | gated on opts.pages | WIRED | src/convert.ts:70-72; throws InvalidPageRangeError propagates. |
| convert.ts | computeDocStatsFromFontSizes | Pass-1 projection then call | WIRED | src/convert.ts:75-83 — streaming-friendly stats path from Plan 02. |
| convert.ts | triagePage / buildPage / generateDocx | direct imports + calls | WIRED | src/convert.ts:89, 127, 162 — every prior-phase module composed. |
| convert.ts | createAnthropicChatModel | lazy: only if needsLlm | WIRED | src/convert.ts:104-107 — pure-noLLM runs never touch ANTHROPIC_API_KEY. |
| processLlmPage | convertPage(model, …, { signal }) | direct invoke with abort | WIRED | src/convert/pipeline.ts:42-46, 62-66; provider-anthropic.ts:54 accepts BaseChatModel + signal. |
| AbortSignal | limit.clearQueue + per-page throwIfAborted | listener + boundary checks | WIRED | src/convert.ts:111-114 (listener with finally cleanup); pipeline.ts:37,41,59,61. |
| src/index.ts | convert | export { convert } from "./convert.js" | WIRED | src/index.ts:8. |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| convert() RunReport | pagesDeterministic / pagesLlm / pagesFlagged / pagesRetried | Incremented inside Promise.all branches based on real triage decision + processLlmPage result | Yes | FLOWING — `convert.test.ts` asserts `pagesDeterministic === pagesTotal` on a real fixture; `convert.mocked-llm.test.ts` asserts pagesRetried/pagesFlagged populated under forced validation failure. |
| DOCX output | pageContents[] | Sparse-array-fill from real buildPage / processLlmPage results | Yes | FLOWING — `convert.test.ts` asserts DOCX buffer is non-empty (>0 bytes) after roundtrip. |
| ast.metadata | handle.extractDocumentMetadata() | pdfjs document info | Yes | FLOWING. |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Full test suite | `pnpm exec vitest run` | 253 passed, 2 skipped (live), 0 failed | PASS |
| Typecheck | `pnpm typecheck` | exit 0; clean (both src and tests configs) | PASS |
| Module-level limiter ban | `grep -c '^const limit = pLimit' src/convert.ts` | 0 | PASS |
| Per-call limiter present | `grep -c 'pLimit(opts.llm.concurrency)' src/convert.ts` | 1 (line 110) | PASS |
| Phase 3 harness gone | `test ! -d src/pipeline` | true | PASS |
| convert export present | `grep -c 'export { convert }' src/index.ts` | 1 | PASS |
| Type exports present | `grep -c 'ConvertOptions, RunReport' src/index.ts` | 1; TriageDecision separately | PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| ORCH-01 | 05-03 | Single internal pipeline entry → RunReport | SATISFIED | Truth #1 |
| ORCH-02 | 05-03 | Bounded LLM concurrency wraps full attempt incl. retries | SATISFIED | Truth #2 |
| ORCH-03 | 05-03 | One DPI-bump retry on validation failure | SATISFIED | Truth #3 |
| ORCH-04 | 05-01, 05-03 | RunContext threaded; no globals; concurrent-safe | SATISFIED | Truth #4 |
| ORCH-06 | 05-01, 05-03 | `--pages` subset | SATISFIED | Truth #5 |
| API-01 | 05-03 | convert exported from src/index.ts | SATISFIED | Truth #6 |
| API-02 | 05-03 | Stable public type exports (LlmProvider override) | SATISFIED (override) | Truth #7 + override entry |
| API-03 | 05-01, 05-03 | Zod-validated ConvertOptions + deep merge | SATISFIED | Truth #8 |

**Orphaned requirements:** None. REQUIREMENTS.md maps ORCH-05 and VAL-04 to Phase 7 (per CONTEXT.md cross-doc-updates note — see deferred items below).

### Deferred Items (addressed in later phases — per CONTEXT.md)

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | ORCH-05: `costBudgetUSD` guard | Phase 7 | CONTEXT.md lines 38, 210 ("Calibration/measurement feature; no v1 consumer until corpus run") |
| 2 | VAL-04: 5% double-pipeline diff sample | Phase 7 | CONTEXT.md lines 39, 211 ("Pure triage-calibration feature; no v1 consumer") |
| 3 | API-03 config-file + CLI merge layers | Phase 6 | CONTEXT.md line 37 ("config-file + CLI layers deferred to Phase 6") |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| (none) | — | — | — | Scanned src/convert.ts, src/convert/pipeline.ts, src/convert/options.ts, src/convert/page-range.ts, src/convert/run-context.ts, src/index.ts — no TODO/FIXME/placeholder/stub markers; no hardcoded empty returns; no console.log; no orphan props. |

### Human Verification Required

None. Phase 5 ships library code only (no CLI yet — Phase 6); the public surface is exercised by integration tests (deterministic-only end-to-end, mocked-LLM end-to-end, opt-in live test gated on `ANTHROPIC_API_KEY`). Phase 4 already provided human UAT for LLM behavior; Phase 5 strictly composes verified subsystems.

### Gaps Summary

No gaps. All 8 in-scope requirements (ORCH-01..04, ORCH-06, API-01..03) are satisfied with code-level evidence; the lone scope nuance is `LlmProvider` being intentionally omitted from API-02 per the Phase 4 lock that adopted LangChain `BaseChatModel` as the chat-model contract — recorded as an accepted override. The two roadmap-listed items not implemented this phase (ORCH-05 cost guard, VAL-04 double-pipeline diff) were explicitly deferred to Phase 7 in CONTEXT.md before plan-phase, and the API-03 config-file/CLI merge layers were explicitly deferred to Phase 6.

---

_Verified: 2026-05-13T00:59:00Z_
_Verifier: Claude (gsd-verifier)_
