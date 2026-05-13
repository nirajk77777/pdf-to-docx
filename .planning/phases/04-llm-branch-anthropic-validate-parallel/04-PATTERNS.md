# Phase 4: LLM Branch (Anthropic) + Validate — Pattern Map

**Mapped:** 2026-05-12
**Files analyzed:** 16 new files (8 source + 8 test) across two modules
**Analogs found:** 15 / 16 strong in-tree matches; 1 (system-prompt constant) has no precedent (RESEARCH §"Pattern 2" sketch)

---

## File Classification

### Plan 04-01 — `src/llm/` (Anthropic vision branch)

| New file | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/llm/index.ts` | module barrel | re-export | `src/triage/index.ts` | exact |
| `src/llm/schema.ts` | Zod schema (SSOT) | data-only (schema definition) | `src/ast/schema.ts` (discriminated union + `z.toJSONSchema`-ready) | exact (Zod 4 discriminatedUnion idiom) |
| `src/llm/system-prompt.ts` | config (frozen constant) | data-only | `src/triage/options.ts` `TRIAGE_DEFAULTS` (`as const`-literal export) | role-match (single-export constant) |
| `src/llm/provider-anthropic.ts` | factory + async orchestrator | request-response (PNG → API → PageContent) | `src/extract/pdf-handle.ts` `openPdf` (factory + lifecycle) + `src/triage/triage-page.ts` (override-first opts resolution) | role-match (factory+helper composition) |
| `src/llm/map-to-page.ts` | pure transform | transform (`LlmBlock[]` → AST `Block[]` → `PageContent`) | `src/deterministic/build-page.ts` (`buildPage` shape: produces `PageContent { source, confidence }`) | role-match (same output contract) |
| `src/llm/schema.test.ts` | unit test | pure (Zod parse + JSON Schema introspection) | `src/ast/schema.test.ts` | exact |
| `src/llm/system-prompt.test.ts` | unit test (snapshot) | pure | `src/triage/pua.test.ts` (small focused unit tests) | role-match |
| `src/llm/provider-anthropic.test.ts` | unit test (vi.mock) | mock-integration | (no in-tree precedent for `vi.mock`) — use RESEARCH §"Code Examples" sketch | none |
| `src/llm/provider-anthropic.live.test.ts` | opt-in integration | network (gated by env var) | (no in-tree precedent) — RESEARCH §"Test strategy" | none |
| `src/llm/map-to-page.test.ts` | unit test | pure | `src/deterministic/build-page.test.ts` (closest peer); `src/ast/schema.test.ts` | role-match |

### Plan 04-02 — `src/validate/` (faithfulness validator)

| New file | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/validate/index.ts` | module barrel | re-export | `src/triage/index.ts` | exact |
| `src/validate/tokenize.ts` | utility (pure) | transform (string → tokens/numerics) | `src/triage/pua.ts` (pure codepoint walk + module-scope constants) | exact |
| `src/validate/validate-page.ts` | orchestrator (pure) | transform ((rawText, PageContent) → ValidationResult) | `src/triage/triage-page.ts` (skip-first precedence + structured result + threshold opts) | exact (override-first / skip-first idiom) |
| `src/validate/tokenize.test.ts` | unit test | pure | `src/triage/pua.test.ts` | exact |
| `src/validate/validate-page.test.ts` | unit test | pure | `src/triage/signals.test.ts` (per-property assertions on structured record) | exact |

### NOT created (deliberate)

| File | Reason |
|---|---|
| `src/validate/pua-ratio.ts` | RESEARCH §"PUA helper location" Pitfall 7 — **import `puaRatio` directly from `../triage/pua.js`**. Do NOT extract to `src/util/`. |
| Anything in `src/index.ts` | Phase 4 modules are internal until Phase 5 wires `convert()`. (Same rule applied by Phase 3 to `src/triage/` and `src/deterministic/`.) |
| `src/llm/errors.ts` | Per CONTEXT "No project-owned error normalization in this phase"; LangChain typed errors propagate as-is. Use a plain `throw new Error(...)` for the missing-key / missing-tool-call branches. |

---

## Pattern Assignments

### `src/llm/index.ts` (barrel)

**Analog:** `src/triage/index.ts` (15 lines — header comment explaining internal-only status, value/type separation)

**Excerpt to mirror (`src/triage/index.ts:1-15`):**
```ts
/**
 * src/triage/ barrel.
 *
 * Phase 3 CONTEXT.md decision: this module is internal to the package — it is
 * NOT re-exported from src/index.ts. Phase 5 owns the public API surface and
 * will decide whether to expose triage directly or via convert() options.
 */

export type { TriageOptions } from "./options.js";
export { TRIAGE_DEFAULTS } from "./options.js";
export type { TriageSignals } from "./signals.js";
export { computeSignals } from "./signals.js";
export type { TriageDecision } from "./triage-page.js";
export { triagePage } from "./triage-page.js";
```

