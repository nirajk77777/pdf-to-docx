---
phase: 04-llm-branch-anthropic-validate-parallel
plan: 01
subsystem: src/llm
tags: [llm, anthropic, langchain, zod, schema, vision, tool-use]
requires:
  - src/ast (Block, PageContent, TextRun, TableCell, assertNever)
provides:
  - createAnthropicChatModel(opts) → ChatAnthropic (LLM-05, LLM-11)
  - convertPage(model, {pngBuffer, pageNumber}) → Promise<PageContent>
  - SYSTEM_PROMPT (three-rule SSOT constant, LLM-02)
  - LlmTextRun / LlmCell / LlmBlock / LlmToolInput / LlmToolJsonSchema (LLM-03, LLM-04)
  - mapLlmBlocksToPageContent(blocks, pageNumber) → PageContent (source:"llm", confidence:0.85)
affects:
  - package.json (added @langchain/anthropic@^1.3, @langchain/core@^1.1)
tech-stack:
  added:
    - "@langchain/anthropic@1.3.29"
    - "@langchain/core@1.1.46"
  patterns:
    - "Zod 4 discriminatedUnion('type', [...]) as LCD SSOT → z.toJSONSchema(target:'draft-2020-12') → .bindTools()"
    - "z.strictObject inside the discriminated union → JSON Schema additionalProperties:false + runtime reject on unknown keys"
    - "vi.mock('@langchain/anthropic') with a real class so `new ChatAnthropic(...)` is constructable"
    - "Internal barrel (NOT re-exported from src/index.ts); phase-aligned with src/triage/ precedent"
key-files:
  created:
    - src/llm/schema.ts
    - src/llm/schema.test.ts
    - src/llm/system-prompt.ts
    - src/llm/system-prompt.test.ts
    - src/llm/map-to-page.ts
    - src/llm/map-to-page.test.ts
    - src/llm/provider-anthropic.ts
    - src/llm/provider-anthropic.test.ts
    - src/llm/provider-anthropic.live.test.ts
    - src/llm/index.ts
    - src/llm/index.test.ts
    - tests/fixtures/png/single-page.png
    - tests/fixtures/png/MANIFEST.md
    - scripts/render-png-fixture.mjs
  modified:
    - package.json
    - pnpm-lock.yaml
decisions:
  - "Use z.strictObject (not z.object) inside the discriminated union so both runtime parse and emitted JSON Schema reject unknown keys (CONTEXT requires the reject-extra-field test; default z.object strips silently)."
  - "Pass timeout via clientOptions.timeout — ChatAnthropic's @langchain/anthropic@1.3.29 input schema has no top-level `timeout` field (verified against the .d.ts)."
  - "Use string-form tool_choice ('submit_page') per RESEARCH §Assumption A1; typed AnthropicToolChoice in @langchain/anthropic v1.3 explicitly permits `string`, so no typecheck fallback was needed."
  - "Fixture PNG generated synthetically via @napi-rs/canvas (18 KB) rather than re-rendered from a PDF — keeps the script standalone, avoids coupling the Phase 4 fixture to src/extract changes, well under the 200 KB live-test ceiling."
metrics:
  duration: "~25min"
  completed: 2026-05-12
---

# Phase 04 Plan 01: LLM branch (Anthropic) Summary

LangChain.js `ChatAnthropic` + `.bindTools()` is the entire LLM contract. A single PNG buffer + page number passes through `createAnthropicChatModel` → `convertPage` → forced `submit_page` tool-use → Zod-validated `LlmBlock[]` → AST `PageContent { source: "llm", confidence: 0.85 }`, with no project-owned `LlmProvider` interface anywhere.

## What landed

