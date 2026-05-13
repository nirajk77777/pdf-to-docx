# Phase 4: LLM Branch (Anthropic) + Validate (parallel) — Research

**Researched:** 2026-05-12
**Domain:** Vision-LLM page extraction via LangChain.js `ChatAnthropic` + `.bindTools()` (Anthropic Claude Sonnet 4.x) and pure faithfulness validator (token recall, ordered LCS, numeric multiset, length ratio).
**Confidence:** HIGH on Anthropic API shape, vision content blocks, Zod 4 JSON Schema behavior, model selection; MEDIUM on the deferred tokenization/numeric-regex policy (proposed below with citations to ROUGE-L canonical practice — final wording is a planner-locks-it call).

---

## Summary

Phase 4 lands two independent pure modules in one wave: (1) `src/llm/` — Zod-derived LCD schema, three-rule system prompt, thin `ChatAnthropic` factory + `convertPage()` helper that takes a PNG buffer and returns a Zod-validated `PageContent` with `source:"llm"`; and (2) `src/validate/` — pure `validatePage(rawText, pageContent, options?)` running four metric checks with PUA/empty skip rules, flagging (never failing) the page. All wiring (concurrency, retries, end-to-end) is Phase 5.

The CONTEXT lock for this phase has already made the high-value decisions: LangChain.js `BaseChatModel` is the contract (no project-owned `LlmProvider`), `Gemini is dropped from v1` (relaxes the LCD schema), table cells are flat in the LCD (no nested `Block[]`), and a Zod 4 `discriminatedUnion("type", ...)` is the single source of truth for both runtime parse and `.bindTools()` JSON Schema. Two open API questions are resolved below from current (May 2026) docs; one outdated CONTEXT default (model id) is flagged.

