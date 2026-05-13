---
phase: 06-remaining-providers-cli
plan: 01
subsystem: llm
tags: [llm, openai, langchain, provider-factory, structured-output, strict-mode]
dependency-graph:
  requires:
    - "src/llm/provider-anthropic.ts (canonical factory template)"
    - "src/llm/schema.ts (LCD SSOT — untouched)"
    - "src/convert.ts lazy resolver (Phase 4 wiring)"
    - "src/convert/options.ts deep-merge (Phase 5)"
  provides:
    - "createOpenAIChatModel factory"
    - "SUBMIT_PAGE_TOOL_OPENAI strict-shaped tool constant"
    - "toOpenAIStrict pure JSON-Schema walker"
    - "ConvertOptions.llm.provider enum + opts.llm.openai sub-bag"
    - "RunReport.pages: PageDetail[] (per-page surface for renderer)"
    - "convertPage(model, input, config?, toolDef?) — additive 4th parameter"
  affects:
    - "src/convert.ts (lazy resolver branches on provider; threads toolDef)"
    - "src/convert/pipeline.ts (forwards toolDef; surfaces validation reasons)"
    - "src/llm/provider-anthropic.ts (exports SUBMIT_PAGE_TOOL; convertPage gains toolDef)"
    - "src/llm/index.ts (barrel widened)"
    - "src/convert/convert.mocked-llm.test.ts (provider-routing + pages-detail tests)"
tech-stack:
  added:
    - "@langchain/openai ^1.4.5 (dependencies)"
  patterns:
    - "Symmetric thin provider factory (mirrors createAnthropicChatModel line-for-line)"
    - "Pure JSON-Schema transform via JSON.parse(JSON.stringify(…)) deep clone (SSOT untouched)"
    - "Additive optional parameter on convertPage (path b from RESEARCH Q2) — backward-compatible 3-arg callers"
    - "Lazy provider resolution branches in convert() — no provider registry, no LlmProvider interface"
key-files:
  created:
    - "src/llm/to-openai-strict.ts"
    - "src/llm/to-openai-strict.test.ts"
    - "src/llm/provider-openai.ts"
    - "src/llm/provider-openai.test.ts"
    - "src/llm/provider-openai.live.test.ts"
  modified:
    - "src/llm/provider-anthropic.ts (export SUBMIT_PAGE_TOOL; convertPage gains toolDef param)"
    - "src/llm/index.ts (barrel widened with new OpenAI surface)"
    - "src/llm/index.test.ts (assertions over new exports)"
    - "src/convert.ts (provider-aware lazy resolver; PageDetail type; RunReport.pages)"
    - "src/convert/options.ts (LlmInput widened: provider, openai sub-bag; ParsedOptions widened)"
    - "src/convert/options.test.ts (provider/openai cases)"
    - "src/convert/pipeline.ts (toolDef forwarded; validationReasons surfaced)"
    - "src/convert/convert.mocked-llm.test.ts (OpenAI routing + pages-detail tests)"
    - "package.json (@langchain/openai added)"
    - "pnpm-lock.yaml"
decisions:
  - "Path (b) from RESEARCH Q2 — convertPage gains an optional 4th toolDef parameter with a default of SUBMIT_PAGE_TOOL. No constructor.name / _llmType sniffing; no second convertPage; no Pattern-A pre-binding wrapper inside the resolver. Pre-existing 3-arg callers (anthropic test suite) remain green by virtue of the default."
  - "RunReport.pages is an additive extension — existing aggregate fields (pagesTotal, pagesDeterministic, …) are preserved untouched so all Phase 4/5 tests stay green."
  - "Pipeline surfaces validationReasons (final-attempt reasons when flagged) so RunReport.pages can carry validation diagnostics without the renderer sniffing logger events."
metrics:
  duration: "~7 minutes"
  completed: "2026-05-13"
---

# Phase 06 Plan 01: OpenAI Provider + Strict-Mode Schema Transform Summary

LLM-06/LLM-08/LLM-09 shipped: `createOpenAIChatModel` factory mirroring the
Anthropic provider line-for-line, a pure `toOpenAIStrict` JSON-Schema walker
that shapes the SSOT for OpenAI strict-mode tool use without mutating the
Zod source, and the one-line widening of `convert()`'s lazy resolver so
callers can flip `opts.llm.provider: "anthropic" | "openai"`.

## What Changed

- **New module `src/llm/to-openai-strict.ts`** — pure deep-cloning walker
  that injects `additionalProperties: false` and fills `required` from
  `Object.keys(properties)` on every `type: "object"` node. SSOT
  byte-equality is asserted in tests; the Zod schema in `src/llm/schema.ts`
  is never touched.