**Apply to `src/llm/index.ts`:**
```ts
/**
 * src/llm/ barrel.
 *
 * Phase 4 CONTEXT.md decision: this module is internal — NOT re-exported from
 * src/index.ts. Phase 5 owns the public API surface.
 */

export type { AnthropicOpts } from "./provider-anthropic.js";
export { createAnthropicChatModel, convertPage } from "./provider-anthropic.js";
export { SYSTEM_PROMPT } from "./system-prompt.js";
export type { LlmToolInput } from "./schema.js";
export { LlmBlock, LlmTextRun, LlmCell, LlmToolInput, LlmToolJsonSchema } from "./schema.js";
```

**Key rules:** one re-export per line, `export { X }` (values) vs `export type { Y }` (types) split, `.js` extension (NodeNext ESM), no edit to `src/index.ts`.

---

### `src/validate/index.ts` (barrel)

Same template as above, mirroring `src/triage/index.ts`. Re-exports `validatePage`, `ValidationResult`, `ValidateOptions`, `tokens`, `numericTokens`.

---

### `src/llm/schema.ts` (Zod LCD — single source of truth)

**Analog:** `src/ast/schema.ts` (the canonical Zod 4 discriminated-union pattern in this repo)

**Excerpt to copy (`src/ast/schema.ts:1-12`, `:28-58`):**
```ts
import { z } from "zod";

export const AlignmentSchema = z.enum(["left", "center", "right", "justify"]);

export const ListStyleSchema = z.enum([
  "bullet",
  "decimal",
  "lowerAlpha",
  "lowerRoman",
  "upperRoman",
]);

export const TextRunSchema = z.object({
  text: z.string(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  // ...
  href: z.url({ protocol: /^https?$/ }).optional(),
});

export const HeadingBlockSchema = z.object({
  type: z.literal("heading"),
  level: z.union([z.literal(1), /* ... */ z.literal(6)]),
  runs: z.array(TextRunSchema),
  alignment: AlignmentSchema.optional(),
});
```

**Patterns to copy:**
1. Top-of-file `import { z } from "zod";` — single import.
2. **One named `export const XSchema = z.object({...});` per variant**, then a `discriminatedUnion("type", [...])` at the end (mirrors `src/ast/schema.ts:145-153`).
3. Use `z.url({ protocol: /^https?$/ })` for href, not `z.string().url()` (matches AST `TextRunSchema.href` — `src/ast/schema.ts:25`). **Note RESEARCH canonical example uses `z.string().url()` — prefer the AST repo idiom.**
4. **Flat `LlmCell` only** (CONTEXT-locked) — no `z.lazy`, no recursion in LCD. AST's `TableCellSchema` uses `z.lazy` (line 117) but this is **NOT to be mirrored** in `src/llm/schema.ts`.
5. Derive types via `z.infer<typeof X>` next to each schema, OR in a paired `types.ts` (AST pattern). RESEARCH §"Pattern 1" inlines `export type LlmToolInput = z.infer<typeof LlmToolInput>;` in `schema.ts` — that's acceptable here because the LCD is leaf-level (not re-exported in a barrel-heavy `types.ts` like AST).
6. Generate JSON Schema **once at module load** as a `const`:
   ```ts
   export const LlmToolJsonSchema = z.toJSONSchema(LlmToolInput, { target: "draft-2020-12" });
   ```
   (RESEARCH §"Pattern 1" + Zod 4 native API.)

**Concrete schema body:** RESEARCH §"Pattern 1: Zod-Derived LCD Schema" (`src/llm/schema.ts` sketch) is the canonical body — copy verbatim, adjust enum values for `listStyle` to match AST `ListStyleSchema` keys (`bullet | decimal | lowerAlpha | lowerRoman | upperRoman`) for consistency with the eventual mapper.

**Cross-reference:** `src/ast/schema.ts:5-11` (`ListStyleSchema`) — LCD `listStyle` values **MUST match** AST keys exactly so `mapLlmBlocksToPageContent` is a 1:1 lookup (mirrors `referenceFor(input.listStyle)` in `src/generate/numbering-bank.ts`).

---

### `src/llm/system-prompt.ts` (SSOT constant)

**Analog:** `src/triage/options.ts:34-42` (`TRIAGE_DEFAULTS` — single-export `as const` literal)

**Excerpt (`src/triage/options.ts:34-42`):**
```ts
export const TRIAGE_DEFAULTS = {
  maxTextItemsForScanned: 5,
  minColumnsForLLM: 2,
  // ...
} as const satisfies Required<Omit<TriageOptions, "alwaysLLM" | "noLLM">>;
```