- **`src/llm/schema.ts` — LCD SSOT.** Zod 4 `discriminatedUnion("type", [...])` with seven `strictObject` variants (`heading | paragraph | list | table | image | page-break | horizontal-rule`); flat `LlmCell` (no recursive `Block[]`); `listStyle` enum matches AST `ListStyleSchema` verbatim so the mapper is 1:1. `z.toJSONSchema(LlmToolInput, { target: "draft-2020-12" })` is computed once at module load and contains no `$ref`; `additionalProperties:false` propagates everywhere from `strictObject`. (LLM-03, LLM-04.)
- **`src/llm/system-prompt.ts` — three-rule constant.** `SYSTEM_PROMPT` carries the exact-text / reading-order / artifact-skipping rules verbatim per ROADMAP Phase 4 SC#3 and CONTEXT §"System prompt (LLM-02)". (LLM-02.)
- **`src/llm/map-to-page.ts` — 1:1 mapper.** Exhaustive `switch (b.type)` over the LCD union with `assertNever` default; kebab→camel translation for `page-break`/`horizontal-rule`; flat LCD cells lift to single-paragraph AST `TableCell`s; image variant maps `alt → caption` with an empty `Uint8Array` placeholder (Phase 5 may re-render or omit); list `ordered` derived from `listStyle !== "bullet"`. Returns `PageContent { source: "llm", confidence: 0.85 }`.
- **`src/llm/provider-anthropic.ts` — thin factory + single-page helper.** `createAnthropicChatModel` resolves `opts.apiKey ?? process.env.ANTHROPIC_API_KEY` (friendly throw mentioning the env var name), constructs `new ChatAnthropic({ apiKey, model: "claude-sonnet-4-6", maxRetries: 3, clientOptions: { timeout: 120_000 }, temperature: 0 })`. `convertPage` calls `bindTools([SUBMIT_PAGE_TOOL], { tool_choice: "submit_page" })`, builds a typed base64-image `HumanMessage`, invokes the bound model **exactly once** (LLM-10), enforces `tool_calls[0].name === "submit_page"`, Zod-parses `args` (LLM-04), and maps. (LLM-05, LLM-11.)
- **`src/llm/index.ts` — internal barrel.** Mirrors the `src/triage/` pattern: header JSDoc states "NOT re-exported from src/index.ts; Phase 5 owns public surface"; one re-export per line; value/type split; `.js` extensions.
- **Tests — 38 in `src/llm/` (37 passing, 1 skipped live).** `schema.test.ts` (14): parse each of 7 variants + 3 rejects + tool-input parse + 3 JSON Schema introspection. `system-prompt.test.ts` (3): one substring assertion per rule. `map-to-page.test.ts` (10): per-variant happy paths + `source`/`confidence` + order preservation + bullet/decimal `ordered` flip + image alt→caption. `provider-anthropic.test.ts` (10): default-config introspection on `ChatAnthropic` constructor, model/maxRetries/timeoutMs overrides, env-var fallback, missing-key friendly throw, successful round-trip asserting `bindTools` args + `invoke` exactly-once + Zod-valid `PageContent`, missing-submit_page-call throw, malformed-args Zod throw. `provider-anthropic.live.test.ts` (1, `describe.skipIf(!ANTHROPIC_API_KEY)`): live round-trip against the PNG fixture. `index.test.ts` (1): barrel surface smoke test.
- **`tests/fixtures/png/single-page.png` + MANIFEST.** 400×300 synthetic PNG (18 KB) rendered via `@napi-rs/canvas` with five short lines of plain English. Regenerator at `scripts/render-png-fixture.mjs`.

## Final dependency versions

| Spec | Resolved (pnpm-lock.yaml) |
| ---- | ------------------------- |
| `@langchain/anthropic@^1.3` | `1.3.29` |
| `@langchain/core@^1.1` | `1.1.46` |

## tool_choice form used

**String form `tool_choice: "submit_page"`** worked first try — `AnthropicToolChoice` in `@langchain/anthropic@1.3.29` explicitly permits `string` (verified by reading `node_modules/@langchain/anthropic/dist/types.d.ts:type AnthropicToolChoice`). The typed-object fallback (`{ type: "tool", name: "submit_page" }`) was **not** needed; both `pnpm typecheck` and the unit test asserting `kwargs.tool_choice === "submit_page"` are clean.

## Live-test result

**Skipped** during this plan's execution — `ANTHROPIC_API_KEY` is intentionally unset in the worktree. The test is gated on `describe.skipIf(!process.env.ANTHROPIC_API_KEY)` per CONTEXT §"Test strategy" and is **not** part of per-PR CI.

## SYSTEM_PROMPT wording revisions

None. The prompt landed exactly as drafted in the plan body. The three rule sentences match the plan's verbatim-required substrings; the surrounding wrap text gives the model the framing it needs (single-page, smallest-block-type, submit_page tool name) without paraphrasing the rules.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking] `timeout` is not a top-level `ChatAnthropic` constructor field**
- **Found during:** Task 2 typecheck after first draft.
- **Issue:** The plan's `<action>` Step 1 listed `new ChatAnthropic({ ..., timeout: opts.timeoutMs ?? 120_000, ... })`. `ChatAnthropicInput` (verified via `node_modules/@langchain/anthropic/dist/chat_models.d.ts`) has no top-level `timeout` field; `tsc` rejected it.
- **Fix:** Pass through `clientOptions: { timeout: opts.timeoutMs ?? 120_000 }` instead (the LangChain.js + `@anthropic-ai/sdk` documented path for per-request timeout). The unit test "wires timeoutMs through clientOptions.timeout" asserts the resulting constructor argument shape, so the wiring is regression-protected.
- **Files modified:** `src/llm/provider-anthropic.ts`, `src/llm/provider-anthropic.test.ts`.
- **Commit:** `7bd7973`.

