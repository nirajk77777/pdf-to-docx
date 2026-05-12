---
phase: 04-llm-branch-anthropic-validate-parallel
verified: 2026-05-12T22:13:00Z
status: human_needed
score: 4/4 must-haves verified
overrides_applied: 0
human_verification:
  - test: "Run the opt-in live integration test with a real Anthropic API key"
    expected: "ANTHROPIC_API_KEY set → provider-anthropic.live.test.ts passes with source:llm, blocks.length >= 1, confidence 0.85"
    why_human: "Test is gated on ANTHROPIC_API_KEY env var; requires a real API key + network access; not run in CI by design (per CONTEXT §Test strategy)"
  - test: "Read src/llm/system-prompt.ts and confirm the three rule sentences read clearly and faithfully to a human reviewer"
    expected: "The three rules (exact-text, reading-order, artifact-skipping) are stated clearly and with the intended precision; no ambiguity in phrasing that could confuse a vision LLM"
    why_human: "Snapshot tests confirm substring presence; naturalness and LLM-readability cannot be verified programmatically"
---

# Phase 4: LLM Branch (Anthropic) + Validate Verification Report

**Phase Goal:** A single rasterized page can be sent to a vision LLM, returned as structured tool-use output, mapped to `PageContent`, and independently checked for hallucinations before being trusted.
**Verified:** 2026-05-12T22:13:00Z
**Status:** human_needed (2 human-only items; all automated checks VERIFIED)
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths (ROADMAP Phase 4 Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC#1 | `BaseChatModel` is the chat-model contract; no project-owned `LlmProvider` interface; `src/llm/` owns SYSTEM_PROMPT + LCD schema as SSOT; factory is a thin `new ChatAnthropic(...)` wrapper; errors propagate as LangChain's typed errors | VERIFIED | `grep -rn 'interface LlmProvider\|type LlmProvider' src/` → 0 matches. `provider-anthropic.ts` is 79 lines, wraps ChatAnthropic only, no try/catch error normalization. |
| SC#2 | `AnthropicProvider` factory returns `ChatAnthropic` bound to Zod-derived LCD JSON Schema (no `$ref`, no recursive types); single PNG → Zod-valid `Block[]` via `bindTools([tool]).invoke([HumanMessage])`; 429s via LangChain `maxRetries` exponential backoff configured at construction | VERIFIED | `src/llm/schema.ts`: `z.strictObject` variants with `z.toJSONSchema(LlmToolInput, { target:"draft-2020-12" })`. `provider-anthropic.ts` line 57-59: `bindTools([SUBMIT_PAGE_TOOL], { tool_choice:"submit_page" })`. `maxRetries: opts.maxRetries ?? 3` at line 47. Unit test asserts `bindTools` called with `tool_choice:"submit_page"` + `invoke` called exactly once. |
| SC#3 | System prompt enforces three rules verbatim: exact text (no paraphrasing/typo correction), natural reading order (finish column before next), skip page artifacts (page numbers, running headers/footers, watermarks) — captured as a single SSOT constant | VERIFIED | `src/llm/system-prompt.ts` lines 13–15 contain: "Reproduce exact text — no paraphrasing, no normalization, no typo correction.", "Emit blocks in natural reading order — finish one column before moving to the next.", "Skip page artifacts — page numbers, running headers, running footers, watermarks." System-prompt tests assert each substring. |
| SC#4 | `validatePage(rawText, pageContent)` runs token recall, ordered LCS ratio, numeric-token multiset equality, length ratio against configurable thresholds; empty rawText or PUA > 2% → skipped with "no validation baseline"; failures flag the page, never fail conversion | VERIFIED | `src/validate/validate-page.ts` implements all four metrics (lines 86–127), skip rules at lines 69–76, threshold defaults `minRecall:0.9`, `minLcs:0.7`, `lengthRatioRange:[0.7,1.3]` at lines 35–39. 31 tests across tokenize + validate-page pass. |

**Score:** 4/4 truths verified (automated)

---

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/llm/schema.ts` | Zod LCD SSOT — 7-variant discriminated union, LlmToolJsonSchema | VERIFIED | Exists, 59 lines. `z.discriminatedUnion("type", [...])` with 7 `z.strictObject` variants. `z.toJSONSchema(LlmToolInput, { target:"draft-2020-12" })` computed at module load. Flat `LlmCell` (no recursive `Block[]`). |
| `src/llm/system-prompt.ts` | SYSTEM_PROMPT — frozen const with three rules | VERIFIED | Exists, 17 lines. `as const` export. Contains all three rule sentences verbatim per plan. |
| `src/llm/map-to-page.ts` | `mapLlmBlocksToPageContent(blocks, pageNumber) → PageContent {source:'llm', confidence:0.85}` | VERIFIED | Exists, 82 lines. Exhaustive `switch (b.type)` over 7 variants with `assertNever` default. Kebab→camel translations: `page-break`→`pageBreak`, `horizontal-rule`→`horizontalRule`. Returns `{ source: "llm" as const, confidence: 0.85 }`. |
| `src/llm/provider-anthropic.ts` | `createAnthropicChatModel(opts)` + `convertPage(model, {pngBuffer, pageNumber})` | VERIFIED | Exists, 79 lines. Default model `claude-sonnet-4-6`, `maxRetries:3`, `clientOptions:{timeout:120_000}`, `temperature:0`. API key from `opts.apiKey ?? process.env.ANTHROPIC_API_KEY` else throws with "ANTHROPIC_API_KEY" in message. Typed base64 image content block (`source_type:"base64"`). |
| `src/llm/index.ts` | Barrel: exports createAnthropicChatModel, convertPage, SYSTEM_PROMPT, LlmToolInput, LlmBlock, LlmToolJsonSchema, mapLlmBlocksToPageContent | VERIFIED | Exists, 15 lines. Re-exports all expected symbols. Header JSDoc states "NOT re-exported from src/index.ts". |
| `src/llm/provider-anthropic.live.test.ts` | Opt-in live test gated on ANTHROPIC_API_KEY via describe.skipIf | VERIFIED | Exists. Line 15: `const SKIP = !process.env["ANTHROPIC_API_KEY"]`. Line 17: `describe.skipIf(SKIP)(...)`. Correctly skips in CI (1 skipped in test run). |
| `tests/fixtures/png/single-page.png` | Single-page PNG fixture ≤200 KB | VERIFIED | Exists. 18,015 bytes (18 KB, well under 200 KB). Synthetic PNG generated via `@napi-rs/canvas`. |
| `src/validate/tokenize.ts` | `tokens(s)`, `numericTokens(s)`, `normalize(s)` — pure helpers with Unicode regex | VERIFIED | Exists, 33 lines. Module-scope `WORD_RE = /[\p{L}\p{N}]+(?:['\p{L}\p{N}]+)*/gu`, `NUMERIC_RE = /-?\d[\d,]*(?:\.\d+)?%?/g`. NFKC + lowercase normalization. Thousand-comma strip on numerics. |
| `src/validate/validate-page.ts` | `validatePage` with 4 checks, skip rules, ValidationResult | VERIFIED | Exists, 252 lines. All four metrics implemented. LCS O(m·n) DP with two rolling `Int32Array` rows. `multisetEqual` via `Map<string,number>`. `pageContentToText` flattener handles recursive AST `TableCell.blocks`. |
| `src/validate/index.ts` | Barrel: validatePage, ValidateOptions, ValidationResult, tokens, numericTokens | VERIFIED | Exists, 11 lines. Re-exports all expected symbols. Header JSDoc states "NOT re-exported from src/index.ts". |

---

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| `src/llm/provider-anthropic.ts` | `src/llm/schema.ts` | `import { LlmToolInput, LlmToolJsonSchema }` | WIRED | Line 23: `from "./schema.js"` — verified |
| `src/llm/provider-anthropic.ts` | `src/llm/system-prompt.ts` | `import { SYSTEM_PROMPT }` | WIRED | Line 24: `from "./system-prompt.js"` — verified |
| `src/llm/provider-anthropic.ts` | `src/llm/map-to-page.ts` | `import { mapLlmBlocksToPageContent }` | WIRED | Line 22: `from "./map-to-page.js"` — called at line 77 |
| `src/llm/map-to-page.ts` | `src/ast/index.ts` | type-only `Block`, `PageContent` + value `assertNever` | WIRED | Lines 12–14: `from "../ast/index.js"` — `assertNever` used as default switch case |
| `src/validate/validate-page.ts` | `src/triage/pua.js` | `import { puaRatio }` | WIRED | Line 32: `from "../triage/pua.js"` — used at line 74 |
| `src/validate/validate-page.ts` | `src/validate/tokenize.ts` | `import { tokens, numericTokens }` | WIRED | Line 33: `from "./tokenize.js"` — used at lines 80–83 |
| `src/validate/validate-page.ts` | `src/ast/index.ts` | type-only `Block`, `PageContent` | WIRED | Line 31: `from "../ast/index.js"` |

---

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| `provider-anthropic.ts convertPage` | `ai.tool_calls[0].args` → `parsed.blocks` | LangChain `bound.invoke()` response | Mocked in unit tests; real LLM in opt-in live test | FLOWING (mock-verified; live test human-gated) |
| `validate-page.ts validatePage` | `rTok`, `lTok`, `rNum`, `lNum` | `tokens(rawText)`, `tokens(pageContentToText(pageContent))` | Pure functions over real input; 31 tests with non-trivial inputs | FLOWING |

---

### Behavioral Spot-Checks

| Behavior | Check | Result | Status |
|----------|-------|--------|--------|
| Full test suite (218 pass, 1 skip) | `pnpm test` | 218 passed, 1 skipped (live test) | PASS |
| TypeScript strict | `pnpm typecheck` | 0 errors | PASS |
| Lint | `pnpm lint` | 0 errors, 0 warnings (7 infos — auto-fixable style suggestions only; exit 0) | PASS |
| No public surface leak (llm/validate internal) | `grep 'src/llm\|src/validate' src/index.ts` | 0 matches (comment only) | PASS |
| No LlmProvider interface | `grep -rn 'interface LlmProvider\|type LlmProvider' src/` | 0 matches | PASS |
| No Gemini / Google imports | `grep -r '@langchain/google-genai\|@google/generative-ai\|@google/genai' src/ package.json` | 0 matches | PASS |
| Default model claude-sonnet-4-6 | `grep 'claude-sonnet-4-6' src/llm/provider-anthropic.ts` | 1 match | PASS |
| PNG fixture ≤200 KB | `wc -c tests/fixtures/png/single-page.png` | 18,015 bytes | PASS |
| source-blind validator | `grep -n 'pageContent\.source' src/validate/validate-page.ts` | 1 match — in JSDoc comment only, not in decision logic | PASS |
| No pdfjs/langchain coupling in validate | `grep -rE 'pdfjs-dist\|@langchain' src/validate/` | 0 matches | PASS |

---

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| LLM-01 (superseded) | 04-01 | No `LlmProvider` interface — superseded by ROADMAP SC#1 | SATISFIED (override) | Per CONTEXT §"Spec Lock vs ROADMAP": ROADMAP SC#1 explicitly supersedes. `grep -rn 'interface LlmProvider' src/` → 0. |
| LLM-02 | 04-01 | Three-rule SYSTEM_PROMPT SSOT | SATISFIED | `src/llm/system-prompt.ts` — 3 substring assertions pass in system-prompt.test.ts |
| LLM-03 | 04-01 | Zod-derived LCD JSON Schema, no `$ref`, `additionalProperties:false` | SATISFIED | `z.strictObject` + `z.toJSONSchema`; schema.test.ts introspection tests pass |
| LLM-04 | 04-01 | Zod-validate tool output before mapping; reject on malformed | SATISFIED | `LlmToolInput.parse(call.args)` in convertPage line 76; 3 reject-on-malformed test cases pass |
| LLM-05 | 04-01 | AnthropicProvider — factory + convertPage helper | SATISFIED | `createAnthropicChatModel` + `convertPage` in provider-anthropic.ts; 10 unit tests cover all behaviors |
| LLM-10 | 04-01 | One LLM call per page | SATISFIED | `provider-anthropic.test.ts`: `expect(mockInvoke).toHaveBeenCalledTimes(1)` passes |
| LLM-11 | 04-01 | LangChain built-in `maxRetries` backoff wired at construction | SATISFIED | `maxRetries: opts.maxRetries ?? 3` at construction; `clientOptions:{timeout:120_000}`; unit test asserts constructor args |
| VAL-01 | 04-02 | 4 faithfulness checks in one call | SATISFIED | validate-page.ts lines 86–127; happy-path + 4 individual-failure tests pass |
| VAL-02 | 04-02 | Empty/PUA skip rules | SATISFIED | Lines 69–76; 4 tests covering empty, whitespace-only, PUA>2%, PUA=2% (not skipped) |
| VAL-03 | 04-02 | Flag-don't-fail — never throws | SATISFIED | Defensive `?? []`/`?? ""` guards throughout; 4 fuzz tests pass (empty AST, 10k-word lorem, zero-run paragraph, all-numeric) |
| VAL-05 | 04-02 | Configurable thresholds | SATISFIED | `ValidateOptions` interface; 2 override tests flip `ok` on identical inputs |

---

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `src/llm/provider-anthropic.ts` | 40 | `process.env["ANTHROPIC_API_KEY"]` (bracket notation) | Info (Biome suggestion) | Auto-fixable; lint exits 0; production code correct |
| `src/llm/provider-anthropic.test.ts` | 28, 46, 48, 83, 88 | `process.env["ANTHROPIC_API_KEY"]` in test boilerplate | Info (Biome suggestion) | Auto-fixable; tests pass correctly |
| `src/llm/provider-anthropic.live.test.ts` | 15 | Same bracket-notation info | Info (Biome suggestion) | Auto-fixable |

No blockers. No stubs. No placeholder implementations. The 7 Biome "info" items are auto-fixable style suggestions (bracket → dot notation for `process.env`); lint exits with code 0.

---

### Human Verification Required

#### 1. Live Anthropic API Integration Test

**Test:** Export `ANTHROPIC_API_KEY=<your-key>` and run `pnpm test -- src/llm/provider-anthropic.live.test.ts`
**Expected:** The describe block runs (not skipped); `convertPage` returns `{ source: "llm", confidence: 0.85, blocks: [at least 1 block] }` for the synthetic PNG fixture; Zod parse succeeds.
**Why human:** Requires a real Anthropic API key with billing enabled. Non-deterministic (LLM response varies). Costs API credits. Intentionally opt-in per CONTEXT §"Test strategy" — NOT run in CI.

#### 2. System Prompt Clarity Review

**Test:** Read `src/llm/system-prompt.ts` in full.
**Expected:** The three rules are stated precisely and without ambiguity that could confuse a vision LLM. The framing (single-page context, "submit_page tool", block-type guidance) is natural and complete.
**Why human:** Substring tests confirm the required sentences are present, but naturalness, ordering effectiveness, and whether the prompt would cause a real LLM to emit well-formed blocks are qualitative judgments.

---

### Gaps Summary

No gaps blocking goal achievement. All four ROADMAP success criteria are verified by the merged codebase. The phase delivered exactly what was scoped:

- `src/llm/` (6 files): Zod LCD schema SSOT, three-rule SYSTEM_PROMPT, `ChatAnthropic` factory, `convertPage` helper, `LlmBlock → PageContent` mapper, internal barrel.
- `src/validate/` (5 files): Unicode tokenizer, `validatePage` with four faithfulness metrics, PUA/empty skip rules, threshold overrides, internal barrel.
- Test suite: 218 passing, 1 skipped (opt-in live test) out of 219 total — matches the expected count.
- Both modules are internal-only (not exported from `src/index.ts`) pending Phase 5 orchestration wiring.

The 2 human-verification items (live API test, prompt review) are expected at this phase — they require API access and qualitative judgment, not code changes.

---

_Verified: 2026-05-12T22:13:00Z_
_Verifier: Claude (gsd-verifier)_