**Pattern to apply:**
```ts
/**
 * SSOT system prompt for the vision-LLM page extraction (LLM-02).
 *
 * Enforces the three rules verbatim per ROADMAP Phase 4 SC#3:
 *   1. Reproduce exact text — no paraphrasing, normalization, or typo correction.
 *   2. Emit blocks in natural reading order — finish one column before the next.
 *   3. Skip page artifacts — page numbers, running headers/footers, watermarks.
 *
 * Exact wording is Claude's draft for planner; user reviews on execution.
 */
export const SYSTEM_PROMPT = `...three rules verbatim...` as const;
```

**Key rules:**
- Single named const export, `as const` for literal-type narrowing.
- JSDoc cites SC#3 verbatim so reviewers can verify rule coverage.
- Snapshot test (LLM-02) asserts presence of three rule keywords (no paraphrasing, reading order, skip artifacts) — see `src/triage/pua.test.ts` for the minimal-unit-test shape.

**No in-tree analog for the prompt body itself.** Wording is Claude-drafted at execution time.

---

### `src/llm/provider-anthropic.ts` (factory + `convertPage` helper)

**Analog A (factory):** `src/extract/pdf-handle.ts` `openPdf` — `async function openPdf(path: string, opts?: PdfOpenOptions): Promise<PdfHandle>` — accepts options bag with optional fields, resolves defaults, throws typed error on misconfiguration.

**Analog B (orchestrator + Zod parse):** `src/triage/triage-page.ts:42-81` — short-circuit override checks (`alwaysLLM`/`noLLM`) then standard signal routing. Mirror that "guard at the top, happy path below" shape for `convertPage`: missing-API-key → friendly throw; missing-tool-call → throw; Zod parse failure → throw; mapping happy path returns `PageContent`.

**Analog C (options resolution):** `src/triage/triage-page.ts:43`:
```ts
const merged: MergedThresholds = { ...TRIAGE_DEFAULTS, ...opts };
```
Apply identical spread-with-defaults discipline in `createAnthropicChatModel`.

**Excerpt — Analog A (`src/extract/pdf-handle.ts:1-30` shape):** open returns a constructed object; `convertPage` returns a `PageContent`. Use the same async-factory ergonomics.

**Concrete signatures (CONTEXT + RESEARCH §"Pattern 2"):**
```ts
import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import type { PageContent } from "../ast/index.js";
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
    model: opts.model ?? "claude-sonnet-4-6",   // RESEARCH Pitfall 2 — NOT "claude-sonnet-4-5"
    maxRetries: opts.maxRetries ?? 3,
    timeout: opts.timeoutMs ?? 120_000,
    temperature: 0,
  });
}

export async function convertPage(
  model: ChatAnthropic,
  input: { pngBuffer: Buffer; pageNumber: number },
): Promise<PageContent> {
  const bound = model.bindTools(
    [{ name: "submit_page", description: "...", schema: LlmToolJsonSchema }],
    { tool_choice: "submit_page" },
  );
  const message = new HumanMessage({
    content: [
      { type: "image", source_type: "base64", mimeType: "image/png",
        data: input.pngBuffer.toString("base64") },
      { type: "text", text: `Extract the content of page ${input.pageNumber}.` },
    ],
  });
  const ai = await bound.invoke([new SystemMessage(SYSTEM_PROMPT), message]);
  const call = ai.tool_calls?.[0];
  if (!call || call.name !== "submit_page") {
    throw new Error(`LLM did not call submit_page (got: ${call?.name ?? "none"})`);
  }
  const parsed = LlmToolInput.parse(call.args);
  return mapLlmBlocksToPageContent(parsed.blocks, input.pageNumber);
}
```

**Patterns to copy:**
1. **Friendly throw on missing API key** mirrors `src/extract/pdf-handle.ts` `openPdf` throwing `PdfOpenError` on misconfiguration — but per CONTEXT do NOT create a `LlmConfigError` class; a plain `Error` is sufficient this phase (no project-owned error normalization).
2. **Defaults from CONTEXT** (`model: "claude-sonnet-4-6"`, `maxRetries: 3`, `timeoutMs: 120_000`) but **RESEARCH Pitfall 2 supersedes the CONTEXT model id** — use `claude-sonnet-4-6` not `claude-sonnet-4-5`. Planner: note this in 04-01 plan as a CONTEXT-vs-RESEARCH delta to confirm with user at execution.
3. **Standalone `convertPage(model, input)`** (NOT a method on the model) — keeps the factory return a vanilla `ChatAnthropic` per ROADMAP SC#1.
4. **Single LLM call per page** (LLM-10) — one `bound.invoke(...)`; no retry loop, no batching.