**Primary recommendation:** ship the schema-and-prompt SSOT in `src/llm/schema.ts` + `src/llm/system-prompt.ts` exactly as CONTEXT specifies; default `model: "claude-sonnet-4-6"` (current Sonnet — see Pitfalls); use `bindTools(tools, { tool_choice: "submit_page" })` (string form) to force the named tool; use the typed `{type:"image", source_type:"base64", data, mimeType}` HumanMessage content block (the data-URL `image_url` form is the legacy OpenAI-style shape, not what LangChain.js docs prescribe for Anthropic in 2026); read tool args from `AIMessage.tool_calls[0].args` (already-parsed object, no JSON.parse); pin `@langchain/anthropic ^1.3` and `@langchain/core ^1.1` (CONTEXT's `^0.3.x` pin is stale — see Pitfalls). Validator: standard ROUGE-L-style ordered LCS + bag-of-tokens recall + numeric multiset, Unicode `\p{L}\p{N}` word-boundary tokenizer with NFKC + lowercase normalization, numeric regex `-?\d[\d,]*(?:\.\d+)?%?` with thousand-comma stripping before multiset compare.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **No project-owned `LlmProvider` interface.** `BaseChatModel` from `@langchain/core` is the caller-visible contract. (Supersedes REQUIREMENTS LLM-01; ROADMAP SC#1 wins.)
- **Gemini is dropped from v1.** Two providers: Anthropic (Phase 4) + OpenAI (Phase 6). `@langchain/google-genai` is NOT installed in this phase. (Cross-doc cleanup in ROADMAP/REQUIREMENTS/PROJECT/CLAUDE deferred to a follow-up `/gsd-quick` pass before Phase 6.)
- **LCD JSON Schema:** Zod 4 `discriminatedUnion("type", ...)` in `src/llm/schema.ts`. Variants: `heading | paragraph | list | table | image | page-break | horizontal-rule`. **Flat `LlmCell = { runs: TextRun[], colSpan?, rowSpan? }` — no nested `Block[]` inside cells in v1 LLM output.** Generate provider schema via `z.toJSONSchema(LlmTool, { target: "draft-2020-12" })`. With Gemini gone, `anyOf` is allowed; `$ref`/recursive structures are still avoided so the schema is OpenAI-strict-clean for Phase 6.
- **Schema canonical example** (verbatim in CONTEXT) is the planner's starting point — see CONTEXT §"Schema canonical example".
- **System prompt** is a single SSOT constant `SYSTEM_PROMPT` in `src/llm/system-prompt.ts` enforcing three rules verbatim: (1) exact text — no paraphrasing/normalization/typo correction, (2) natural reading order — finish one column before moving on, (3) skip page artifacts — page numbers, running headers/footers, watermarks. Exact wording is Claude's draft for planner; user reviews on execution.
- **Anthropic factory:** `createAnthropicChatModel(opts: { apiKey?, model?, maxRetries?, timeoutMs? }) → ChatAnthropic`. Defaults: `model: "claude-sonnet-4-5"` (**researcher updates to `claude-sonnet-4-6` — see Pitfalls**), `maxRetries: 3`, `timeoutMs: 120_000`. API key resolution: explicit `opts.apiKey` → `process.env.ANTHROPIC_API_KEY` → friendly throw pointing at the env var.
- **`convertPage(input: { pngBuffer: Buffer; pageNumber: number }) → Promise<PageContent>`** — single LLM call site. Builds the `HumanMessage`, invokes the bound model, Zod-validates `tool_calls[0].args`, maps to AST `PageContent` with `source:"llm"` and `confidence: 0.85`. No per-page concurrency / no retry-on-validation here (Phase 5).
- **No project-owned error normalization** in this phase. LangChain typed errors propagate as-is. (LLM-11 deferred to Phase 6.)
- **Validator surface:** `validatePage(rawText: string, pageContent: PageContent, options?: ValidateOptions) → ValidationResult`. Pure, immutable, never throws, never fails the conversion. `ValidationResult` shape locked in CONTEXT (`ok`, `skipped?: "empty"|"pua"`, `checks: { recall, lcs, numeric, length }`, `reasons: string[]`).
- **Skip rules (VAL-02):** `rawText.trim().length === 0` → `skipped:"empty"`; `puaRatio(rawText) > 0.02` → `skipped:"pua"`. Both: `ok:true`, `reasons:["no validation baseline: <reason>"]`, no checks computed.
- **Validator defaults:** `minRecall: 0.9`, `minLcs: 0.7`, `lengthRatioRange: [0.7, 1.3]` (per plan.md and CLAUDE.md). All exposed via `ValidateOptions` (VAL-05).
- **LLM-emitted PageContent:** `source: "llm"` (no provider tag), `confidence: 0.85` fixed for happy-path.
- **Plan decomposition: 2 plans, 1 wave (parallel, no shared files).**
  - `04-01-llm-anthropic-PLAN.md` — `src/llm/{schema, system-prompt, provider-anthropic, map-to-page}.ts`. Reqs: LLM-02, LLM-03, LLM-04, LLM-05, LLM-10. (LLM-01 superseded; LLM-11 deferred.)
  - `04-02-validate-PLAN.md` — `src/validate/{tokenize, validate-page, pua-ratio (or import)}.ts`. Reqs: VAL-01, VAL-02, VAL-03, VAL-05.
- **No Wave 2.** No internal `runLlmPage` harness this phase. Phase 5's `convert()` wires extract → triage → llm → validate → generate.
- **Test strategy:** `vi.mock('@langchain/anthropic')` for default unit/integration tests (no network). One opt-in live test gated by `process.env.ANTHROPIC_API_KEY` against a tiny single-page PNG fixture. No nock/msw, no three-provider smoke (Phase 6).
- **License:** MIT. **No AI co-author trailers in commits.**

### Claude's Discretion

- Validator tokenization regex + numeric regex + normalization rules — **DEFERRED FROM USER TO RESEARCHER**, locked below in this document before plan execution.
- PUA-ratio helper location: extract from `src/triage/pua.ts` to `src/util/pua-ratio.ts` shared by triage + validator, OR import directly from `src/triage/pua.ts`. Recommendation below.
- Exact SYSTEM_PROMPT wording (the three-rule enforcement) — Claude's draft; user reviews during execution.
- Whether `convertPage` is a method on a returned object or a standalone function taking the model. Recommendation: standalone `convertPage(model, input)` to keep the factory result a vanilla `ChatAnthropic` (per SC#1 "thin function around `new ChatAnthropic(...)`").
- LangChain dependency pins — CONTEXT says `^0.3.x` for `@langchain/anthropic` / `@langchain/core`. Researcher updates to `^1.3` / `^1.1` (current GA) — see Pitfalls.

### Deferred Ideas (OUT OF SCOPE)

- OpenAI + Google providers (Phase 6; Google removed entirely).
- Project-owned `LlmProvider` interface (superseded).
- Provider-specific 429 error-code normalization, LLM-11 (Phase 6).
- Re-render-at-higher-DPI retry on validation failure (Phase 5).
- Bounded LLM concurrency via `p-limit` (Phase 5).
- Internal `runLlmPage` single-page harness (explicitly not this phase).
- Cost guard / `costBudgetUSD` (Phase 5).
- Recursive-block table cells in LLM output (flat in v1).
- OMML equation rendering (project-wide v1 non-goal).
- CLI surface (Phase 6).
- 5% double-pipeline diff sample, VAL-04 (Phase 5).
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| LLM-01 | (Superseded by ROADMAP SC#1) `LlmProvider` interface | No interface created; `BaseChatModel` is the contract. See Architecture §"No interface module". |
| LLM-02 | System prompt: 3 verbatim rules | `SYSTEM_PROMPT` constant in `src/llm/system-prompt.ts`. See §"System Prompt Design". |
| LLM-03 | Force structured output via tool-use; LCD JSON Schema from Zod 4, no `$ref`/recursive | `z.toJSONSchema(LlmTool, { target: "draft-2020-12" })` from Zod 4 discriminated union with flat `LlmCell`. See §"LCD Schema Construction". |
| LLM-04 | Zod-validate tool output before mapping | `Tool.parse(aiMessage.tool_calls[0].args)` then per-variant translator in `map-to-page.ts`. See §"Tool-Call Read Path". |
| LLM-05 | `AnthropicProvider` (Claude vision + forced tool-use) | Thin factory `createAnthropicChatModel`; uses `bindTools(tools, { tool_choice: "submit_page" })`. See §"Anthropic Factory Construction". |
| LLM-10 | One LLM call per page (no batching) | `convertPage` is one-page-in, one-call-out. No batching path exists. |
| LLM-11 | Provider-shared 429 backoff + normalization | `maxRetries: 3` on `ChatAnthropic` exercises LangChain's built-in exponential backoff for 429s. Cross-provider normalization deferred to Phase 6 (CONTEXT). |
| VAL-01 | 4 checks: token recall, ordered LCS, numeric multiset, length ratio | Metrics defined in §"Validator Metrics". |
| VAL-02 | Skip on empty raw text OR PUA > 2% | `validatePage` returns `skipped:"empty"\|"pua"`; `ok:true`. See §"Validator Skip Rules". |
| VAL-03 | Flagged pages do NOT fail the conversion | Validator returns a result; never throws; caller (Phase 5) decides re-render/flag. |
| VAL-05 | Thresholds exposed as options | `ValidateOptions { minRecall?, minLcs?, lengthRatioRange? }`. |
</phase_requirements>

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Vision page → structured AST | LLM provider (`ChatAnthropic`) | `src/llm/` (schema + prompt + map) | LangChain owns the API call + retries; project owns the prompt and schema as SSOT. |
| Structured-output enforcement | Anthropic tool-use (`tool_choice`) | Zod runtime parse | Provider guarantees shape via forced tool; Zod parse defends against schema drift. |
| Faithfulness validation | `src/validate/` (pure) | — | Pure function over text + AST; no I/O, no network. |
| Rasterization → PNG bytes | `src/extract/` (Phase 2, existing) | — | `RawPage.rasterize(dpi)` already exists; LLM branch consumes the Buffer. |
| `rawText` baseline for validator | `src/extract/` (`getRawText(n)`, existing) | — | `pdf.getRawText(n)` from Phase 2 EXT-04 is the validator's reference text. |
| Orchestration / retry / concurrency | Phase 5 | — | Explicitly out of scope this phase. |

---

## Standard Stack

### Core (already in `package.json`)

| Library | Current Version | Pin Recommendation | Purpose | Why Standard |
|---------|-----------------|-------------------|---------|--------------|
| `@langchain/anthropic` | **1.3.29** (verified npm 2026-05-12) | `^1.3.0` | `ChatAnthropic` chat model | LangChain.js Anthropic integration. **NEW**: CONTEXT's `^0.3.x` pin reflects pre-1.0 ecosystem; LangChain.js shipped 1.0 in late 2025. [VERIFIED: npm registry] |
| `@langchain/core` | **1.1.46** (verified npm 2026-05-12) | `^1.1.0` | `BaseChatModel`, `HumanMessage` | Peer of `@langchain/anthropic`. [VERIFIED: npm registry] |
| `zod` | 4.4.3 (already installed) | `^4.4.0` | Schema SSOT, `z.toJSONSchema` | Already in project deps. Zod 4 `z.toJSONSchema` default-emits `additionalProperties: false` on `z.object` — matches OpenAI strict requirements for Phase 6. [VERIFIED: zod.dev/json-schema, GitHub colinhacks/zod#4123] |

### Supporting (test/dev only)

| Library | Version | Purpose | When |
|---------|---------|---------|------|
| `vitest` | already in devDeps | Test framework, `vi.mock('@langchain/anthropic')` | Unit + mock-integration tests |
| `pino` | NOT yet a project dep | Structured logging per-page | **NOT required this phase** — the validator and LLM branch are pure; logging is Phase 5 orchestration. Leave out. |

### NOT Installed (explicit)

| Library | Why Not |
|---------|---------|
| `@langchain/google-genai` | Gemini dropped from v1 per CONTEXT. |
| `@anthropic-ai/sdk` (direct) | LangChain wraps it; do not depend directly. |
| `p-limit` | Phase 5 concern. |

### Installation

```bash
pnpm add @langchain/anthropic@^1.3 @langchain/core@^1.1
```

(Already on `zod@^4.4.0`.)

### Version Verification (2026-05-12)

```bash
$ npm view @langchain/anthropic version
1.3.29
$ npm view @langchain/core version
1.1.46
$ npm view zod version
4.4.3
```

[VERIFIED: npm view CLI, 2026-05-12]

---

## Architecture Patterns

### System Architecture Diagram

```
                Phase 5 (out of scope) wires this together
                            │
                            ▼
   ┌──────────────────────────────────────────────────────┐
   │                                                      │
   │   PNG Buffer  (from src/extract/RawPage.rasterize)   │
   │       │                                              │
   │       ▼                                              │
   │  ┌────────────────────────────┐                      │
   │  │  src/llm/                  │                      │
   │  │   ├─ schema.ts (Zod LCD)   │   bindTools          │
   │  │   ├─ system-prompt.ts      │ ─────────┐           │
   │  │   ├─ provider-anthropic.ts │          ▼           │
   │  │   │   createAnthropicChat… │     ChatAnthropic    │
   │  │   │   convertPage(model,…) │    (LangChain.js)    │
   │  │   └─ map-to-page.ts        │          │           │
   │  │                            │   .invoke([Human-    │
   │  │                            │    Message(image+    │
   │  │                            │    text)])           │
   │  │                            │          │           │
   │  │                            │          ▼           │
   │  │                            │   AIMessage.tool_    │
   │  │                            │   calls[0].args      │
   │  │                            │          │           │
   │  │                            │     Zod parse        │
   │  │                            │          │           │
   │  │                            │   map LlmBlock →     │
   │  │                            │   AST Block          │
   │  │                            │          │           │
   │  └────────────────────────────┘          ▼           │
   │                              PageContent {source:    │
   │                              "llm", confidence:0.85} │
   │                                                      │
   │   ────────────────────  parallel  ──────────────     │
   │                                                      │
   │   rawText (from src/extract/PdfHandle.getRawText)    │
   │   PageContent (from EITHER pipeline branch)          │
   │       │                                              │
   │       ▼                                              │
   │  ┌────────────────────────────┐                      │
   │  │  src/validate/             │                      │
   │  │   ├─ tokenize.ts           │                      │
   │  │   │   tokens()             │                      │
   │  │   │   numericTokens()      │                      │
   │  │   ├─ pua-ratio.ts (or      │                      │
   │  │   │   import from triage)  │                      │
   │  │   └─ validate-page.ts      │                      │
   │  │       validatePage(…)      │                      │
   │  │       │                    │                      │
   │  │       ▼                    │                      │
   │  │   ValidationResult {ok,    │                      │
   │  │     skipped?, checks,      │                      │
   │  │     reasons}               │                      │
   │  └────────────────────────────┘                      │
   │                                                      │
   └──────────────────────────────────────────────────────┘
```

### Recommended Project Structure

```
src/
├── llm/
│   ├── index.ts             # re-exports public surface (internal until Phase 5)
│   ├── schema.ts            # Zod LCD: LlmTextRun, LlmCell, LlmBlock, LlmTool
│   ├── system-prompt.ts     # SYSTEM_PROMPT constant
│   ├── provider-anthropic.ts# createAnthropicChatModel + convertPage
│   └── map-to-page.ts       # mapLlmBlocksToPageContent
├── validate/
│   ├── index.ts             # re-exports validatePage + types
│   ├── tokenize.ts          # tokens, numericTokens, normalize
│   └── validate-page.ts     # validatePage + ValidationResult type
└── util/
    └── pua-ratio.ts         # (optional move — see "PUA helper location")
```

### Pattern 1: Zod-Derived LCD Schema → `.bindTools`

**What:** Define `LlmTool` once in Zod; derive JSON Schema for the provider call.

```typescript
// src/llm/schema.ts
import { z } from "zod";

export const LlmTextRun = z.object({
  text: z.string(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  href: z.string().url().optional(),
});

export const LlmCell = z.object({
  runs: z.array(LlmTextRun),
  colSpan: z.number().int().positive().optional(),
  rowSpan: z.number().int().positive().optional(),
});

export const LlmBlock = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), level: z.number().int().min(1).max(6), runs: z.array(LlmTextRun) }),
  z.object({ type: z.literal("paragraph"), runs: z.array(LlmTextRun), alignment: z.enum(["left","center","right"]).optional() }),
  z.object({ type: z.literal("list"), listStyle: z.enum(["bullet","decimal","lower-alpha","lower-roman","upper-roman"]), items: z.array(z.object({ runs: z.array(LlmTextRun) })) }),
  z.object({ type: z.literal("table"), rows: z.array(z.object({ cells: z.array(LlmCell) })) }),
  z.object({ type: z.literal("image"), alt: z.string().optional() }),
  z.object({ type: z.literal("page-break") }),
  z.object({ type: z.literal("horizontal-rule") }),
]);

export const LlmToolInput = z.object({ blocks: z.array(LlmBlock) });
export type LlmToolInput = z.infer<typeof LlmToolInput>;

// JSON Schema for .bindTools — generated once at module load.
export const LlmToolJsonSchema = z.toJSONSchema(LlmToolInput, { target: "draft-2020-12" });
```

[CITED: zod.dev/json-schema, verified 2026-05-12 — Zod 4 default-emits `additionalProperties: false` on `z.object`]

### Pattern 2: `ChatAnthropic` Vision Call with Forced Tool Use

**What:** Build the `HumanMessage` with typed image content + tiny per-page text, bind the tool with forced `tool_choice`, invoke, validate, map.

```typescript
// src/llm/provider-anthropic.ts (sketch)
import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { LlmToolInput, LlmToolJsonSchema } from "./schema.js";
import { SYSTEM_PROMPT } from "./system-prompt.js";
import { mapLlmBlocksToPageContent } from "./map-to-page.js";

export interface AnthropicOpts {
  apiKey?: string;
  model?: string;
  maxRetries?: number;
  timeoutMs?: number;
}

export function createAnthropicChatModel(opts: AnthropicOpts = {}): ChatAnthropic {
  const apiKey = opts.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("Anthropic API key missing: set ANTHROPIC_API_KEY or pass opts.apiKey");
  }
  return new ChatAnthropic({
    apiKey,
    model: opts.model ?? "claude-sonnet-4-6",   // current Sonnet — see Pitfalls
    maxRetries: opts.maxRetries ?? 3,
    // timeout (in ms) — LangChain.js exposes `timeout` on the constructor:
    ...(opts.timeoutMs != null ? { timeout: opts.timeoutMs } : { timeout: 120_000 }),
    temperature: 0,
  });
}

const TOOL = {
  name: "submit_page",
  description: "Emit the page content as a structured list of blocks in natural reading order.",
  schema: LlmToolJsonSchema,   // JSON Schema, not the Zod schema
};

export async function convertPage(
  model: ChatAnthropic,
  input: { pngBuffer: Buffer; pageNumber: number },
): Promise<PageContent> {
  const bound = model.bindTools([TOOL], { tool_choice: "submit_page" });
  const message = new HumanMessage({
    content: [
      {
        type: "image",
        source_type: "base64",
        mimeType: "image/png",
        data: input.pngBuffer.toString("base64"),
      },
      { type: "text", text: `Extract the content of page ${input.pageNumber}.` },
    ],
  });
  const ai = await bound.invoke([new SystemMessage(SYSTEM_PROMPT), message]);
  const call = ai.tool_calls?.[0];
  if (!call || call.name !== "submit_page") {
    throw new Error(`LLM did not call submit_page (got: ${call?.name ?? "none"})`);
  }
  const parsed = LlmToolInput.parse(call.args);   // throws Zod error if shape drifts
  return mapLlmBlocksToPageContent(parsed.blocks, input.pageNumber);
}
```

**Key verified facts:**
- `.bindTools(tools, { tool_choice: "submit_page" })` — **string form forces the named tool** in LangChain.js. [CITED: js.langchain.com/docs/how_to/tool_choice/]
- Vision content shape: `{type:"image", source_type:"base64", data, mimeType}` is the current LangChain.js `HumanMessage` content block for an inline base64 image. The `{type:"image_url", image_url:{url:"data:..."}}` form is the legacy OpenAI-style shape — works through some LangChain versions but the documented Anthropic path uses the typed `image` block. [CITED: docs.langchain.com/oss/javascript/langchain/messages]
- `ai.tool_calls[0].args` is a **parsed object** (not a JSON string). No `JSON.parse` needed. [CITED: docs.langchain.com/oss/javascript/langchain/overview]
- `maxRetries` enables LangChain's built-in exponential backoff (handles 429s + transient 5xx). Default delay starts ~1s with multiplier ~2. [CITED: docs.langchain.com chat model reference]

### Pattern 3: Validator Metrics

```typescript
// src/validate/tokenize.ts
const WORD_RE = /[\p{L}\p{N}]+(?:['\p{L}\p{N}]+)*/gu;
const NUMERIC_RE = /-?\d[\d,]*(?:\.\d+)?%?/g;

export function normalize(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

export function tokens(s: string): string[] {
  return normalize(s).match(WORD_RE) ?? [];
}

export function numericTokens(s: string): string[] {
  return (s.match(NUMERIC_RE) ?? []).map((t) => t.replace(/,/g, ""));
}
```

```typescript
// src/validate/validate-page.ts (sketch)
import { puaRatio } from "../triage/pua.js";  // or "../util/pua-ratio.js" if extracted
import { tokens, numericTokens } from "./tokenize.js";

export interface ValidateOptions {
  minRecall?: number;
  minLcs?: number;
  lengthRatioRange?: [number, number];
}

export interface ValidationResult {
  ok: boolean;
  skipped?: "empty" | "pua";
  checks: {
    recall:  { value: number;  threshold: number;  pass: boolean };
    lcs:     { value: number;  threshold: number;  pass: boolean };
    numeric: { value: boolean; pass: boolean };
    length:  { ratio: number;  range: [number, number]; pass: boolean };
  };
  reasons: string[];
}

export function validatePage(
  rawText: string,
  pageContent: PageContent,
  options: ValidateOptions = {},
): ValidationResult {
  const minRecall = options.minRecall ?? 0.9;
  const minLcs = options.minLcs ?? 0.7;
  const [lo, hi] = options.lengthRatioRange ?? [0.7, 1.3];

  if (rawText.trim().length === 0) {
    return skipResult("empty");
  }
  if (puaRatio(rawText) > 0.02) {
    return skipResult("pua");
  }

  const llmText = pageContentToText(pageContent);
  const rTok = tokens(rawText);
  const lTok = tokens(llmText);
  const rNum = numericTokens(rawText);
  const lNum = numericTokens(llmText);

  // token recall: |rTok ∩ lTokSet| / |rTok|
  const lSet = new Set(lTok);
  const inter = rTok.filter((t) => lSet.has(t)).length;
  const recall = rTok.length === 0 ? 1 : inter / rTok.length;

  // ordered LCS ratio: |LCS(rTok, lTok)| / |rTok|   (ROUGE-L-style recall)
  const lcsLen = lcsLength(rTok, lTok);
  const lcs = rTok.length === 0 ? 1 : lcsLen / rTok.length;

  // numeric multiset equality (after thousand-comma strip)
  const numericPass = multisetEqual(rNum, lNum);

  // length ratio in [lo, hi]  (using llmText.length / rawText.length on UTF-16 code units)
  const ratio = rawText.length === 0 ? 1 : llmText.length / rawText.length;

  const reasons: string[] = [];
  if (recall < minRecall) reasons.push(`recall ${recall.toFixed(2)} < ${minRecall}`);
  if (lcs < minLcs)       reasons.push(`lcs ${lcs.toFixed(2)} < ${minLcs}`);
  if (!numericPass)        reasons.push("numeric multiset mismatch");
  if (ratio < lo || ratio > hi) reasons.push(`length ratio ${ratio.toFixed(2)} outside [${lo}, ${hi}]`);

  return {
    ok: reasons.length === 0,
    checks: {
      recall:  { value: recall, threshold: minRecall, pass: recall >= minRecall },
      lcs:     { value: lcs,    threshold: minLcs,    pass: lcs >= minLcs },
      numeric: { value: numericPass, pass: numericPass },
      length:  { ratio, range: [lo, hi], pass: ratio >= lo && ratio <= hi },
    },
    reasons,
  };
}
```

(LCS is the standard O(m·n) DP table — see Code Examples below.)

### Anti-Patterns to Avoid

- **Hand-rolling Anthropic SDK calls** — use `ChatAnthropic`; LangChain `maxRetries` + exponential backoff is the SC#2 contract.
- **Stuffing the system prompt with examples** — the three rules are imperative; few-shot examples bloat tokens and risk distracting the model.
- **Branching on `pageContent.source` in the validator** — validator must be source-blind so it works for deterministic pages too (Phase 5 may call it on deterministic-emitted pages with low confidence).
- **Validator that throws on schema oddities** — VAL-03 requires flag-don't-fail.
- **Inlining the LCD JSON Schema** — derive from Zod; otherwise the two will drift and Zod parse will reject valid tool calls.
- **Catching LangChain errors and re-throwing as project-typed errors** — SC#1 forbids project-owned error normalization in this phase.
- **Pre-installing `@langchain/google-genai`** — Gemini is dropped; do not let an import sneak in.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Forced JSON output from LLM | Regex-extracting JSON from a free-form response | `bindTools([tool], { tool_choice: "submit_page" })` | Provider-enforced shape; LangChain returns parsed `tool_calls[0].args`. |
| 429 retry / exponential backoff | Custom retry loop | `new ChatAnthropic({ maxRetries: 3 })` | LangChain ships built-in jittered exponential backoff. |
| Image base64 encoding for the API | `fetch`-and-encode plumbing | `pngBuffer.toString("base64")` + typed content block | One-liner; LangChain handles the rest. |
| AST parsing | Hand-rolled validator | `Tool.parse(args)` (Zod 4) | Single SSOT, runtime-validates with rich error messages. |
| JSON Schema generation | Hand-writing JSON Schema | `z.toJSONSchema(schema, { target: "draft-2020-12" })` | Stays in sync with Zod; defaults `additionalProperties: false`. |
| LCS computation | Custom optimized C extension | Plain O(m·n) DP TypeScript | Pages are O(hundreds) of tokens; DP is fine. |
| Unicode tokenization | Manual codepoint walking | `\p{L}\p{N}` regex with `/u` flag | Built into V8; covers all scripts. |
| PUA detection | Re-implement | Reuse `puaRatio` from `src/triage/pua.ts` | Already tested in Phase 3. |

**Key insight:** Phase 4 is a glue layer over `ChatAnthropic` + `Zod`. Almost every primitive is "use the library." The only thing the project actually writes is the schema shape, the prompt wording, and the validator metric math.

---

## Common Pitfalls

### Pitfall 1: Stale `@langchain/anthropic ^0.3.x` pin in CONTEXT
**What goes wrong:** Installing `@langchain/anthropic@^0.3` pulls a pre-1.0 release from late 2024 / early 2025; the `bindTools` second-arg shape, `tool_calls[0].args` typing, and `HumanMessage` vision content shape have all evolved.
**Why it happens:** CONTEXT was written referencing pre-1.0 docs.
**How to avoid:** Pin `@langchain/anthropic ^1.3.0` (1.3.29 current 2026-05-12) and `@langchain/core ^1.1.0` (1.1.46 current). Pre-1.0 syntax may still work but is not the verified path in this research.
**Warning signs:** TypeScript errors on `bindTools(tools, { tool_choice: ... })` signature; `tool_calls` not present on `AIMessage`; `HumanMessage` content typing rejects `{type:"image", ...}`.

### Pitfall 2: Stale default model id `claude-sonnet-4-5`
**What goes wrong:** CONTEXT defaults `model: "claude-sonnet-4-5"`. As of 2026-05-12, Anthropic's current Sonnet is **`claude-sonnet-4-6`**; Sonnet 4.5 is now in the "Legacy models" section. Sonnet 4.5 still works (legacy support) but Sonnet 4.6 is the recommended GA Sonnet for new code.
**Why it happens:** Model lineup advanced after CONTEXT was written.
**How to avoid:** Default to `"claude-sonnet-4-6"`. Document in plan that the `model` option is user-overridable so callers can pin to a dated snapshot (`claude-sonnet-4-5-20250929`) if reproducibility matters.
**Warning signs:** None at runtime (legacy works), but unnecessary cost / older capabilities.
**Verified from:** [CITED: platform.claude.com/docs/en/about-claude/models — 2026-05-12 fetch]

### Pitfall 3: Vision content-block format ambiguity
**What goes wrong:** Two formats exist — the legacy "OpenAI-style" `{type:"image_url", image_url:{url:"data:image/png;base64,..."}}` and the current typed `{type:"image", source_type:"base64", data, mimeType}`. Using the wrong one for `@langchain/anthropic@^1.3` may silently degrade (text-only pass) or error.
**Why it happens:** Doc evolution; OpenAI compatibility shims confuse the picture.
**How to avoid:** Use the **typed** form `{ type:"image", source_type:"base64", data, mimeType }` as documented in `docs.langchain.com/oss/javascript/langchain/messages` (2026-05-12 fetch).
**Warning signs:** AI ignores the image and answers about the user-text only.

### Pitfall 4: `discriminatedUnion` → `anyOf` in `z.toJSONSchema`
**What goes wrong:** Zod 4's `z.toJSONSchema` emits `anyOf` for `discriminatedUnion` (with the discriminator). Anthropic accepts this. OpenAI strict has historically struggled with discriminated `anyOf` at the schema root — known issue [CITED: github.com/openai/openai-node#995].
**Why it happens:** OpenAI strict requires explicit discriminators; `anyOf` with a `const` discriminator field is accepted in newer versions but older clients may reject.
**How to avoid for Phase 4:** Not a phase-4 problem (Anthropic only). For Phase 6, plan to either (a) wrap the union in an outer `z.object({ blocks: z.array(LlmBlock) })` (already done — that's the `LlmToolInput` shape), which puts the `anyOf` under a property, not at root, OR (b) use `openai-zod-to-json-schema` with `openaiStrictMode: true` for the OpenAI provider.
**Warning signs:** Phase 6 OpenAI provider returns `400` "schema not strict-compliant."

### Pitfall 5: `tool_choice` ignored on retry
**What goes wrong:** If the bound model is invoked but the model returns text instead of a tool call, `tool_calls[0]` is `undefined`.
**Why it happens:** Rare with `tool_choice` forcing a specific name, but possible at the boundary of model capability or with bad images.
**How to avoid:** `convertPage` throws a project-specific error when no tool call is returned. Phase 5's retry-on-validation-failure loop catches this case in `runLlmPage`. For Phase 4 confidence, the unit test covers the "missing tool call" branch.
**Warning signs:** Errors surfacing from the Zod parse on `undefined.args`.

### Pitfall 6: Validator length-ratio on UTF-16 code units vs codepoints
**What goes wrong:** `s.length` in JS counts UTF-16 code units, not codepoints; surrogate-pair-heavy text (emoji, CJK supplementary plane) overstates length.
**Why it happens:** JavaScript string semantics.
**How to avoid:** For the length ratio, `s.length` is fine — both `rawText` and `llmText` use the same encoding, so the ratio is invariant. Just document the choice.
**Warning signs:** Suspicious length-ratio failures on PDF with heavy CJK content.

### Pitfall 7: PUA helper duplication
**What goes wrong:** Re-implementing `puaRatio` in `src/validate/` will eventually drift from `src/triage/pua.ts`.
**Why it happens:** Convenience.
**How to avoid:** Import `puaRatio` directly from `../triage/pua.js` (it has no triage-specific dependencies — pure string function). Optional follow-up refactor to move it to `src/util/pua-ratio.ts` once a third consumer appears; not worth doing for two consumers.
**Recommendation:** **Import from `../triage/pua.js` — do NOT move.** Triage owns it; one-line import.

### Pitfall 8: SystemMessage vs system parameter on `ChatAnthropic`
**What goes wrong:** `ChatAnthropic` accepts both `new SystemMessage(...)` as the first message AND a constructor-time `system` config. Mixing them or using neither causes the three-rule prompt to be skipped.
**Why it happens:** Two valid paths.
**How to avoid:** Use `[new SystemMessage(SYSTEM_PROMPT), new HumanMessage({content: [...]})]` (clearest, version-stable across LangChain versions). Snapshot-test that `SYSTEM_PROMPT` exists.

---

## Code Examples

### LCS length (O(m·n) DP, integer table)

```typescript
// src/validate/validate-page.ts
function lcsLength(a: string[], b: string[]): number {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;
  // Rolling row to keep memory O(n).
  let prev = new Int32Array(n + 1);
  let curr = new Int32Array(n + 1);
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      curr[j] = a[i - 1] === b[j - 1]
        ? prev[j - 1] + 1
        : Math.max(prev[j], curr[j - 1]);
    }
    [prev, curr] = [curr, prev];
    curr.fill(0);
  }
  return prev[n];
}
```

### Numeric multiset equality (after thousand-comma strip)

```typescript
function multisetEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const counts = new Map<string, number>();
  for (const x of a) counts.set(x, (counts.get(x) ?? 0) + 1);
  for (const x of b) {
    const c = counts.get(x);
    if (!c) return false;
    if (c === 1) counts.delete(x); else counts.set(x, c - 1);
  }
  return counts.size === 0;
}
```

### `pageContentToText` for validator input

```typescript
// Flatten an AST PageContent into a single string for validation purposes.
// Reads ALL runs in natural order; ignores image/page-break/horizontal-rule (no text).
function pageContentToText(pc: PageContent): string {
  const out: string[] = [];
  for (const block of pc.blocks) {
    switch (block.type) {
      case "heading":
      case "paragraph":
        out.push(block.runs.map((r) => r.text).join(""));
        break;
      case "list":
        for (const item of block.items) {
          out.push(item.runs.map((r) => r.text).join(""));
        }
        break;
      case "table":
        for (const row of block.rows) {
          for (const cell of row.cells) {
            for (const inner of cell.blocks) {
              if (inner.type === "paragraph" || inner.type === "heading") {
                out.push(inner.runs.map((r) => r.text).join(""));
              }
            }
          }
        }
        break;
      // image / pageBreak / horizontalRule: skip
    }
  }
  return out.join("\n");
}
```

### Mock-based unit test for `convertPage`

```typescript
// src/llm/provider-anthropic.test.ts (sketch)
import { vi, describe, it, expect } from "vitest";

vi.mock("@langchain/anthropic", () => {
  return {
    ChatAnthropic: vi.fn().mockImplementation(() => ({
      bindTools: vi.fn().mockReturnThis(),
      invoke: vi.fn().mockResolvedValue({
        tool_calls: [{
          name: "submit_page",
          args: { blocks: [{ type: "paragraph", runs: [{ text: "Hello world" }] }] },
        }],
      }),
    })),
  };
});

it("converts a PNG buffer into a PageContent", async () => {
  const { createAnthropicChatModel, convertPage } = await import("./provider-anthropic.js");
  const model = createAnthropicChatModel({ apiKey: "test" });
  const pc = await convertPage(model, { pngBuffer: Buffer.from("x"), pageNumber: 1 });
  expect(pc.pageNumber).toBe(1);
  expect(pc.source).toBe("llm");
  expect(pc.confidence).toBe(0.85);
  expect(pc.blocks[0].type).toBe("paragraph");
});
```

---

## Validator Tokenization Policy (DEFERRED-FROM-USER, NOW LOCKED)

### Token regex

```
WORD_RE = /[\p{L}\p{N}]+(?:['\p{L}\p{N}]+)*/gu
```

- `\p{L}` covers all letters (Latin, CJK, Cyrillic, Greek, Arabic, etc.) [VERIFIED: TC39 RegExp Unicode property escapes spec]
- `\p{N}` covers all digits and number-like glyphs
- Trailing-apostrophe-word optional group handles `don't`, `O'Brien`
- `/u` flag mandatory for property escapes
- Periods, commas, parens, dashes, em-dashes, quotation marks, colons, semicolons — all split tokens

### Normalization rules

1. `s.normalize("NFKC")` — canonical decomposition + compatibility (collapses fullwidth/halfwidth, smart quotes vs ASCII, ligatures `ﬁ` → `fi`).
2. `.toLowerCase()` — case-fold for recall comparison only. Numeric tokens are extracted from the original (unlowered) string because case doesn't affect digits.

### Numeric token regex

```
NUMERIC_RE = /-?\d[\d,]*(?:\.\d+)?%?/g
```

Captures: `42`, `-3.14`, `1,234`, `1,234.56`, `99%`, `-12.5%`.
**Normalization before multiset compare:** strip thousand-comma separators (`1,234` → `1234`). Trailing `%` is preserved as part of the token (so `50%` ≠ `50`).
**Out of scope for v1:** scientific notation (`1.5e10`), currency-symbol attachment (`$50`), comma-decimal locales. These are surfaced as Open Questions and revisited in Phase 7 if quality numbers warrant.

### Citations & prior art

- **ROUGE-L** uses LCS / reference-length as recall; this is exactly the proposed `lcs.value` metric. [CITED: ACL ROUGE paper / Galileo blog 2024]
- **Token recall** (set intersection over reference tokens) is the standard hallucination-detection primitive used in QA-faithfulness benchmarks (NQ-Open, TriviaQA evaluation). [CITED: openreview.net/pdf/6e36e6ecbe04ac41b08bdb225a947bda56a47410]
- **Marker (pdf → markdown)** is "low hallucination risk because it only passes equation blocks through an LLM forward pass" — no published per-page faithfulness validator. Our validator therefore is closer in spirit to RAG-faithfulness checks than to layout extractors. [CITED: marker-pdf PyPI 0.1.3]
- **No off-the-shelf TypeScript ROUGE-L library** is the de-facto standard for our use case; the LCS DP above is canonical.

### Confidence

**MEDIUM** — the regex is the well-trodden Unicode-aware path; the numeric normalization rules are pragmatic decisions, not a citable spec. The plan should land them as constants in `src/validate/tokenize.ts` with the in-code citation pointing at this RESEARCH.md section. Phase 7 corpus runs may need to recalibrate (the plan should note this).

---

## State of the Art

| Old Approach | Current Approach (2026-05-12) | When Changed | Impact |
|--------------|-------------------------------|--------------|--------|
| Direct `@anthropic-ai/sdk` calls | LangChain `ChatAnthropic` + `BaseChatModel` contract | Project decision (CONTEXT) | One Provider abstraction across Anthropic/OpenAI (Gemini dropped). |
| `@langchain/anthropic ^0.3` (CONTEXT) | `@langchain/anthropic ^1.3` (npm 2026-05-12) | LangChain.js 1.0 GA late 2025 | Updated `bindTools`/`tool_calls` API, stable typing. |
| `claude-sonnet-4-5-20250929` (CONTEXT default) | `claude-sonnet-4-6` (current Sonnet) | Anthropic Sonnet 4.6 GA early 2026 | Better extraction quality at same price tier. |
| `{type:"image_url", image_url:{url:"data:..."}}` | `{type:"image", source_type:"base64", data, mimeType}` | LangChain.js 1.0 message-content typing | Typed content blocks are the documented Anthropic path. |
| `oneOf`/`anyOf`-free schema (Gemini constraint) | Discriminated `anyOf` allowed (Gemini dropped) | This phase, CONTEXT | `discriminatedUnion("type", ...)` works as-is. |
| `zod-to-json-schema` external package | Native `z.toJSONSchema()` in Zod 4 | Zod v4 release | One less dependency; built-in `additionalProperties: false` by default. |

**Deprecated/outdated:**
- `@google/generative-ai` — project-wide forbidden (CLAUDE.md "What NOT to Use").
- `@anthropic-ai/sdk` direct usage — not forbidden, just not chosen.

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `tool_choice: "submit_page"` (string form) is the current LangChain.js signature for forcing a named tool | Pattern 2 | Verified via [js.langchain.com/docs/how_to/tool_choice](https://js.langchain.com/docs/how_to/tool_choice/) WebSearch result; if outdated, fall back to `tool_choice: { type: "tool", name: "submit_page" }` (Anthropic raw shape). Detect at unit-test time. |
| A2 | `claude-sonnet-4-6` is vision-capable | Anthropic Factory | LOW — the model lineup page explicitly says "All current Claude models support text and image input". [VERIFIED] |
| A3 | LangChain's built-in `maxRetries` covers 429s with exponential backoff | LLM-11 deferral | If wrong, Phase 5 owns the retry wrapper anyway. Verified at integration-mock-test time by counting `invoke` calls on simulated 429. |
| A4 | Length ratio computed on UTF-16 `.length` is stable across both sides | Pitfall 6 | LOW — both sides are JS strings; same encoding. |
| A5 | Importing `puaRatio` from `src/triage/pua.ts` is acyclic | PUA helper location | Verified: `pua.ts` has zero project imports. Import is safe. |

**If this table grew:** these are deliberate scoping choices, not hidden assumptions. Discuss-phase confirmation not required.

---

## Open Questions

1. **`@langchain/anthropic` major-version jump (0.3 → 1.3).** CONTEXT pinned `^0.3.x`. RESEARCH recommends `^1.3.x`. The planner should call out this version change in the plan and the user should confirm at execution time. The two API surfaces differ enough (especially `tool_calls` typing) that picking one matters.
   - **Recommendation:** Pin `^1.3.0`. Document the bump.

2. **Anthropic strict tool use (`strict: true`).** Anthropic announced strict tool use [CITED: platform.claude.com/docs/en/agents-and-tools/tool-use/strict-tool-use] that guarantees schema conformance. Does LangChain.js `.bindTools()` forward a `strict: true` flag? If yes, adding it is free quality.
   - **Recommendation:** Try it. If LangChain doesn't forward it, no harm done. Plan adds a TODO to revisit when LangChain.js exposes it.

3. **`SYSTEM_PROMPT` exact wording.** Three rules verbatim — Claude drafts during plan execution, user reviews. Not a research question, but flagged here so the planner schedules a review checkpoint.

4. **Live integration test fixture.** A single tiny PNG fixture (≤1 page, ~50 KB) under `tests/fixtures/png/` for the opt-in `process.env.ANTHROPIC_API_KEY` test. Source: render one page of an existing license-clean PDF fixture once and commit the PNG. Plan calls this out.

5. **Validator on deterministic pages.** Phase 5 will likely call `validatePage` on deterministic pages too (for the 5% double-pipeline sample). Validator should work for both sources; nothing in Phase 4's design prevents this.

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All | ✓ (per CLAUDE.md project floor) | `>=22.12` | None — engine floor enforced. |
| `pnpm` | install | ✓ | 9.15 (per `packageManager` field) | None. |
| `ANTHROPIC_API_KEY` | Opt-in live test only | Optional | n/a | Live test `test.skip(...)`s when missing. Mock-based tests cover everything else. |
| `@napi-rs/canvas` | Phase 2 rasterization (not Phase 4 directly) | ✓ (already in deps) | `^1.0` | n/a |
| Internet | Phase 4 plan execution does NOT require internet at run-time (mocks). | n/a | n/a | n/a |

**No blocking missing dependencies.** Live test is the only conditional path.

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | `vitest@^4.x` (already in devDeps) |
| Config file | `vitest.config.ts` (Phase 1 scaffold) |
| Quick run command | `pnpm test -- src/llm src/validate` |
| Full suite command | `pnpm test` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| LLM-02 | `SYSTEM_PROMPT` contains the three rules verbatim | unit (snapshot) | `pnpm test -- src/llm/system-prompt.test.ts` | ❌ Wave 0 |
| LLM-03 | `z.toJSONSchema(LlmToolInput)` produces a schema with no `$ref` and `additionalProperties: false` on objects | unit | `pnpm test -- src/llm/schema.test.ts` | ❌ Wave 0 |
| LLM-04 | Zod parse rejects malformed tool args (extra fields, wrong type literal) | unit | `pnpm test -- src/llm/schema.test.ts` | ❌ Wave 0 |
| LLM-04 | `mapLlmBlocksToPageContent` maps each variant correctly | unit | `pnpm test -- src/llm/map-to-page.test.ts` | ❌ Wave 0 |
| LLM-05 | `createAnthropicChatModel` returns a `ChatAnthropic` with `maxRetries`, `timeout`, `model` set from opts | unit (constructor introspection) | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| LLM-05 | `convertPage` calls `bindTools` with `{ tool_choice: "submit_page" }` and reads from `tool_calls[0].args` | unit (mock) | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| LLM-05 | Missing `ANTHROPIC_API_KEY` throws a friendly error | unit | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| LLM-05 | (Opt-in) live test: one PNG fixture → valid Zod parse + ≥1 block | integration | `ANTHROPIC_API_KEY=... pnpm test -- src/llm/provider-anthropic.live.test.ts` | ❌ Wave 0 |
| LLM-10 | One LLM call per page invocation (mock `invoke` called exactly once) | unit (mock) | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| LLM-11 | `maxRetries` configured at construction (smoke check) | unit (introspection) | `pnpm test -- src/llm/provider-anthropic.test.ts` | ❌ Wave 0 |
| VAL-01 | Recall, LCS, numeric, length checks all run on a clean input | unit | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-01 | Each individual metric fails when threshold violated | unit (4 cases) | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-02 | Empty rawText → `skipped: "empty"`, `ok: true` | unit | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-02 | PUA > 2% rawText → `skipped: "pua"`, `ok: true` | unit | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-03 | Validator never throws on degenerate inputs (huge AST, mismatched encoding, etc.) | unit (fuzz-light) | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| VAL-05 | Custom `minRecall`/`minLcs`/`lengthRatioRange` change pass/fail behavior | unit | `pnpm test -- src/validate/validate-page.test.ts` | ❌ Wave 0 |
| — | `tokens()` + `numericTokens()` produce expected sequences for known inputs (English, CJK, numbers w/ commas) | unit | `pnpm test -- src/validate/tokenize.test.ts` | ❌ Wave 0 |

### Sampling Rate

- **Per task commit:** `pnpm test -- src/llm src/validate` (~ few seconds)
- **Per wave merge:** `pnpm test` (full suite green)
- **Phase gate:** Full suite + `pnpm typecheck` + `pnpm lint` green before `/gsd-verify-work`. Opt-in live test executed manually (with key) before merging Phase 4.

### Wave 0 Gaps

- [ ] `src/llm/schema.ts` + `src/llm/schema.test.ts`
- [ ] `src/llm/system-prompt.ts` + `src/llm/system-prompt.test.ts`
- [ ] `src/llm/provider-anthropic.ts` + `src/llm/provider-anthropic.test.ts`
- [ ] `src/llm/map-to-page.ts` + `src/llm/map-to-page.test.ts`
- [ ] `src/llm/provider-anthropic.live.test.ts` (opt-in; gated on `ANTHROPIC_API_KEY`)
- [ ] `src/validate/tokenize.ts` + `src/validate/tokenize.test.ts`
- [ ] `src/validate/validate-page.ts` + `src/validate/validate-page.test.ts`
- [ ] `tests/fixtures/png/single-page.png` (single-page PNG for live test)
- [ ] Install: `pnpm add @langchain/anthropic@^1.3 @langchain/core@^1.1`

---

## Project Constraints (from CLAUDE.md)

- **Node `>=22.12`** — engines field already set in Phase 1.
- **TypeScript `^5.7`** — already in devDeps.
- **MIT license** — no AI co-author trailers in commits.
- **No agents / chains / RAG / LlamaIndex** — `BaseChatModel` + `.bindTools()` ONLY. Phase 4 stays under that line.
- **No `@google/generative-ai`** — Gemini removed entirely from v1.
- **No `pdf-parse`** — use existing `pdfjs.getTextContent()` via `pdf.getRawText(n)` (already in Phase 2).
- **LSP-first navigation** — when renaming or changing the `convertPage` signature later, use `findReferences`.
- **GSD workflow enforcement** — Phase 4 plan execution must go through `/gsd-execute-phase`.
- **Faithfulness defaults** `minRecall ≥ 0.9`, length ratio `[0.7, 1.3]` — encoded in `ValidateOptions` defaults.

---

## Sources

### Primary (HIGH confidence)
- [Anthropic Models overview](https://platform.claude.com/docs/en/about-claude/models) — current Sonnet is `claude-sonnet-4-6`; Sonnet 4.5 is legacy; all current Claude models support vision. (Fetched 2026-05-12)
- [Anthropic Tool Use](https://platform.claude.com/docs/en/build-with-claude/tool-use) — `tool_choice: { type:"tool", name:"..." }`, `strict: true` for schema conformance. (Fetched 2026-05-12)
- [LangChain.js Messages docs](https://docs.langchain.com/oss/javascript/langchain/messages) — exact `HumanMessage` content shape for base64 image: `{ type:"image", source_type:"base64", data, mimeType }`. (Fetched 2026-05-12)
- [LangChain.js overview](https://docs.langchain.com/oss/javascript/langchain/overview) — `bindTools([tool])`, `.tool_calls[0].args` is parsed object. (Fetched 2026-05-12)
- [LangChain.js tool_choice how-to](https://js.langchain.com/docs/how_to/tool_choice/) — `bindTools(tools, { tool_choice: "ToolName" })` string form forces named tool. (WebSearch 2026-05-12)
- [Zod v4 JSON Schema docs](https://zod.dev/json-schema) — `z.toJSONSchema(schema, { target: "draft-2020-12" })` defaults `additionalProperties: false` on `z.object`. (WebSearch 2026-05-12)
- npm registry (2026-05-12): `@langchain/anthropic@1.3.29`, `@langchain/core@1.1.46`, `zod@4.4.3` — verified via `npm view`.

### Secondary (MEDIUM confidence)
- [GitHub openai/openai-node#995](https://github.com/openai/openai-node/issues/995) — discriminatedUnion strict-mode quirks (relevant for Phase 6 only).
- [GitHub colinhacks/zod#4123](https://github.com/colinhacks/zod/issues/4123) — Zod v4 toJSONSchema additionalProperties behavior.
- [Galileo ROUGE blog](https://galileo.ai/blog/rouge-metric) — ROUGE-L = LCS / |reference| (the `lcs.value` formula).
- [Marker on PyPI](https://pypi.org/project/marker-pdf/0.1.3/) — "low hallucination risk" framing, used to position our validator against prior art.
- [LangChain.js issue on bindTools](https://github.com/langchain-ai/langchainjs/issues/4807) — historical context on Anthropic tool-binding.

### Tertiary (LOW confidence — verified at test time)
- A1 (string-form `tool_choice`) cross-referenced from two LangChain.js docs sources; final verification at mock-integration-test time.

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — npm-verified, GA-version pins, doc-cited.
- Anthropic vision call shape: HIGH — typed `image` content block confirmed via LangChain.js messages docs.
- Forced tool use shape: HIGH — string-form `tool_choice` cross-referenced in two docs sources.
- LCD schema construction: HIGH — Zod 4 native `z.toJSONSchema` is the documented path.
- Default model id (`claude-sonnet-4-6`): HIGH — Anthropic models page, 2026-05-12.
- Validator metric math (LCS, recall, multiset): HIGH — canonical algorithms.
- Tokenization regex + numeric normalization: MEDIUM — well-reasoned defaults, no canonical spec; recalibrate in Phase 7 if corpus data demands.
- LangChain pre/post-1.0 API delta: MEDIUM-HIGH — CONTEXT-pinned `^0.3.x` is outdated; recommended `^1.3.x` is verified from current docs.

**Research date:** 2026-05-12
**Valid until:** ~2026-06-12 (30 days for stable LangChain 1.x + Anthropic Sonnet 4.6); ~2026-05-19 (7 days) for the model id default (lineup moves fast).