**2. [Rule 2 — Critical] Default `z.object` silently strips unknown fields**
- **Found during:** Task 1 first test run.
- **Issue:** The plan's `<behavior>` calls for a test asserting that an extra unknown field on `paragraph` is **rejected**, but Zod 4's default `z.object` strips unknown keys without throwing, so the test failed. The reject-on-extra behavior is also a correctness requirement on the JSON Schema side (OpenAI strict mode and CONTEXT §"Locked Decisions" both want `additionalProperties: false`).
- **Fix:** Switched all union members + inner objects (`items`, `rows.cells`, `LlmCell`) to `z.strictObject`. Side-benefit: `z.toJSONSchema` now emits `additionalProperties: false` everywhere automatically.
- **Files modified:** `src/llm/schema.ts`.
- **Commit:** `1494109`.

### Verification command-line difference

The plan's `<verify>` for Task 2 included `! grep -E 'image_url|claude-sonnet-4-5[^0-9]' src/llm/provider-anthropic.ts`. The provider file uses `claude-sonnet-4-6` (correct) and the typed `{ type: "image", source_type: "base64", ... }` image block (correct). Both negative greps return clean. No deviation; logged for reviewer eye.

## Verification results

- `pnpm test` — **187 passed, 1 skipped, 0 failed** (full repo suite; the 1 skip is the opt-in live LLM test).
- `pnpm typecheck` — clean (`tsc --noEmit` and `tsc -p tsconfig.test.json --noEmit`).
- `pnpm lint` — clean (`biome check .`).
- `grep -c '@langchain/google-genai\|@google/generative-ai' src/ package.json` → 0.
- `grep -rn 'interface LlmProvider\|type LlmProvider' src/` → 0 (ROADMAP SC#1 satisfied).
- `wc -c tests/fixtures/png/single-page.png` → `18015` (well under 200 KB ceiling).
- `grep -c '"@langchain/anthropic"' package.json` → 1; `"@langchain/core"` → 1.

## Goal-backward truth audit

| Truth | Verified by |
| ----- | ----------- |
| Single PNG buffer + page number → Zod-valid `PageContent { source:"llm", confidence:0.85 }` | `src/llm/provider-anthropic.test.ts` "forces submit_page tool_choice, invokes exactly once, returns Zod-valid PageContent" |
| `SYSTEM_PROMPT` is a single named const + three rules verbatim | `src/llm/system-prompt.test.ts` — 3 substring assertions |
| LCD JSON Schema is `discriminatedUnion('type')` with no `$ref`, `additionalProperties:false` | `src/llm/schema.test.ts` "contains no $ref" + "sets additionalProperties:false on objects" |
| `convertPage` binds `submit_page` with forced tool_choice and invokes exactly once | `provider-anthropic.test.ts` — `mockBindTools` called once with `tool_choice: "submit_page"`; `mockInvoke` called once (LLM-10) |
| `createAnthropicChatModel` wires `maxRetries` / `timeout` / `model` (LLM-11) | `provider-anthropic.test.ts` — defaults + each override asserted against the captured constructor argument |
| Missing-API-key throw mentions `ANTHROPIC_API_KEY` | `provider-anthropic.test.ts` — `toThrow(/ANTHROPIC_API_KEY/)` |
| `src/llm/` does not import `pdfjs-dist`, `@langchain/google-genai`, and defines no `LlmProvider` interface | `grep` audits above |

## Known Stubs

None. Phase 4 is internal-only (CONTEXT §"Plan decomposition"); the `src/llm/` module ships fully functional. The Image-block `data: new Uint8Array()` is an intentional documented placeholder, not a stub — vision LLMs do not return image bytes, and the AST contract requires the field. Phase 5 may re-render or drop the image block based on real-corpus behavior.

## Self-Check: PASSED

- `[ -f src/llm/schema.ts ]` FOUND
- `[ -f src/llm/system-prompt.ts ]` FOUND
- `[ -f src/llm/map-to-page.ts ]` FOUND
- `[ -f src/llm/provider-anthropic.ts ]` FOUND
- `[ -f src/llm/index.ts ]` FOUND
- `[ -f tests/fixtures/png/single-page.png ]` FOUND (18015 bytes)
- `[ -f tests/fixtures/png/MANIFEST.md ]` FOUND
- Commits in git log: `1494109` FOUND, `7bd7973` FOUND