**Anti-patterns** (RESEARCH §"Anti-Patterns" + CONTEXT):
- ❌ Inlining the LCD JSON Schema — must come from `z.toJSONSchema`.
- ❌ Catching LangChain errors and re-throwing as project errors.
- ❌ Reading API key from a module-scope variable — read inside the factory.
- ❌ Hardcoding `claude-sonnet-4-5` (legacy; current GA is `claude-sonnet-4-6`).

---

### `src/llm/map-to-page.ts` (pure transform)

**Analog:** `src/deterministic/build-page.ts:28-66` — same output contract (`PageContent` with `source` + `confidence`), explicit-input pure transform, no I/O.

**Excerpt (`src/deterministic/build-page.ts:60-66`):**
```ts
return {
  pageNumber: rawPage.pageNumber,
  blocks,
  source: "deterministic",
  confidence,
};
```

**Pattern to apply:**
```ts
import type { Block, PageContent } from "../ast/index.js";
import type { LlmToolInput } from "./schema.js";

type LlmBlock = LlmToolInput["blocks"][number];

export function mapLlmBlocksToPageContent(
  llmBlocks: LlmBlock[],
  pageNumber: number,
): PageContent {
  const blocks: Block[] = llmBlocks.map(mapBlock);
  return {
    pageNumber,
    blocks,
    source: "llm",        // literal — CONTEXT lock
    confidence: 0.85,     // fixed for happy-path — CONTEXT lock
  };
}

function mapBlock(b: LlmBlock): Block {
  switch (b.type) {
    case "heading":         return { type: "heading", level: b.level, runs: b.runs };
    case "paragraph":       return { type: "paragraph", runs: b.runs, alignment: b.alignment };
    case "list":            return mapList(b);
    case "table":           return mapTable(b);
    case "image":           return { type: "image", data: new Uint8Array(), mimeType: "image/png", caption: b.alt };
    case "page-break":      return { type: "pageBreak" };
    case "horizontal-rule": return { type: "horizontalRule" };
    default:                return assertNever(b);
  }
}
```

**Patterns to copy:**
1. **Exhaustive `switch` with `assertNever`** — exactly the `src/generate/render-block.ts:82-110` and `src/deterministic/build-page.ts` dispatch style. Import via `import { assertNever } from "../ast/index.js";` (`src/ast/types.ts:59`).
2. **Lift `LlmCell.runs` to a single-paragraph AST cell** (CONTEXT-locked):
   ```ts
   // LCD: { runs: [...] }  →  AST: { blocks: [{ type:"paragraph", runs }] }
   ```
   This is the only non-trivial structural translation. All other variants are field-renames or 1:1 copies.
3. **Variant-name normalization:** LCD `"page-break"`/`"horizontal-rule"` (kebab) → AST `"pageBreak"`/`"horizontalRule"` (camel — see `src/ast/schema.ts:76,80`). This is a deliberate LCD-vs-AST naming difference baked into CONTEXT; mapper bridges it.
4. **Image variant:** LCD has only `alt`; AST `ImageBlockSchema` requires `data: Uint8Array` + `mimeType`. Use empty `new Uint8Array()` + `"image/png"` placeholder and put `alt` in `caption`. Planner: note in 04-01 plan that LLM-emitted images are placeholders (vision LLM does not return image bytes); Phase 5 may re-render or omit.

---

### `src/llm/schema.test.ts` (LLM-03, LLM-04 — Zod parse + JSON Schema introspection)

**Analog:** `src/ast/schema.test.ts:1-40` (`describe("XSchema", () => { it("accepts ...", ...); it("rejects ...", ...) })`).

**Excerpt to mirror (`src/ast/schema.test.ts:32-40`):**
```ts
describe("BlockSchema (discriminated union)", () => {
  it("parses a heading", () => {
    const b = { type: "heading", level: 2, runs: [{ text: "Hi", bold: true }] };
    expect(BlockSchema.parse(b)).toEqual(b);
  });
  it("rejects heading level 7", () => {
    expect(() => BlockSchema.parse({ type: "heading", level: 7, runs: [] })).toThrow();
  });
```

**Cases to add (RESEARCH §"Validation Architecture"):**
- Parse: minimal heading / paragraph / list / table / image / page-break / horizontal-rule.
- Reject: wrong literal (`type: "Heading"`), missing required field, extra unknown field (Zod 4 defaults strict on `z.object` → JSON Schema `additionalProperties:false`).
- JSON Schema introspection: `expect(LlmToolJsonSchema.$schema).toMatch(/2020-12/);` + `expect(LlmToolJsonSchema).not.toHaveProperty("$ref");` (CONTEXT "no recursive `$ref`").