- **New module `src/llm/provider-openai.ts`** — `createOpenAIChatModel(opts)`
  returns a `ChatOpenAI` bound to `OPENAI_API_KEY` (env or `opts.apiKey`)
  with documented defaults (`gpt-4o-mini`, `maxRetries: 3`, `timeout: 120_000`,
  `temperature: 0`). Missing key throws a friendly error containing the
  literal `OPENAI_API_KEY` token. Module-load constant
  `SUBMIT_PAGE_TOOL_OPENAI` pre-shapes `LlmToolJsonSchema` via
  `toOpenAIStrict` and sets `strict: true`; its description string is
  byte-equal to the Anthropic tool for prompt parity.
- **`src/llm/provider-anthropic.ts`** — `SUBMIT_PAGE_TOOL` is now exported
  (one-line change) so the OpenAI unit test can assert description parity.
  `convertPage` gains an optional 4th `toolDef` parameter that defaults to
  `SUBMIT_PAGE_TOOL`; the internal `bindTools([toolDef], …)` call uses the
  parameter. All existing 3-argument call sites are byte-identical at runtime.
- **`src/convert/options.ts`** — `LlmInput` Zod schema gains
  `provider: z.enum(["anthropic", "openai"]).optional()` and `openai:
  OpenAIInput` (shape-identical to `AnthropicInput`). `ParsedOptions["llm"]`
  widened to carry `provider` + `openai`; `parseConvertOptions` mirrors the
  Anthropic `stripUndefined` pattern.
- **`src/convert.ts`** — lazy resolver now produces both a `model` and an
  optional `toolDef` based on `opts.llm.chatModel` (override wins),
  `opts.llm.provider === "openai"` (OpenAI factory + `SUBMIT_PAGE_TOOL_OPENAI`),
  or default Anthropic. The per-page execution threads `toolDef` through
  `processLlmPage`. `RunReport` gains a typed `pages: PageDetail[]` array
  surfacing `pageNumber`, `strategy`, `confidence`, `flags`, `reasons` per
  page — populated from data the pipeline already computes (no new data
  collection).
- **`src/convert/pipeline.ts`** — `processLlmPage` accepts the optional
  `toolDef` and forwards it to both `convertPage` calls; the result now
  carries `validationReasons` (the final attempt's reasons when flagged,
  otherwise empty).
- **`src/llm/index.ts`** — barrel widened with `OpenAIOpts`,
  `createOpenAIChatModel`, `SUBMIT_PAGE_TOOL`, `SUBMIT_PAGE_TOOL_OPENAI`,
  `toOpenAIStrict`.
- **`package.json`** — `@langchain/openai ^1.4` added to `dependencies`.
  `@langchain/google-genai` is **not** installed (grep verified).

## Tasks (commits)

| Task | Name                                                      | Commit    | Files                                                                                                                  |
| ---- | --------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1.R  | Failing test for `toOpenAIStrict` (RED)                   | `cdb4a29` | `src/llm/to-openai-strict.test.ts`                                                                                     |
| 1.G  | Implement `toOpenAIStrict` (GREEN)                        | `de1a727` | `src/llm/to-openai-strict.ts`                                                                                          |
| 2.R  | Failing tests for OpenAI factory (RED)                    | `43cf970` | `src/llm/provider-openai.test.ts`, `src/llm/provider-openai.live.test.ts`, `package.json`, `pnpm-lock.yaml`            |
| 2.G  | Implement OpenAI factory + barrel + Anthropic re-export   | `812e716` | `src/llm/provider-openai.ts`, `src/llm/provider-anthropic.ts`, `src/llm/index.ts`                                      |
| 3.R  | Failing tests for provider routing + RunReport.pages (RED)| `c5eb75f` | `src/convert/options.test.ts`, `src/convert/convert.mocked-llm.test.ts`, `src/llm/index.test.ts`                       |
| 3.G  | Wire provider into convert + extend RunReport (GREEN)     | `56f4380` | `src/convert.ts`, `src/convert/options.ts`, `src/convert/pipeline.ts`, `src/llm/provider-anthropic.ts`                 |

## TDD Gate Compliance

All three tasks followed strict RED → GREEN ordering. Each `test(...)`
commit produced a failing run (confirmed via `pnpm vitest`); the matching
`feat(...)` commit turned the suite green. No REFACTOR commits were needed.

## Verification

