# Phase 6: Remaining Providers + CLI — Pattern Map

**Mapped:** 2026-05-13
**Files analyzed:** 13 new/modified
**Analogs found:** 11 / 13 (2 net-new with no in-repo analog → fall back to RESEARCH.md)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `src/llm/provider-openai.ts` | provider-factory (library) | request-response (LLM call) | `src/llm/provider-anthropic.ts` | exact |
| `src/llm/to-openai-strict.ts` | utility (pure transform) | transform (sync) | — (no analog) | none — use RESEARCH §"Strict-schema transform spec" |
| `src/llm/provider-openai.test.ts` | test (unit, mocked SDK) | request-response | `src/llm/provider-anthropic.test.ts` | exact |
| `src/llm/provider-openai.live.test.ts` | test (opt-in live integration) | request-response | `src/llm/provider-anthropic.live.test.ts` | exact |
| `src/llm/index.ts` | barrel (export surface) | static export | `src/llm/index.ts` (current contents) | self (modify) |
| `src/convert.ts` (line ~104-106) | orchestrator resolver (1 branch) | request-response | existing resolver in same file | self (modify) |
| `src/convert/options.ts` | config schema + parser | transform | existing `LlmInput` Zod block (same file) | self (modify) |
| `src/cli.ts` | CLI entrypoint | request-response (argv → convert) | — (no in-repo CLI) | none — use RESEARCH §"Pattern 2 commander v14" |
| `src/cli/render-report.ts` (optional split) | utility (rendering) | transform | — | none |
| `package.json` | manifest | config | self (existing `dependencies`/`exports`/`scripts`) | self (modify) |
| `tsdown.config.ts` | build config | config | self (existing config) | self (modify) |
| `.github/workflows/smoke.yml` | CI workflow (live smoke) | event-driven (PR/push) | `.github/workflows/ci.yml` | role-match (single job, gated on secrets) |
| `.planning/ROADMAP.md`, `REQUIREMENTS.md`, `PROJECT.md`, `CLAUDE.md` | docs (cross-doc Gemini drop) | transform | existing doc structure | self (surgical edit) |

## Pattern Assignments

### `src/llm/provider-openai.ts` (provider-factory, request-response)

**Analog:** `src/llm/provider-anthropic.ts` — copy structure line-for-line; replace the SDK class, env-var name, default model, and (when needed) tool-binding strict-mode shape. **Do NOT add a second `convertPage` — Phase 5/4 lock keeps `convertPage` provider-agnostic.**

**Imports pattern** (mirror `provider-anthropic.ts:19-25`):
```ts
import { ChatOpenAI } from "@langchain/openai";
import { LlmToolJsonSchema } from "./schema.js";
import { toOpenAIStrict } from "./to-openai-strict.js";
```
- Do NOT add a SystemMessage / HumanMessage / mapLlmBlocksToPageContent import — those live in `convertPage` (Anthropic file lines 21-23) which we are NOT duplicating.

**Opts interface** (copy `provider-anthropic.ts:27-32` verbatim, rename):
```ts
export interface OpenAIOpts {
  apiKey?: string;
  model?: string;
  maxRetries?: number;
  timeoutMs?: number;
}
```

**Factory body** (copy `provider-anthropic.ts:40-52`, swap `ANTHROPIC_API_KEY` → `OPENAI_API_KEY`, default model `"claude-sonnet-4-6"` → `"gpt-4o-mini"`, friendly throw string updated):
```ts
export function createOpenAIChatModel(opts: OpenAIOpts = {}): ChatOpenAI {
  const apiKey = opts.apiKey ?? process.env["OPENAI_API_KEY"];
  if (!apiKey) {
    throw new Error("OpenAI API key missing: set OPENAI_API_KEY or pass opts.apiKey");
  }
  return new ChatOpenAI({
    apiKey,
    model: opts.model ?? "gpt-4o-mini",
    maxRetries: opts.maxRetries ?? 3,
    timeout: opts.timeoutMs ?? 120_000,    // note: ChatOpenAI uses `timeout`, not `clientOptions.timeout`
    temperature: 0,
  });
}
```
**Divergence from Anthropic analog (intentional):** `ChatAnthropic` puts the timeout under `clientOptions.timeout` (line 49). `ChatOpenAI` accepts `timeout` at the top level. Planner: verify against `@langchain/openai` ^1.4 at impl time and update if SDK changed.