---

### `src/llm/provider-anthropic.test.ts` (mock-based unit tests)

**Analog A (vitest scaffolding):** `src/triage/triage-page.test.ts` for `describe/it/expect`.
**Analog B (vi.mock — no in-tree precedent):** RESEARCH §"Code Examples → Mock-based unit test for `convertPage`".

**Excerpt (RESEARCH §"Code Examples"):**
```ts
vi.mock("@langchain/anthropic", () => {
  return {
    ChatAnthropic: vi.fn().mockImplementation(() => ({
      bindTools: vi.fn().mockReturnThis(),
      invoke: vi.fn().mockResolvedValue({
        tool_calls: [{
          name: "submit_page",
          args: { blocks: [{ type: "paragraph", runs: [{ text: "Hello" }] }] },
        }],
      }),
    })),
  };
});
```

**Cases to cover (RESEARCH §"Validation Architecture" map):**
- `createAnthropicChatModel({})` with no env var → throws friendly error mentioning `ANTHROPIC_API_KEY`.
- `createAnthropicChatModel({ apiKey: "test" })` → returns a mocked `ChatAnthropic` with `maxRetries: 3`, `timeout: 120000` set.
- `convertPage(model, { pngBuffer, pageNumber: 1 })` → `bindTools` called with `{ tool_choice: "submit_page" }`, `invoke` called exactly once, returned `PageContent.source === "llm"`, `confidence === 0.85`.
- `invoke` returns no `tool_calls` → throws "did not call submit_page".
- `invoke` returns malformed `args` → Zod parse throws.

---

### `src/llm/provider-anthropic.live.test.ts` (opt-in integration)

**Pattern (RESEARCH §"Test strategy"):**
```ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const SKIP = !process.env.ANTHROPIC_API_KEY;
describe.skipIf(SKIP)("convertPage (live)", () => {
  it("returns a Zod-valid PageContent for one PNG", async () => {
    const png = readFileSync(path.resolve(import.meta.dirname, "../../tests/fixtures/png/single-page.png"));
    const { createAnthropicChatModel, convertPage } = await import("./provider-anthropic.js");
    const model = createAnthropicChatModel({});
    const pc = await convertPage(model, { pngBuffer: png, pageNumber: 1 });
    expect(pc.source).toBe("llm");
    expect(pc.blocks.length).toBeGreaterThan(0);
  });
});
```

**Patterns to copy from existing tests:**
- Path resolution: `path.resolve(import.meta.dirname, "../../tests/fixtures/...")` (precedent: `src/extract/extract.test.ts:1-7`).
- Fixture provenance entry in `tests/fixtures/png/MANIFEST.md` (mirror `tests/fixtures/pdf/MANIFEST.md` discipline).

---

### `src/llm/map-to-page.test.ts` (per-variant translator)

**Analog:** `src/ast/schema.test.ts` for parse-equivalence assertions + `src/deterministic/build-page.test.ts` for "constructed input → PageContent" assertions.

**Cases:**
- One test per variant: feed a minimal `LlmBlock` → assert exact `AST Block`.
- `LlmCell` → single-paragraph cell shape.
- `"page-break"` → `"pageBreak"` (kebab-to-camel translation).
- Exhaustiveness: a synthetic invalid variant trips `assertNever` (TS-level check; at runtime, Zod parse rejects first).

---

### `src/validate/tokenize.ts` (VAL-01 helpers)

**Analog:** `src/triage/pua.ts` — pure string→number, module-scope constants, JSDoc citing the spec source.

**Excerpt to mirror (`src/triage/pua.ts:14-38`):**
```ts
const PUA_BMP_LO = 0xe000;
const PUA_BMP_HI = 0xf8ff;
// ... module-scope constants ...

export function puaRatio(text: string): number {
  let total = 0;
  let pua = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp == null) continue;
    total++;
    if ((cp >= PUA_BMP_LO && cp <= PUA_BMP_HI) || /* ... */) pua++;
  }
  return total === 0 ? 0 : pua / total;
}
```