- `pnpm vitest run` — **276 passed | 3 skipped (279)** across **38** files.
  The 3 skips are the opt-in live tests (Anthropic + OpenAI live + an
  install-matrix gate) which require API keys.
- `pnpm typecheck` — clean (both `tsconfig.json` and `tsconfig.test.json`).
- `pnpm build` — tsdown emits both ESM (`dist/index.js`) and CJS
  (`dist/index.cjs`) with `.d.ts` + `.d.cts`.
- `pnpm publint` — `All good!`
- `pnpm attw --pack` — `No problems found 🌟` across `node10`, `node16
  (CJS)`, `node16 (ESM)`, `bundler`.
- `grep -c '"@langchain/google-genai"' package.json` → `0` (forbidden dep
  not installed; CONTEXT lock honored).
- Two-provider export symmetry visual check:
  ```
  $ diff <(grep -E "^export" src/llm/provider-anthropic.ts | sort) \
         <(grep -E "^export" src/llm/provider-openai.ts | sort)
  ```
  Diff shows only the expected naming differences (`Anthropic` vs `OpenAI`,
  `SUBMIT_PAGE_TOOL` vs `SUBMIT_PAGE_TOOL_OPENAI`); no missing exports.

## Success Criteria Coverage

| ID | Criterion                                                                                                              | Status |
| -- | ---------------------------------------------------------------------------------------------------------------------- | ------ |
| LLM-06 | `createOpenAIChatModel` shipped; mocked unit tests green; opt-in live test in place                                | ✅      |
| LLM-08 | `ConvertOptions.llm.provider` enum supports `"anthropic" \| "openai"`; lazy resolver routes correctly             | ✅      |
| LLM-09 | `OPENAI_API_KEY` env-var resolution + `opts.apiKey` override; friendly auth error contains env-var name verbatim   | ✅      |
| —      | SSOT integrity — `LlmToolJsonSchema` byte-equal before/after `toOpenAIStrict(LlmToolJsonSchema)`                   | ✅ (asserted in test) |
| —      | No `@langchain/google-genai` in `package.json`                                                                     | ✅      |
| —      | Phase 5 orchestration unchanged — full mocked-LLM convert suite green                                              | ✅      |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocker] Pipeline result needs to surface validation reasons for RunReport.pages**

- **Found during:** Task 3, while implementing `PageDetail.reasons` extraction.
- **Issue:** The plan calls for `RunReport.pages[i].reasons` to surface
  validation reasons on flagged LLM pages, but `processLlmPage` previously
  returned only `{ pc, flagged, retried }` — the reasons string array was
  logged-only.
- **Fix:** Added `validationReasons: string[]` to `ProcessLlmPageResult`,
  populated from the final attempt's `validatePage(...).reasons` when
  `!v.ok` (otherwise empty). `convert.ts` uses it to populate
  `PageDetail.reasons` on flagged pages; deterministic pages and successful
  LLM pages use their triage reasons.
- **Files modified:** `src/convert/pipeline.ts`, `src/convert.ts`.
- **Commit:** `56f4380`.

No other deviations. The plan's acceptance criteria and behavior
specifications matched the implementation byte-for-byte.

## Known Stubs

None. All new code paths are wired end-to-end; no placeholders.

## Threat Flags

None. The threat surface introduced in this plan (`createOpenAIChatModel`
friendly throw, `toOpenAIStrict` SSOT non-mutation) is covered by the
plan's existing `<threat_model>` (T-06-01 through T-06-05). All
mitigations are in place:

- **T-06-01** — friendly error string contains only `OPENAI_API_KEY` (the
  env-var name), never the key value. Asserted by the `/OPENAI_API_KEY/`
  regex test in `provider-openai.test.ts`.
- **T-06-02** — `toOpenAIStrict` deep-clones via `JSON.parse(JSON.stringify(…))`;
  SSOT byte-equality asserted in `to-openai-strict.test.ts`.
- **T-06-03** — `LlmToolInput.parse(call.args)` Zod validation in
  `convertPage` is untouched.
- **T-06-04** — accepted; API key value is never logged.
- **T-06-05** — `grep -c '"@langchain/google-genai"' package.json` → `0`.

## Self-Check: PASSED

- File `src/llm/to-openai-strict.ts` exists.
- File `src/llm/to-openai-strict.test.ts` exists.
- File `src/llm/provider-openai.ts` exists.
- File `src/llm/provider-openai.test.ts` exists.
- File `src/llm/provider-openai.live.test.ts` exists.
- Commits `cdb4a29`, `de1a727`, `43cf970`, `812e716`, `c5eb75f`, `56f4380`
  all present in `git log`.