**Tool definition for OpenAI strict mode** (no Anthropic analog — see RESEARCH §"Strict-schema transform spec"). Pattern (A) from RESEARCH is locked: factory exports a pre-shaped tool constant; the lazy resolver in `convert.ts` (or `convertPage`'s caller) pre-binds it. Recommended export:
```ts
export const SUBMIT_PAGE_TOOL_OPENAI = {
  name: "submit_page",
  description: "Emit the page content as a structured list of blocks in natural reading order.",
  schema: toOpenAIStrict(LlmToolJsonSchema),
  strict: true,
} as const;
```
Keep the description string **identical** to `provider-anthropic.ts:36` so prompt parity is obvious. Planner decides the exact seam (pre-bound `chatModel` injection vs `convertPage` accepting a tool override) — RESEARCH §"Decision point (A) vs (B)" recommends (A).

---

### `src/llm/to-openai-strict.ts` (utility, transform)

**Analog:** none in repo. Use the spec in RESEARCH §"Recommended walker" verbatim. Key constraints carried from CONTEXT lock:

- Pure function, **deep-clones** input before mutating (RESEARCH walker uses `JSON.parse(JSON.stringify(...))`) — the SSOT `LlmToolJsonSchema` constant must not be touched.
- Only mutations: set `additionalProperties: false` and fill `required` from `Object.keys(properties)` on every `type: "object"` node.
- Do NOT touch `anyOf`/`oneOf`/`$ref` — `schema.test.ts:62` already asserts no `$ref`, and Zod's discriminated union emission is OpenAI-compatible (per RESEARCH §"Pitfall 1").
- File header doc-comment style: match `provider-anthropic.ts:1-18` (purpose, requirement IDs touched, scope statement).

**Co-locate a small unit test** `to-openai-strict.test.ts`. Pattern: fixture-style assertion over hand-crafted nested object schema (no SDK mocking needed — pure function).

---

### `src/llm/provider-openai.test.ts` (test, unit)

**Analog:** `src/llm/provider-anthropic.test.ts` (entire file).

**Mock setup** (copy lines 1-24, rename `@langchain/anthropic` → `@langchain/openai`, `ChatAnthropic` → `ChatOpenAI`):
```ts
const mockInvoke = vi.fn();
const mockBindTools = vi.fn();
const ChatOpenAICtor = vi.fn();

vi.mock("@langchain/openai", () => {
  class FakeChatOpenAI {
    _cfg: unknown;
    constructor(cfg: unknown) {
      this._cfg = cfg;
      ChatOpenAICtor(cfg);
    }
    bindTools(...args: unknown[]) {
      mockBindTools(...args);
      return { invoke: mockInvoke };
    }
    invoke(...args: unknown[]) { return mockInvoke(...args); }
  }
  return { ChatOpenAI: FakeChatOpenAI };
});
```

**Env-var save/restore** (copy lines 28-29, 44-50, swap `ANTHROPIC_API_KEY` → `OPENAI_API_KEY`).

**Default-construction assertion** (copy `provider-anthropic.test.ts:53-63`, update expected ctor args):
```ts
expect(ChatOpenAICtor).toHaveBeenCalledWith({
  apiKey: "test",
  model: "gpt-4o-mini",
  maxRetries: 3,
  timeout: 120_000,
  temperature: 0,
});
```

**Friendly-throw assertion** (copy line 82-85):
```ts
it("throws a friendly error mentioning OPENAI_API_KEY when neither opt nor env is set", () => {
  delete process.env["OPENAI_API_KEY"];
  expect(() => createOpenAIChatModel()).toThrow(/OPENAI_API_KEY/);
});
```

**Skip the `convertPage`-suite tests** (lines 94-140) — `convertPage` is provider-agnostic and already covered by `provider-anthropic.test.ts`. Instead, add a test that asserts `SUBMIT_PAGE_TOOL_OPENAI.schema` has `additionalProperties: false` on the root and at least one nested object (smoke for the strict transform).

---

### `src/llm/provider-openai.live.test.ts` (test, opt-in live)

**Analog:** `src/llm/provider-anthropic.live.test.ts` — copy in full, swap import + env-var name.

**Skip guard pattern** (line 15):
```ts
const SKIP = !process.env["OPENAI_API_KEY"];
```

**Body** (lines 17-30): copy verbatim. Replace `createAnthropicChatModel()` with `createOpenAIChatModel()`. **One nuance:** if the seam decision is "pre-bind tool in resolver" (Pattern A), the live test must construct the bound chain itself, matching how `convert()` will. Concretely:
```ts
const model = createOpenAIChatModel();
const bound = model.bindTools([SUBMIT_PAGE_TOOL_OPENAI], { tool_choice: "submit_page" });
const pc = await convertPage(bound, { pngBuffer, pageNumber: 1 });
```
Keep the same fixture path (`tests/fixtures/png/single-page.png`) and 120s timeout (line 30).

---

### `src/llm/index.ts` (barrel — modify)

**Current content (lines 10-15):**
```ts
export { mapLlmBlocksToPageContent } from "./map-to-page.js";
export type { AnthropicOpts } from "./provider-anthropic.js";
export { convertPage, createAnthropicChatModel } from "./provider-anthropic.js";
export type { LlmBlockInput, LlmCellInput, LlmTextRunInput } from "./schema.js";
export { LlmBlock, LlmCell, LlmTextRun, LlmToolInput, LlmToolJsonSchema } from "./schema.js";
export { SYSTEM_PROMPT } from "./system-prompt.js";
```

**Add (mirror the Anthropic pair):**
```ts
export type { OpenAIOpts } from "./provider-openai.js";
export { createOpenAIChatModel, SUBMIT_PAGE_TOOL_OPENAI } from "./provider-openai.js";
export { toOpenAIStrict } from "./to-openai-strict.js";
```
Per the file header doc-comment (lines 1-8), this barrel is internal — no `src/index.ts` re-export is required by this phase.

---

### `src/convert.ts` lazy resolver (modify line 104-106)

**Current:**
```ts
const needsLlm = decisions.some((d) => d.decision.strategy === "llm");
const model = needsLlm
  ? (opts.llm.chatModel ?? createAnthropicChatModel(opts.llm.anthropic))
  : undefined;
```

**Pattern to apply (CONTEXT §"Provider resolution in `convert()`"):**
```ts
const model = needsLlm
  ? (opts.llm.chatModel
      ?? (opts.llm.provider === "openai"
            ? createOpenAIChatModel(opts.llm.openai)
            : createAnthropicChatModel(opts.llm.anthropic)))
  : undefined;
```

**Import change at line 34:** add `createOpenAIChatModel` to the import (and `SUBMIT_PAGE_TOOL_OPENAI` if Pattern A is chosen with binding at this seam).

**Pattern A binding shim (if planner picks A):** wrap the OpenAI model with `.bindTools([SUBMIT_PAGE_TOOL_OPENAI], { tool_choice: "submit_page" })` here so `convertPage` (which binds `SUBMIT_PAGE_TOOL` for Anthropic) is bypassed. Practical implementation: pass the pre-bound model and have `convertPage` skip its own `bindTools` if `model.bindTools` is already a no-op-style wrapper — OR (cleaner) introduce a one-line `provider` parameter into the call site that `convertPage` ignores and the resolver branches on. **Planner: decide and document in PLAN-A.** No analog in repo for this exact seam — derive from CONTEXT lock.

**Do NOT touch** lines 86-99 (raw-page loop), 137-160 (concurrency limit), or RunReport assembly (165-175). CONTEXT lock §"No new orchestration".

---

### `src/convert/options.ts` (modify)

**Current `AnthropicInput` block (lines 72-77):**
```ts
const AnthropicInput = z
  .object({
    apiKey: z.string().optional(),
    model: z.string().optional(),
    maxRetries: z.number().int().nonnegative().optional(),
    timeoutMs: z.number().int().positive().optional(),
  })
  .optional();
```

**Pattern:** mirror with an `OpenAIInput` constant immediately below (identical shape).

**Current `LlmInput` block (lines 80-87):**
```ts
const LlmInput = z
  .object({
    chatModel: z.custom<BaseChatModel>(isChatModelLike).optional(),
    anthropic: AnthropicInput,
    dpi: z.number().int().min(72).max(600).optional(),
    retryDpi: z.number().int().min(72).max(600).optional(),
    concurrency: z.number().int().positive().optional(),
  })
  .optional();
```

**Add to `LlmInput`:**
```ts
provider: z.enum(["anthropic", "openai"]).optional(),
openai: OpenAIInput,
costBudgetUSD: z.number().nonnegative().optional(),   // CLI --cost-budget passthrough; verify Phase-5 field name in convert.ts
```
Verify the exact Phase-5 cost-budget option name before adding (CONTEXT references `opts.llm.costBudgetUSD`). If that field already exists, simply expose it through CLI — no schema change.

**`ParsedOptions["llm"]` (lines 127-133):** mirror — add `provider?: "anthropic" | "openai"` and `openai?: OpenAIOpts` (import the type from `../llm/provider-openai.js` next to the existing `AnthropicOpts` import on line 21).

**`parseConvertOptions` body (lines 154-191):** copy the Anthropic stripUndefined/conditional-assign pattern (lines 157, 163-166) verbatim for `openai` and add `if (llmIn.provider !== undefined) llmResolved.provider = llmIn.provider;`. Do NOT change defaults or deep-merge precedence — CONTEXT §"Deep-merge precedence … stays as Phase 5 defined it."

---

### `src/cli.ts` (CLI — no in-repo analog)

**No analog.** Use RESEARCH §"Pattern 2: commander v14 CLI shape" as the source. Key local constraints to respect:

- Build into ESM **only** (current `tsdown` already emits ESM). Shebang via `#!/usr/bin/env node` as the literal first line of `src/cli.ts` — tsdown preserves it.
- `convert()` import: `import { convert } from "./index.js"` — note `.js` ESM extension convention used throughout the codebase (e.g. `provider-anthropic.ts:23` — `"./map-to-page.js"`).
- Logger seam: `convert()` accepts `opts.logger` (verified in `options.ts:97` + `convert.ts:55-57`). The CLI constructs a pino instance and passes it via this seam — no library changes needed.
- Exit codes per CONTEXT §"Exit codes": `0` success / `1` for `InvalidPageRangeError` (already exported from `src/convert/page-range.ts`), missing API key, `PdfOpenError`/`PdfEncryptedError`, generator errors, cost-budget abort. Pattern: top-level `try/catch` around `await convert(...)`, `instanceof` checks against the known error classes (LSP `findReferences` on each before implementing).
- `--always-llm` vs `--no-llm` mutual exclusion: commander v14 `.conflicts()` (RESEARCH).

**Suggested file split:** keep `src/cli.ts` small (program definition + entry); put the human-table renderer in `src/cli/render-report.ts`. Both new; no analog; derive from RESEARCH §"Pattern 3: Run-report rendering".

---

### `.github/workflows/smoke.yml` (CI workflow — role-match analog)

**Analog:** `.github/workflows/ci.yml` (current build matrix workflow).

**Patterns to copy verbatim** from `ci.yml`:

- Header / triggers (lines 1-7):
```yaml
name: Smoke (live providers)

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
```
- Concurrency block (lines 10-12):
```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```
- Permissions (lines 14-15): `contents: read`.
- Steps 1-4 (checkout @ `11bd71901bbe5b1630ceea73d27597364c9af683`, pnpm `fe02b34f...`, node-setup `39370e3...`, install `pnpm install --frozen-lockfile`) — copy SHAs verbatim for supply-chain consistency.

**Diverge from `ci.yml`** in these ways:

- **Single OS / single Node** (ubuntu-latest, node 22) — RESEARCH §"Pattern 4: smoke workflow" — keep cost minimal.
- **Skip on missing secrets** (forks). Pattern (RESEARCH):
```yaml
if: ${{ secrets.ANTHROPIC_API_KEY != '' && secrets.OPENAI_API_KEY != '' }}
```
Apply at the job level so the entire job skips cleanly on forks (no failed required check).
- **Test target:** `pnpm test src/llm/provider-anthropic.live.test.ts src/llm/provider-openai.live.test.ts` — the live tests already self-skip via `describe.skipIf(SKIP)` (verified at `provider-anthropic.live.test.ts:15-17`); the job-level guard is belt-and-braces.
- **env:** inject `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` from `secrets` at the test step.
- **No `publint` / `attw` / `lint` / `typecheck` steps** — those stay in `ci.yml`. Smoke is purely the live round-trip.

---

### `package.json` (modify)

**Pattern for `bin` field** — no in-repo analog; standard npm shape:
```json
"bin": { "pdf-to-docx": "./dist/cli.js" },
```
Place between `"exports"` (lines 14-25) and `"files"` (line 26). Add `"dist/cli.js"` exposure is automatic since `files` already includes `"dist"` (line 27).

**Dependencies block (lines 47-55)** — add (alphabetical insert):
```json
"@langchain/openai": "^1.4",
"commander": "^14.0",
"pino": "^10.3"
```

**devDependencies (lines 56-69)** — add:
```json
"pino-pretty": "^13.1"
```

**Forbidden** (CONTEXT lock §"Cross-doc updates required"): do NOT add `@langchain/google-genai`. Planner: include a grep-style guard test or document in PLAN-B.

**`prepublishOnly` (line 45):** already runs `pnpm build && pnpm publint && pnpm attw` — sufficient to catch new `bin` field mistakes.

---

### `tsdown.config.ts` (modify)

**Current (entire file, 13 lines):**
```ts
import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  sourcemap: true,
  target: "node22",
  outDir: "dist",
  fixedExtension: false,
});
```

**Pattern to apply** (RESEARCH §"tsdown shebang + bin output"):

- Add `"src/cli.ts"` to `entry`.
- Consider splitting the entry into an object form if tsdown needs a per-entry format override; the CLI realistically needs ESM only (shebang + `node`), while the library entry needs both. Planner: verify if tsdown 0.22 honors `#!/usr/bin/env node` literal in `src/cli.ts` and emits executable mode; if not, add the `shebang` plugin option per tsdown docs.
- `publint` will flag `bin` paths that don't exist after build → verify `dist/cli.js` is emitted before merging (use existing `pnpm publint` script).

---

### Cross-doc Gemini-drop edits (`.planning/ROADMAP.md`, `REQUIREMENTS.md`, `PROJECT.md`, `CLAUDE.md`)

**No code pattern needed** — surgical edits per CONTEXT §"Cross-doc updates required" (lines 27-49). Pattern: each edit is a search-and-replace against a specific section. Planner should treat this as PLAN-B (independent of code), runnable in Wave 1.

Specific replacement targets (verbatim from CONTEXT):

- `ROADMAP.md` Phase 6 entry: Goal/Requirements/SC#1/SC#4 changes — drop `LLM-07`, `ChatGoogleGenerativeAI`, `@langchain/google-genai`, `@google/genai`; reword to two-provider.
- `REQUIREMENTS.md`: strike `LLM-07`, narrow `LLM-08` enum to `"anthropic" | "openai"`, remove `GOOGLE_API_KEY` from `LLM-09`, rewrite `QUAL-07` per CONTEXT lines 38, mark `LLM-07` as `Deferred (post-v1)` in the Coverage table.
- `PROJECT.md`: strike `@langchain/google-genai`; reword Active req + Key Decision bullets.
- `CLAUDE.md` (project root): drop `@langchain/google-genai` from "## Project" constraints AND from the Technology Stack table; drop Gemini no-`oneOf`/`anyOf` caveat sentence in the Stack notes; **leave** the `@google/generative-ai` "What NOT to Use" entry intact.

---

## Shared Patterns

### Factory module doc-comment style
**Source:** `src/llm/provider-anthropic.ts:1-18`
**Apply to:** `src/llm/provider-openai.ts` (and `to-openai-strict.ts` adapted)
```ts
/**
 * <Provider> provider — thin factory ...
 *
 * Per ROADMAP Phase 6 SC#1, this module ...
 *
 * create<Provider>ChatModel: thin `new Chat<Provider>(...)` with sensible
 * defaults (model <id>, maxRetries 3, timeout 120s, temperature 0).
 * API key resolves opts.apiKey → <ENV_VAR> → friendly throw. LLM-06, LLM-09.
 */
```

### Friendly auth-error pattern (LLM-09, LLM-11 lite)
**Source:** `src/llm/provider-anthropic.ts:41-44`
**Apply to:** `src/llm/provider-openai.ts`
```ts
const apiKey = opts.apiKey ?? process.env["<ENV_VAR>"];
if (!apiKey) {
  throw new Error("<Provider> API key missing: set <ENV_VAR> or pass opts.apiKey");
}
```
Test pattern matches `provider-anthropic.test.ts:82-85` (regex `/<ENV_VAR>/`).

### `vi.mock` SDK stubbing pattern
**Source:** `src/llm/provider-anthropic.test.ts:1-24`
**Apply to:** `src/llm/provider-openai.test.ts`
- Three top-level `vi.fn()` handles for `Ctor`, `bindTools`, `invoke`.
- `vi.mock("<sdk>", () => { class Fake<Class> { ... } return { <Class>: Fake<Class> }; })`.
- Imports of SUT come AFTER the mock setup (line 26).

### Env-var save/restore in tests
**Source:** `src/llm/provider-anthropic.test.ts:28-29, 44-50`
**Apply to:** any test that mutates `process.env`.
```ts
const ORIGINAL_ENV_KEY = process.env["<KEY>"];
afterEach(() => {
  if (ORIGINAL_ENV_KEY === undefined) delete process.env["<KEY>"];
  else process.env["<KEY>"] = ORIGINAL_ENV_KEY;
});
```

### Live test skip-guard
**Source:** `src/llm/provider-anthropic.live.test.ts:15-17`
**Apply to:** `provider-openai.live.test.ts` AND the CI smoke workflow job (belt + braces).
```ts
const SKIP = !process.env["<ENV_VAR>"];
describe.skipIf(SKIP)("convertPage (live)", () => { ... });
```

### ESM `.js` import suffix convention
**Source:** every internal import in this repo (e.g. `provider-anthropic.ts:23-25`, `index.ts:10-15`)
**Apply to:** all new files (`provider-openai.ts`, `to-openai-strict.ts`, `cli.ts`).
- TypeScript source uses `.js` extensions on internal imports (e.g. `"./schema.js"`).
- `tsconfig` is NodeNext; do not omit the extension.

### Options widening pattern (Zod input + ParsedOptions + parseConvertOptions)
**Source:** `src/convert/options.ts:72-77` (Input schema), `127-133` (Parsed shape), `156-166` (parse body)
**Apply to:** `openai` sub-bag and top-level `provider` in `LlmInput`.
- New sub-bag = new Zod object + new entry in `LlmInput` + new optional field in `ParsedOptions["llm"]` + new conditional assign in `parseConvertOptions`.
- Use `stripUndefined` (lines 144-152, 157) to avoid `exactOptionalPropertyTypes` collisions.

### CI workflow boilerplate
**Source:** `.github/workflows/ci.yml:1-44`
**Apply to:** `smoke.yml` (header, concurrency, permissions, checkout/pnpm/node-setup/install steps — same pinned action SHAs).

## No Analog Found

| File | Role | Reason | Source to use instead |
|------|------|--------|-----------------------|
| `src/llm/to-openai-strict.ts` | utility (JSON-Schema transform) | First pure-transform module in `src/llm/` — Zod SSOT was previously consumed unmodified | RESEARCH §"Recommended walker" (full code spec) + CONTEXT §"LCD JSON Schema reuse for OpenAI" |
| `src/cli.ts` (+ optional `src/cli/render-report.ts`) | CLI entrypoint | First CLI file in the repo; no `bin/`, no existing program | RESEARCH §"Pattern 2: commander v14 CLI shape" (full sketch) + §"Pattern 3: Run-report rendering" |

## Metadata

**Analog search scope:** `src/llm/`, `src/convert/`, `src/convert.ts`, `.github/workflows/`, `package.json`, `tsdown.config.ts`, `tests/fixtures/png/` (existence-check only).
**Files scanned:** 12 source files read; ~6 grep passes for context (`needsLlm`, `parsePageRange`, `LlmInput`, `RunReport`, etc.).
**Pattern extraction date:** 2026-05-13

## PATTERN MAPPING COMPLETE