**Pattern to apply (RESEARCH §"Validator Tokenization Policy"):**
```ts
/**
 * Tokenization for faithfulness validation (VAL-01).
 *
 * Regex + normalization rules — see RESEARCH §"Validator Tokenization Policy".
 *   - WORD_RE: Unicode property escapes \p{L}\p{N} with /gu flag
 *   - NUMERIC_RE: -?\d[\d,]*(?:\.\d+)?%? (thousand-comma stripped before compare)
 *   - normalize: NFKC + lowercase
 */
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

**Patterns to copy from `pua.ts`:**
1. Module-scope `const` regex/values declared once (NEVER inside the function).
2. JSDoc cites the spec source (here: RESEARCH §"Validator Tokenization Policy"); `pua.ts:1-13` cites RESEARCH §3.12.
3. Pure function: no I/O, no module-scope mutation, returns plain data.

---

### `src/validate/validate-page.ts` (VAL-01..03, VAL-05 orchestrator)

**Analog A (skip-first precedence):** `src/triage/triage-page.ts:42-81` — override-first short-circuit (`alwaysLLM` / `noLLM`) returns immediately with structured result; standard signal routing below.

**Analog B (options merging):** `src/triage/triage-page.ts:43`:
```ts
const merged: MergedThresholds = { ...TRIAGE_DEFAULTS, ...opts };
```

**Analog C (structured result type):** `src/triage/triage-page.ts:21-25` `TriageDecision { strategy, reasons, signals }` — multi-field record returned by a pure function.

**Excerpt to mirror (`src/triage/triage-page.ts:42-56`):**
```ts
export function triagePage(rawPage: RawPage, opts: TriageOptions = {}): TriageDecision {
  const merged: MergedThresholds = { ...TRIAGE_DEFAULTS, ...opts };
  const signals = computeSignals(rawPage, merged);

  // Override-first precedence.
  if (opts.alwaysLLM === true) {
    return { strategy: "llm", reasons: ["override:alwaysLLM"], signals };
  }
  if (opts.noLLM === true) {
    // ...
  }
  // Standard signal-driven routing.
  const reasons: string[] = [];
  // ... append per-check reasons ...
}
```

**Pattern to apply (CONTEXT ValidationResult shape + RESEARCH §"Pattern 3"):**
```ts
import type { PageContent } from "../ast/index.js";
import { puaRatio } from "../triage/pua.js";          // RESEARCH Pitfall 7: import, do NOT duplicate
import { tokens, numericTokens } from "./tokenize.js";

const DEFAULTS = {
  minRecall: 0.9,
  minLcs: 0.7,
  lengthRatioRange: [0.7, 1.3] as [number, number],
} as const;

export interface ValidateOptions {
  minRecall?: number;
  minLcs?: number;
  lengthRatioRange?: [number, number];
}

export interface ValidationResult {
  ok: boolean;
  skipped?: "empty" | "pua";
  checks: {
    recall:  { value: number; threshold: number; pass: boolean };
    lcs:     { value: number; threshold: number; pass: boolean };
    numeric: { value: boolean; pass: boolean };
    length:  { ratio: number; range: [number, number]; pass: boolean };
  };
  reasons: string[];
}

export function validatePage(
  rawText: string,
  pageContent: PageContent,
  opts: ValidateOptions = {},
): ValidationResult {
  const minRecall = opts.minRecall ?? DEFAULTS.minRecall;
  const minLcs = opts.minLcs ?? DEFAULTS.minLcs;
  const [lo, hi] = opts.lengthRatioRange ?? DEFAULTS.lengthRatioRange;

  // Skip-first precedence (mirrors triage override-first).
  if (rawText.trim().length === 0) return skipResult("empty");
  if (puaRatio(rawText) > 0.02)    return skipResult("pua");

  // ... compute recall, lcs, numericPass, ratio ...
  // ... aggregate reasons[] ...
  // ... return structured result ...
}
```

**Patterns to copy:**
1. **Skip-first precedence** — directly mirrors `triagePage`'s override-first.
2. **Spread-with-defaults** option merging.
3. **Never throw** (VAL-03 flag-don't-fail) — even on degenerate AST (e.g., a `paragraph` with zero runs). Defensive `?? []` and `?? 0` everywhere.
4. **`reasons: string[]`** — human-readable, never machine-codes (mirrors `triagePage` reasons: `"recall 0.84 < 0.90"` like `"scanned: 3 text items"`).
5. **Import `puaRatio` from `../triage/pua.js`** (RESEARCH Pitfall 7, Assumption A5: acyclic — verified).
6. **Helper functions module-private** (`lcsLength`, `multisetEqual`, `pageContentToText`) — RESEARCH §"Code Examples" provides each. NOT exported.

**Source-blindness rule (RESEARCH §"Anti-Patterns to Avoid"):** validator MUST NOT branch on `pageContent.source`. Phase 5 will call it on deterministic pages too.

---

### `src/validate/tokenize.test.ts`

**Analog:** `src/triage/pua.test.ts:1-41` — one focused `describe` block, ~8 `it` cases covering edge conditions.

**Cases (RESEARCH §"Validation Architecture" + Tokenization Policy):**
- `tokens("Hello, world!")` → `["hello", "world"]` (comma split, lowercase, no punctuation token).
- `tokens("don't")` → `["don't"]` (apostrophe-internal preserved).
- `tokens("北京 2026")` → `["北京", "2026"]` (CJK + digits).
- `tokens("ﬁeld")` → `["field"]` (NFKC ligature decomposition).
- `numericTokens("Revenue $1,234.56 (+12.5%)")` → `["1234.56", "12.5%"]` (thousand-comma stripped, percent retained).
- `numericTokens("")` / `tokens("")` → `[]`.

---

### `src/validate/validate-page.test.ts`

**Analog:** `src/triage/signals.test.ts:1-40` — small factory helpers (`tItem`, `rawPage`) for constructing test inputs + per-property assertions on the structured result.

**Excerpt to mirror (`src/triage/signals.test.ts:5-32`):**
```ts
function tItem(over: Partial<RawTextItem> = {}): RawTextItem { /* ... */ }
function rawPage(over: Partial<RawPage> = {}): RawPage { /* ... */ }

