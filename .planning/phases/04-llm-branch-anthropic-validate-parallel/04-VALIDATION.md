---
phase: 04
slug: llm-branch-anthropic-validate-parallel
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-05-12
---

# Phase 04 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Authoritative source: `04-RESEARCH.md` → "## Validation Architecture".

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest ^4.x (devDep from Phase 1) |
| **Config file** | `vitest.config.ts` (Phase 1 scaffold) |
| **Quick run command** | `pnpm test -- src/llm src/validate` |
| **Full suite command** | `pnpm test` |
| **Estimated runtime** | ~5–15 seconds (mocked LLM only; live opt-in test excluded) |

---

## Sampling Rate

- **After every task commit:** Run `pnpm test -- src/llm src/validate`
- **After every plan wave:** Run `pnpm test` (full suite)
- **Before `/gsd-verify-work`:** Full suite + `pnpm typecheck` + `pnpm lint` must be green
- **Max feedback latency:** ~15 seconds (mocked LLM; no network)
- **Live LLM test (`src/llm/provider-anthropic.live.test.ts`)** is opt-in, gated on `ANTHROPIC_API_KEY`. Run manually before merging the phase; NOT part of per-task or per-wave sampling.

---

## Per-Task Verification Map

> Wave/Task IDs to be filled by gsd-planner. Requirement→test mapping is final.

| Requirement | Behavior | Test Type | Automated Command | File Status |
|-------------|----------|-----------|-------------------|-------------|
| LLM-01 | `src/llm/index.ts` re-exports `createAnthropicChatModel`, `convertPage`, `LlmToolInput`, `SYSTEM_PROMPT` | unit (import smoke) | `pnpm test -- src/llm/index.test.ts` | ❌ Wave 0 |
| LLM-02 | `SYSTEM_PROMPT` contains the three rules verbatim | unit (snapshot) | `pnpm test -- src/llm/system-prompt.test.ts` | ❌ Wave 0 |
| LLM-03 | `z.toJSONSchema(LlmToolInput)` has no `$ref`, no `oneOf`, no `anyOf` recursion; `additionalProperties: false` on each object | unit | `pnpm test -- src/llm/schema.test.ts` | ❌ Wave 0 |
| LLM-04 | Zod parse rejects malformed tool args (extra fields, wrong `type` literal, missing required) | unit (≥3 cases) | `pnpm test -- src/llm/schema.test.ts` | ❌ Wave 0 |
| LLM-04 | `mapLlmBlocksToPageContent` maps each block variant correctly | unit (one per kind) | `pnpm test -- src/llm/map-to-page.test.ts` | ❌ Wave 0 |
| LLM-05 | `createAnthropicChatModel` returns `ChatAnthropic` with `model`, `maxRetries`, `timeout` set from opts; defaults to `claude-sonnet-4-6` | unit (introspection) | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| LLM-05 | `convertPage` calls `bindTools([submitPageTool], { tool_choice: "submit_page" })` and reads `tool_calls[0].args` | unit (mock `invoke`) | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| LLM-05 | Missing `ANTHROPIC_API_KEY` throws a typed friendly error before invoke | unit | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| LLM-05 | (Opt-in) live test: one PNG fixture → Zod-valid `LlmToolInput` with ≥1 block | integration | `ANTHROPIC_API_KEY=… pnpm test -- src/llm/provider-anthropic.live.test.ts` | ❌ Wave 0 |
| LLM-10 | One LLM call per `convertPage` invocation (mocked `invoke` called exactly once) | unit (mock) | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| LLM-11 | `maxRetries` configured at construction (smoke check — verify LangChain backoff not project-owned) | unit (introspection) | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| VAL-01 | `validatePage` runs token recall, ordered LCS ratio, numeric multiset equality, length ratio in one call | unit (clean input passes all) | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-01 | Each individual metric flags when threshold violated (4 separate cases) | unit | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-02 | Empty rawText → returns `skipped: "empty"`, `ok: true`, reason "no validation baseline" | unit | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-02 | PUA ratio > 2% rawText → returns `skipped: "pua"`, `ok: true` | unit | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-03 | Validator never throws on degenerate inputs (huge AST, mismatched encoding, all-numeric, CJK, mixed) | unit (light fuzz) | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-05 | Custom `minRecall` / `minLcs` / `lengthRatioRange` overrides change pass/fail behavior | unit | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| — (support) | `tokens()` + `numericTokens()` produce expected sequences for English / CJK / numbers-with-commas / percentages | unit | `pnpm test -- src/validate/tokenize.test.ts` | ❌ Wave 0 |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `pnpm add @langchain/anthropic@^1.3 @langchain/core@^1.1` (confirm version at install — research found CONTEXT pin of `^0.3.x` is stale)
- [ ] `src/llm/schema.ts` + `src/llm/schema.test.ts`
- [ ] `src/llm/system-prompt.ts` + `src/llm/system-prompt.test.ts`
- [ ] `src/llm/provider-anthropic.ts` + `src/llm/provider-anthropic.test.ts`
- [ ] `src/llm/map-to-page.ts` + `src/llm/map-to-page.test.ts`
- [ ] `src/llm/index.ts` (barrel) + `src/llm/index.test.ts`
- [ ] `src/llm/provider-anthropic.live.test.ts` (opt-in, gated on `ANTHROPIC_API_KEY`)
- [ ] `src/validate/tokenize.ts` + `src/validate/tokenize.test.ts`
- [ ] `src/validate/validate-page.ts` + `src/validate/validate-page.test.ts`
- [ ] `tests/fixtures/png/single-page.png` (single-page PNG fixture for live test)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Live API smoke against real Anthropic endpoint | LLM-05 | Costs money + requires API key; non-deterministic | Set `ANTHROPIC_API_KEY` in env, run `pnpm test -- src/llm/provider-anthropic.live.test.ts`. Confirm one block returned and Zod-valid. |
| System prompt phrasing reads cleanly to a human reviewer | LLM-02 | Snapshot test catches text drift but not naturalness | Read `src/llm/system-prompt.ts`; confirm the three rules are stated clearly and verbatim per CONTEXT.md decision. |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