describe("computeSignals", () => {
  it("returns zero/empty signals for a fully empty page without throwing", () => {
    const s = computeSignals(rawPage());
    expect(s).toEqual({ /* full object */ });
  });
```

**Apply with helpers like:**
```ts
function pc(blocks: Block[]): PageContent {
  return { pageNumber: 1, blocks, source: "llm", confidence: 0.85 };
}
function para(text: string): ParagraphBlock {
  return { type: "paragraph", runs: [{ text }] };
}
```

**Cases (RESEARCH §"Validation Architecture" Req-Test map):**
- Happy path: rawText matches llmText → all 4 checks pass, `ok: true`, no reasons.
- Recall below threshold → `checks.recall.pass: false`, `ok: false`, reason `"recall 0.xx < 0.90"`.
- LCS below threshold (same tokens, scrambled) → only `lcs.pass: false`.
- Numeric multiset mismatch → only `numeric.pass: false`.
- Length ratio out of range (truncated LLM) → only `length.pass: false`.
- Empty rawText → `skipped: "empty"`, `ok: true`, no checks computed.
- PUA-heavy rawText → `skipped: "pua"`, `ok: true`.
- Custom `minRecall: 0.5` → page that fails at 0.9 passes at 0.5 (VAL-05).
- Fuzz-light: degenerate inputs (empty blocks, huge token count) do not throw (VAL-03).
- **Source-blindness:** identical result whether `pc.source === "llm"` or `"deterministic"`.

---

## Shared Patterns

### Pure-function discipline (applies to ALL Phase 4 source files except `provider-anthropic.ts`)

**Source:** `src/triage/pua.ts:14-38` + `src/extract/raw-page.ts:56-79` + Phase 3 PATTERNS.md §"Pure-function discipline".

**Rules to enforce in `src/llm/{schema,system-prompt,map-to-page}.ts` and `src/validate/*`:**
1. No `import "pdfjs-dist"` anywhere in `src/llm/` or `src/validate/`. (Project-wide rule from CLAUDE.md — only `src/extract/pdfjs-loader.ts` imports pdfjs.)
2. No module-scope mutable state. Defaults are `as const` literals (mirrors `TRIAGE_DEFAULTS`, `DETERMINISTIC_DEFAULTS`).
3. No `console.*` or direct `pino` import. (Phase 4 is pre-orchestration; logging is Phase 5.)
4. Compile regexes ONCE at module scope (precedent: `raw-page.ts:76-77`, `triage/pua.ts`).
5. Guard `unknown` inputs (e.g., post-Zod-parse data is typed; pre-parse data must be `unknown`-handled).

**Exception:** `provider-anthropic.ts` performs network I/O (the LLM call). It's still pure in the "same input → same output" sense given a mocked model. Module-scope `const TOOL = { ... }` is fine (constant).

### Discriminated-union exhaustiveness

**Source:** `src/generate/render-block.ts:107-109` + `src/ast/types.ts:59` `assertNever` export + Phase 3 PATTERNS.md §"Discriminated-union exhaustiveness".

**Apply to:** every `switch (b.type)` in `src/llm/map-to-page.ts`:
```ts
import { assertNever } from "../ast/index.js";
// ...
default:
  return assertNever(b);
```

### Test-file conventions

**Source:** `src/triage/pua.test.ts:1-3` (vitest scaffolding) + `src/extract/extract.test.ts:1-7` (path resolution).

**Rules (apply to every Phase 4 `*.test.ts`):**
- `import { describe, expect, it } from "vitest";` (add `vi` only where mocking).
- Co-located: `*.test.ts` lives next to the module under test.
- Path resolution: `path.resolve(import.meta.dirname, "../../tests/fixtures/...")`.
- Fixtures under `tests/fixtures/<kind>/` with `MANIFEST.md` entry (one line provenance).
- Opt-in network tests: `describe.skipIf(!process.env.ANTHROPIC_API_KEY)(...)`.

### Module barrel discipline

**Source:** `src/triage/index.ts` (the closest peer barrel) + Phase 3 PATTERNS.md §"Module barrel discipline".

- One export per line; `export { X }` vs `export type { Y }` separated.
- Always `.js` extension (NodeNext ESM).
- Header JSDoc explaining internal-only status (Phase 5 owns `src/index.ts`).
- Phase 4 does NOT modify `src/index.ts`.

### Default values via `as const satisfies`

**Source:** `src/triage/options.ts:34-42`, `src/deterministic/options.ts:19-31`.

```ts
export const X_DEFAULTS = { ... } as const satisfies Required<XOptions>;
```

Use in `src/validate/validate-page.ts` for the threshold defaults block (typing the `lengthRatioRange` tuple may need `[number, number]` annotation since `as const` would narrow to readonly tuple).

### Typed-error pattern (DO NOT USE this phase)

**Source:** `src/extract/errors.ts:1-22` — the project's typed-error template.

**Rule for Phase 4:** **do NOT create new error classes.** CONTEXT explicitly defers project-owned error normalization to Phase 6 (LLM-11). Plain `throw new Error(...)` for the missing-key / missing-tool-call branches. LangChain errors propagate as-is.

---

## No Analog Found

Files / behaviors with no close in-tree match — planner should reference RESEARCH.md sections:

| File / behavior | Why no analog | RESEARCH reference |
|---|---|---|
| `vi.mock("@langchain/anthropic", () => ...)` | First mocked-dependency test in the repo | §"Code Examples → Mock-based unit test for `convertPage`" |
| `describe.skipIf(!process.env.ANTHROPIC_API_KEY)` | First opt-in network test | §"Test strategy" + §"Validation Architecture" |
| `bindTools([tool], { tool_choice: "submit_page" })` invocation | First LangChain.js usage in the repo | §"Pattern 2" + Assumption A1 |
| Typed `HumanMessage` content blocks (`{type:"image", source_type:"base64", data, mimeType}`) | First vision API call | §"Pattern 2" + Pitfall 3 |
| `SYSTEM_PROMPT` three-rule prompt body | First LLM prompt constant | RESEARCH §"System Prompt Design" + CONTEXT §"System prompt (LLM-02)" |
| LCS DP (O(m·n) integer rolling row) | First sequence-similarity algorithm | §"Code Examples → LCS length" |
| Numeric multiset equality | First multiset-comparison helper | §"Code Examples → Numeric multiset equality" |
| `pageContentToText(pc)` flattener for validator input | First AST→string flattener | §"Code Examples → pageContentToText" |
| `tests/fixtures/png/single-page.png` (live-test fixture) | First PNG fixture (existing fixtures are PDF) | RESEARCH Open Question 4 |

For each: planner cites the RESEARCH §-number in the PLAN action; unit/snapshot tests cover the positive path; no need to recapitulate the algorithm in the plan body — reference is sufficient.

---

## Cross-CONTEXT / RESEARCH delta to surface in plans

The planner MUST flag these CONTEXT-vs-RESEARCH deltas in the plan body so the executor sees them at execution time:

1. **Model id:** CONTEXT `claude-sonnet-4-5` → RESEARCH `claude-sonnet-4-6` (RESEARCH Pitfall 2). Use `claude-sonnet-4-6`.
2. **LangChain pins:** CONTEXT `^0.3.x` → RESEARCH `@langchain/anthropic@^1.3.0`, `@langchain/core@^1.1.0` (RESEARCH Pitfall 1). Use `^1.3` / `^1.1`. (Also: a `pnpm add` step is required — RESEARCH §"Installation".)
3. **Vision content shape:** CONTEXT silent; RESEARCH locks `{type:"image", source_type:"base64", data, mimeType}` (NOT the legacy `image_url` form). (RESEARCH Pitfall 3.)
4. **`tool_choice` form:** RESEARCH locks string-form `{ tool_choice: "submit_page" }` (Assumption A1) — verify at unit-test time; fallback to typed-object form `{ type:"tool", name:"..." }` if it fails.

---

## Metadata

- **Analog search scope:** `src/ast/`, `src/extract/`, `src/triage/`, `src/deterministic/`, `src/generate/`, `src/pipeline/`, `tests/fixtures/`, Phase 3 PATTERNS.md.
- **Files scanned:** 12 source files + 6 test files + Phase 3 plans/patterns.
- **Strongest analog module:** `src/triage/` (matches Phase 4 module shape exactly — internal-only, pure, options bag, structured result, skip/override precedence, co-located tests).
- **Pattern extraction date:** 2026-05-12.

## PATTERN MAPPING COMPLETE
