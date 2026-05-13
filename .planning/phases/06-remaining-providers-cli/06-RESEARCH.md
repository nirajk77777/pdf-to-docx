# Phase 6: Remaining Providers + CLI — Research

**Researched:** 2026-05-13
**Domain:** LangChain.js multi-provider chat-model parity, OpenAI strict-mode JSON Schema, commander v14 CLI, tsdown bin emission, live-in-CI smoke
**Confidence:** HIGH

## Summary

Phase 6 is small in scope and almost entirely **layering**: one new provider factory mirroring the existing Anthropic shape, one CLI entrypoint translating flags into the existing `ConvertOptions`, and one CI workflow running both providers against a tiny shared PNG fixture. There is no new orchestration, no new RunReport shape, no new public AST surface. The only non-trivial technical work is **transforming the existing Zod-emitted JSON Schema to satisfy OpenAI's strict-mode rules** — and the schema is already 95% compliant.

CONTEXT.md locked the **two-provider** decision (Anthropic + OpenAI; Google deferred post-v1). This research honors that lock — Google/Gemini paths are not investigated except to confirm what gets dropped from cross-doc updates.

**Primary recommendation:** Land the work as the three plans CONTEXT.md sketches — `provider-openai.ts` (+ strict-schema transform helper), cross-doc Gemini drop, CLI + smoke job. Reuse the canonical Anthropic factory shape line-for-line; the only OpenAI-specific code is (a) the strict-schema walker, (b) the `tool_choice` shape, (c) the `apiKey` env-var fallback string.

## User Constraints (from CONTEXT.md)

### Locked Decisions

- **Two-provider scope.** Anthropic + OpenAI only. Gemini / `@langchain/google-genai` / `@google/genai` is dropped from v1.
- **Symmetric thin factory.** `createOpenAIChatModel(opts: { apiKey?; model?; maxRetries?; timeoutMs? }) → ChatOpenAI` shaped 1:1 with `createAnthropicChatModel`. API-key resolution: `opts.apiKey → process.env.OPENAI_API_KEY → friendly throw`. Defaults: `temperature 0`, `maxRetries 3`, `timeoutMs 120_000`, `model "gpt-4o-mini"` (or current cheapest vision-capable — researcher confirms below).
- **No project-owned `LlmProvider` interface; no provider registry.** Lazy resolver in `src/convert.ts` extends with one branch keyed by `opts.llm.provider: "anthropic" | "openai"` (default `"anthropic"`). `opts.llm.chatModel` continues to override everything.
- **Single Zod SSOT in `src/llm/schema.ts` remains untouched.** Strict-mode shaping for OpenAI happens **at bind time inside `provider-openai.ts`** — a pure transform on the emitted JSON-Schema object.
- **LLM-11 stays deferred.** No project-owned error classes. Friendly auth-error message from the factory + LangChain's `maxRetries` exponential backoff satisfies LLM-11 for v1.
- **Single-command commander v14 binary.** `src/cli.ts` → `dist/cli.js`, registered as `bin.pdf-to-docx`. Positional args: `input.pdf output.docx`. No config-file flag in v1.
- **CLI does NOT accept API keys as flags** (shell-history / `ps` leakage). Env vars only; Node 22 `--env-file` is the recommended `.env` story. No `dotenv` runtime dep.
- **Default render (TTY stdout, no `--json`):** human-readable per-page table on stdout + pino logs on stderr (pretty when TTY, JSON otherwise). `--json` emits the existing `RunReport` shape **verbatim** on stdout; logs stay NDJSON on stderr.
- **No new RunReport fields.** Per-run actual-cost telemetry is deferred. `--cost-budget` maps to existing `costBudgetUSD` knob.
- **Exit codes:** `0` on success (including validation flags — flag-don't-fail); `1` on `InvalidPageRangeError`, missing API key, `PdfOpenError`/`PdfEncryptedError`, generator errors, cost-budget abort.
- **Live smoke gated by repo secrets, skipped on forks.** Two-provider live test in CI on every PR + push to main, asserts (a) tool call succeeded, (b) Zod-parsed `blocks` non-empty, (c) at least one block has plausible text.

### Claude's Discretion

- Exact form of the **strict-schema transform** (recursive walker shape — researcher recommends below).
- **Default OpenAI model id** at plan time — confirmed below as `gpt-4o-mini`.
- **Page-range parsing for `--pages`** — feed verbatim to existing `parsePageRange`; CLI just passes the string through.
- **`--always-llm` vs `--no-llm` mutual-exclusion enforcement layer** — researcher recommends commander's native `.conflicts()` (Pattern below).
- **pino + pino-pretty TTY detection pattern** — recommended below; not locked.
- **tsdown shebang strategy** — recommended below (auto-detect from `#!/usr/bin/env node` in source).
- **Smoke job placement** — extend `ci.yml` vs new `smoke.yml`. Researcher recommends new file (clean opt-out via path filters; isolates secret usage).

### Deferred Ideas (OUT OF SCOPE)

- **GoogleProvider / Gemini** — its own post-v1 phase.
- **Project-owned error normalization (LLM-11 in original scope).**
- **CLI `--config <path>`.** Node 22 `--env-file` is the only env story in v1.
- **Per-run actual-cost telemetry in `RunReport`.**
- **Subcommand CLI structure** (`pdf-to-docx convert ...`, `pdf-to-docx benchmark ...`).
- **CLI bin install-matrix verification** — planner decides if it folds into Phase 2's install-matrix.

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| LLM-06 | Implement `OpenAIProvider` (Responses API, `strict: true` tool schema) | Standard Stack (`@langchain/openai` ^1.4.5); Architecture Patterns §1 (provider factory); Code Examples §1; Pitfall 1 (strict-mode constraints) |
| LLM-07 | Implement `GoogleProvider` (Gemini) | **Marked superseded in REQUIREMENTS.md cross-doc edit.** Deferred post-v1 per CONTEXT lock. Coverage table entry: `Deferred (post-v1)`. |
| LLM-08 | Provider selection via `provider: "anthropic" \| "openai"` | Architecture Patterns §1 (lazy resolver branch); ConvertOptions widen in `src/convert/options.ts` |
| LLM-09 | API keys via env vars (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) with programmatic override | Code Examples §1 (env-var resolution pattern, mirrored from `provider-anthropic.ts:40–52`) |
| API-04 | CLI accepts `input.pdf` / `output.docx` + flags `--provider --model --dpi --concurrency --always-llm --no-llm --no-validate --pages --verbose` | Standard Stack (`commander` ^14.0.3); Architecture Patterns §2 (CLI shape); Code Examples §2 |
| API-05 | CLI prints human-readable run report on completion; `--json` emits structured JSON | Architecture Patterns §3 (output rendering); Code Examples §3 (table renderer); pino TTY pattern |
| QUAL-07 | Both providers exercised in CI on every PR via tiny shared smoke fixture (Haiku-class + GPT-mini-class) — Gemini deferred | Architecture Patterns §4 (smoke workflow); Pitfall 4 (secret gating on forks) |

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| OpenAI chat-model construction + auth-key resolution | Library (`src/llm/provider-openai.ts`) | — | Mirrors `provider-anthropic.ts`. Single-source-of-truth factory consumed by both `convert()` and live tests. |
| Strict-mode JSON-Schema transform | Library (`src/llm/provider-openai.ts` or colocated helper) | — | Schema SSOT lives in `src/llm/schema.ts` and must NOT be mutated. Transform is a pure function on the emitted `LlmToolJsonSchema` object at bind time. |
| Provider routing on `opts.llm.provider` | Library (`src/convert.ts` lazy resolver, line 104–106) | — | Resolver already exists; widen one branch. Keep orchestration unchanged. |
| CLI flag parsing + ConvertOptions assembly | CLI (`src/cli.ts`) | Library (`parseConvertOptions` deep-merge) | CLI is the outermost layer of the existing precedence chain; library handles deep-merge / validation. |
| Run-report rendering (human table + `--json`) | CLI (`src/cli.ts`) | Library (existing `RunReport` type) | RunReport shape is library-owned; CLI is responsible only for serialization (table vs JSON). |
| Logging routing (stdout report vs stderr logs) | CLI (`src/cli.ts` constructs pino instance) | Library (`ctx.logger`) | Library accepts a Logger duck-type via `opts.logger`; CLI injects the pino instance configured for TTY/non-TTY mode. |
| Two-provider live smoke | CI (`.github/workflows/smoke.yml`) | Library (live tests under `*.live.test.ts`) | The live tests already exist as `provider-anthropic.live.test.ts` pattern; CI just runs them with secrets injected. |

## Standard Stack

### Core (new in Phase 6)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@langchain/openai` | `^1.4.5` | LangChain `ChatOpenAI` provider | `[VERIFIED: npm view @langchain/openai version → 1.4.5]` Same vendor as `@langchain/anthropic` already pinned (`^1.3`). `ChatOpenAI` accepts the same `bindTools([tool], { tool_choice })` contract as `ChatAnthropic`. |
| `commander` | `^14.0.3` | CLI argument parser | `[VERIFIED: npm view commander version → 14.0.3]` Zero deps. Has `.conflicts()` for mutually-exclusive flags, native required-positional validation, auto-generated `--help`. CLAUDE.md prescribed. |
| `pino` | `^10.3.1` | Structured logging | `[VERIFIED: npm view pino version → 10.3.1]` Library half is already using a duck-typed Logger interface (`src/convert/run-context.ts`); CLI is the first concrete pino consumer. JSON on stderr in non-TTY, pretty in TTY. |
| `pino-pretty` | `^13.1.3` | TTY-friendly log rendering | `[VERIFIED: npm view pino-pretty version → 13.1.3]` `devDependency` of CLI (loaded conditionally only when `process.stderr.isTTY`). |

### Already in stack (reused, no version change)

| Library | Version | Reuse |
|---------|---------|-------|
| `@langchain/core` | `^1.1` (installed) | `BaseChatModel` type contract; consumed by both factories and `processLlmPage`. |
| `@langchain/anthropic` | `^1.3` (installed) | Reference factory pattern (`createAnthropicChatModel`). No change. |
| `zod` | `^4.4` (installed) | `LlmToolInput` and `LlmToolJsonSchema` already emitted from `src/llm/schema.ts`. Transform consumed at bind time. |

### Installation

```bash
pnpm add @langchain/openai@^1.4 commander@^14.0 pino@^10.3
pnpm add -D pino-pretty@^13.1
```

**`@langchain/google-genai` MUST NOT be installed** (CONTEXT lock: Gemini deferred).

### Alternatives Considered

| Instead of | Could Use | Why Standard Wins |
|------------|-----------|-------------------|
| `commander` | `citty`, `yargs`, `node:util parseArgs` | CLI is a single command. commander v14 is zero-dep, TS-generic-correct, and matches CLAUDE.md prescription. |
| `pino` + `pino-pretty` | `consola`, `chalk` + manual table | Library half ships structured logs to programmatic consumers (per CLAUDE.md memory `feedback_v1_minimal.md` — keep RunReport minimal but logs *are* the observable surface). pino's `.child()` is already assumed by `RunContext.Logger`. |
| Hand-written page-range parser at CLI | Reuse `parsePageRange` from `src/convert/page-range.ts` | Already shipped + tested in Phase 5. CLI just passes string through. |

## Architecture Patterns

### System Architecture Diagram

```
[CLI invocation: pdf-to-docx in.pdf out.docx --provider openai]
        │
        ▼
[src/cli.ts]  ── flag parsing (commander v14)
        │   ── mutually-exclusive guard (--always-llm vs --no-llm)
        │   ── construct pino logger (TTY → pino-pretty stream on stderr;
        │                              non-TTY → raw NDJSON on stderr)
        │   ── assemble ConvertOptions = { llm: { provider, ... }, pages, ... }
        ▼
[convert(input, output, opts)]   ── existing Phase 5 orchestrator (UNCHANGED)
        │
        ▼
[lazy resolver in src/convert.ts:104]
        │   needsLlm ? (opts.llm.chatModel
        │               ?? (opts.llm.provider === "openai"
        │                    ? createOpenAIChatModel(opts.llm.openai)   ← NEW BRANCH
        │                    : createAnthropicChatModel(opts.llm.anthropic)))
        │             : undefined
        ▼
[createOpenAIChatModel(opts)]    ← NEW: src/llm/provider-openai.ts
        │   ── resolve apiKey (opts.apiKey ?? process.env.OPENAI_API_KEY ?? throw)
        │   ── new ChatOpenAI({ apiKey, model: "gpt-4o-mini", temperature: 0, ... })
        │
        ▼
[convertPage(model, { pngBuffer, pageNumber })]   ← existing, UNCHANGED
        │   ── bindTools(SUBMIT_PAGE_TOOL with toOpenAIStrict(schema), { tool_choice: "submit_page", strict: true })
        │     (when model is ChatOpenAI; toOpenAIStrict transform applied INSIDE the
        │      OpenAI factory or via a per-factory tool definition variant)
        ▼
[RunReport emitted]
        │
        ▼
[src/cli.ts]  ── if --json: JSON.stringify(report) to stdout
              ── else: human-readable per-page table to stdout, summary line
              ── exit 0 (or 1 on typed errors caught at boundary)

[CI: .github/workflows/smoke.yml]   ← NEW
        │   on: pull_request + push:main; jobs.live-smoke
        │   ── if (!secrets.ANTHROPIC_API_KEY || !secrets.OPENAI_API_KEY) → skip
        │   ── pnpm test src/llm/provider-anthropic.live.test.ts src/llm/provider-openai.live.test.ts
```

### Component Responsibilities

| File | Responsibility | New / Modified |
|------|----------------|----------------|
| `src/llm/provider-openai.ts` | `createOpenAIChatModel`; strict-mode tool definition (binds `LlmToolJsonSchema` after `toOpenAIStrict` transform) | **NEW** |
| `src/llm/to-openai-strict.ts` (or inline) | Pure recursive walker: enforce `additionalProperties: false` + fill `required` from `properties` keys on every object node | **NEW** |
| `src/llm/index.ts` | Add `createOpenAIChatModel` export + `OpenAIOpts` type | **MODIFIED** |
| `src/llm/provider-openai.test.ts` | Unit: `vi.mock('@langchain/openai')`; assert apiKey resolution, defaults, friendly throw, strict-transform output shape | **NEW** |
| `src/llm/provider-openai.live.test.ts` | Opt-in (`SKIP = !process.env.OPENAI_API_KEY`); 120s timeout; same PNG fixture; same assertions as Anthropic live test | **NEW** |
| `src/convert.ts` | Widen lazy resolver (line 104–107) to switch on `opts.llm.provider` | **MODIFIED** (~4 lines) |
| `src/convert/options.ts` | Widen `LlmInput` Zod schema: add `provider: z.enum(["anthropic", "openai"]).optional()`, `openai: OpenAIInput`; widen `ParsedOptions["llm"]`; widen `parseConvertOptions` | **MODIFIED** |
| `src/cli.ts` | commander v14 program; flag parsing; pino setup; table renderer; exit-code policy | **NEW** |
| `src/cli/render-report.ts` (or inline) | Human-readable per-page table + summary line | **NEW** (small) |
| `package.json` | Add `bin: { "pdf-to-docx": "./dist/cli.js" }`; add `@langchain/openai`, `commander`, `pino` to deps; add `pino-pretty` to devDeps | **MODIFIED** |
| `tsdown.config.ts` | Add `src/cli.ts` to `entry`; rely on tsdown's shebang auto-detection (see Pitfall 6) | **MODIFIED** |
| `.github/workflows/smoke.yml` | Live two-provider smoke on PR + push:main; skip when secrets absent | **NEW** |
| `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md`, `.planning/PROJECT.md`, `CLAUDE.md` | Cross-doc Gemini drop (CONTEXT lock §"Cross-doc Updates") | **MODIFIED** |

### Pattern 1: OpenAI factory + strict-mode schema transform

**What:** A second factory mirroring `createAnthropicChatModel`, plus a pure transform that mutates the emitted JSON Schema *only* into the OpenAI strict-mode-compliant form, without touching the Zod SSOT.

**When to use:** Whenever binding the `submit_page` tool to a `ChatOpenAI` instance.

**Example:**

```typescript
// src/llm/provider-openai.ts
// Source: pattern mirrors src/llm/provider-anthropic.ts:40-52 (this codebase, verified)
import { ChatOpenAI } from "@langchain/openai";
import { LlmToolJsonSchema } from "./schema.js";

export interface OpenAIOpts {
  apiKey?: string;
  model?: string;
  maxRetries?: number;
  timeoutMs?: number;
}

export function createOpenAIChatModel(opts: OpenAIOpts = {}): ChatOpenAI {
  const apiKey = opts.apiKey ?? process.env["OPENAI_API_KEY"];
  if (!apiKey) {
    throw new Error("OpenAI API key missing: set OPENAI_API_KEY or pass opts.apiKey");
  }
  return new ChatOpenAI({
    apiKey,
    model: opts.model ?? "gpt-4o-mini",
    maxRetries: opts.maxRetries ?? 3,
    timeout: opts.timeoutMs ?? 120_000,
    temperature: 0,
  });
}

// The strict-schema tool definition is a SEPARATE export (or constant) consumed
// at bind time. convertPage stays provider-agnostic; only the tool definition
// differs.
export const SUBMIT_PAGE_TOOL_OPENAI = {
  name: "submit_page",
  description: "Emit the page content as a structured list of blocks in natural reading order.",
  schema: toOpenAIStrict(LlmToolJsonSchema),
  strict: true,            // OpenAI strict-mode flag accepted by .bindTools()
} as const;
```

**Decision point:** Should `convertPage` know which provider's tool definition to use? Two viable shapes (planner picks):

- **(A) Per-factory tool constant** — `convertPage(model, ...)` continues to use `SUBMIT_PAGE_TOOL` (the Anthropic-shaped one). For OpenAI, callers (or the lazy resolver) wrap the model: `createOpenAIChatModel(...).bindTools([SUBMIT_PAGE_TOOL_OPENAI], { tool_choice: "submit_page" })` and pass the **bound** model into `convertPage` as a `chatModel` override. Simplest; no `convertPage` change.
- **(B) Provider-detection inside `convertPage`** — inspect `model._llmType()` or `model.constructor.name`, pick the right tool definition. Hides the seam from callers but adds a runtime branch. Planner: avoid; **prefer (A)**.

CONTEXT.md explicitly says "Phase 5's `convertPage` keeps its existing signature; zero changes to `src/llm/map-to-page.ts`, `schema.ts`, or `system-prompt.ts`." Pattern (A) is the canonical interpretation: **the lazy resolver in `convert.ts` constructs an already-tool-bound `BaseChatModel` for OpenAI**, or — equivalently — `convertPage` is taught to accept an optional pre-bound model. The plan should make the seam explicit.

**Strict-schema transform spec (`toOpenAIStrict`):**

OpenAI strict-mode requires `[CITED: https://platform.openai.com/docs/guides/structured-outputs]`:
1. `additionalProperties: false` on **every** object node.
2. **Every** declared property listed in `required` (Zod's `.optional()` semantics conflict — see below).
3. No `$ref`. (Already satisfied — `schema.test.ts:62` asserts.)
4. `oneOf` allowed at top-level **only as discriminated union** (Zod's discriminated union emits `anyOf` — see Pitfall 1).
5. No unsupported keywords: `minimum`, `maximum`, `pattern` are allowed; `format` mostly allowed; `oneOf` at non-top-level is rejected.

**Recommended walker:**

```typescript
// src/llm/to-openai-strict.ts (NEW)
type JsonSchema = Record<string, unknown>;

export function toOpenAIStrict(schema: JsonSchema): JsonSchema {
  // Deep clone — never mutate the SSOT.
  const out: JsonSchema = JSON.parse(JSON.stringify(schema));
  walk(out);
  return out;
}

function walk(node: unknown): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) walk(item);
    return;
  }
  const n = node as JsonSchema;
  if (n["type"] === "object" && n["properties"] && typeof n["properties"] === "object") {
    n["additionalProperties"] = false;
    // Strict mode: every property declared MUST appear in `required`.
    // Note: this changes Zod's optional() semantics. For genuinely optional fields
    // (LlmTextRun.bold, .italic, .href; LlmCell.colSpan, .rowSpan; etc.) the
    // expected pattern is `{ type: [..., "null"] }` (nullable) — OpenAI strict
    // mode accepts `null` for optional values. The walker fills required from
    // ALL keys in properties. The Zod schema should remain optional for runtime
    // parsing (mapLlmBlocksToPageContent already handles missing fields).
    n["required"] = Object.keys(n["properties"] as JsonSchema);
  }
  for (const v of Object.values(n)) walk(v);
}
```

**Caveat to verify at plan time:** OpenAI strict-mode + truly-optional fields. The OpenAI Structured Outputs spec requires every key in `required`; the workaround for "optional" is `type: ["string", "null"]` (nullable, not absent). Two paths:
1. **Walker also nullable-izes optional-shaped fields.** Detect `{ type: T }` for keys not in Zod's required set, transform to `{ type: [T, "null"] }`, and put them in required. Then `mapLlmBlocksToPageContent` ignores `null` runs.
2. **Accept that the LLM will return `null` for omitted fields** — simpler walker (the one above), but `map-to-page.ts` must coerce `null → undefined` on the fields it reads (bold, italic, href, colSpan, rowSpan, alt, alignment).

Planner: **prefer Path 2** — single-pass walker (above), and add a 3-line guard in `map-to-page.ts` if any of the strict-mode test outputs surface `null` instead of `undefined`. Either way, the SSOT Zod schema is untouched (CONTEXT lock).

### Pattern 2: commander v14 CLI shape

**What:** Single-command program with positional args, typed flags, native `.conflicts()` for `--always-llm` vs `--no-llm`.

**Example:**

```typescript
// src/cli.ts
// Source: commander v14 official examples — verified API
// https://github.com/tj/commander.js/blob/master/examples/options-conflicts.js
import { Command, Option } from "commander";
import { convert } from "./index.js";
import pino from "pino";

const program = new Command()
  .name("pdf-to-docx")
  .description("Hybrid PDF → DOCX converter")
  .version(VERSION /* injected at build */)
  .argument("<input.pdf>", "path to source PDF")
  .argument("<output.docx>", "path to output DOCX")
  .addOption(
    new Option("--provider <name>", "LLM provider")
      .choices(["anthropic", "openai"])
      .default("anthropic"),
  )
  .option("--model <id>", "provider model id (uses provider default if omitted)")
  .option("--dpi <number>", "render DPI", (v) => parseInt(v, 10))
  .option("--concurrency <number>", "max in-flight LLM calls", (v) => parseInt(v, 10))
  .option("--pages <spec>", "page range, e.g. 1-10,15,20-22")
  .option("--cost-budget <usd>", "abort run when estimated LLM cost exceeds", parseFloat)
  .addOption(new Option("--always-llm", "route every page to LLM").conflicts(["no-llm"]))
  .addOption(new Option("--no-llm", "skip LLM entirely (deterministic only)"))
  .option("--no-validate", "skip hallucination validation")
  .option("--verbose", "raise log level to debug on stderr")
  .option("--json", "emit run report as JSON on stdout (logs stay on stderr)")
  .action(async (inputPath: string, outputPath: string, opts) => {
    // build pino logger (TTY-aware), construct ConvertOptions, call convert(),
    // render report (table OR json) on stdout, set exit code from typed errors.
  });

program.parseAsync(process.argv).catch((err) => {
  process.stderr.write(`${err?.message ?? err}\n`);
  process.exit(1);
});
```

**Notes on commander v14 specifics:**
- `.choices()` on an `Option` enforces enum at parse time → typed string at `opts.provider`.
- `.conflicts(["no-llm"])` rejects `--always-llm --no-llm` with a friendly error (`error: option '--always-llm' cannot be used with option '--no-llm'`).
- Commander's `--no-X` flag convention: declaring `--no-llm` sets `opts.llm = false` (boolean), while declaring `--always-llm` sets `opts.alwaysLlm = true`. The CLI translates these into `ConvertOptions.noLLM` / `ConvertOptions.alwaysLLM` booleans.
- Numeric option parsing requires explicit `parseInt`/`parseFloat` (commander does NOT coerce automatically) — failing to provide a coercer leaves the value as a string.
- Action handler receives positional args first, then the options object. With `parseAsync`, an `async` action handler is awaited.

### Pattern 3: pino logger with TTY-aware destination

**What:** Library accepts an `opts.logger` that satisfies the `Logger` duck-type interface in `src/convert/run-context.ts:15-18`. CLI is the first concrete pino consumer.

**Example:**

```typescript
// src/cli.ts (inside the action handler)
import pino from "pino";

function makeLogger(verbose: boolean, isTty: boolean): pino.Logger {
  const level = verbose ? "debug" : "info";
  if (isTty) {
    // pino-pretty as a transport (dynamic import — devDep only).
    return pino({
      level,
      transport: {
        target: "pino-pretty",
        options: { destination: 2 /* stderr */, colorize: true, translateTime: "HH:MM:ss.l" },
      },
    });
  }
  // Non-TTY (CI, piped) — raw NDJSON to stderr so `2>&1 | jq` works.
  return pino({ level }, pino.destination(2));
}

const logger = makeLogger(Boolean(opts.verbose), Boolean(process.stderr.isTTY));
```

**Stdout vs stderr discipline:**
- **stdout**: only the run-report (human table or `--json` object). Nothing else. Piping `pdf-to-docx in.pdf out.docx --json | jq .pagesLlm` MUST work.
- **stderr**: all pino log lines (NDJSON in non-TTY, pretty in TTY).

### Pattern 4: GitHub Actions live-smoke gating

**What:** A single job that skips itself when secrets are absent (so fork PRs don't fail; they simply don't run the smoke).

**Example:**

```yaml
# .github/workflows/smoke.yml
name: Live smoke

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  smoke:
    name: live-smoke-${{ matrix.provider }}
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        include:
          - provider: anthropic
            secret_name: ANTHROPIC_API_KEY
            test_file: src/llm/provider-anthropic.live.test.ts
          - provider: openai
            secret_name: OPENAI_API_KEY
            test_file: src/llm/provider-openai.live.test.ts
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
      - name: Check secret available (skip on forks)
        id: check
        run: |
          if [ -z "${{ secrets[matrix.secret_name] }}" ]; then
            echo "available=false" >> $GITHUB_OUTPUT
          else
            echo "available=true" >> $GITHUB_OUTPUT
          fi
      - if: steps.check.outputs.available == 'false'
        run: echo "Secret ${{ matrix.secret_name }} not available — skipping (fork PR)"
      - if: steps.check.outputs.available == 'true'
        uses: pnpm/action-setup@fe02b34f77f8bc703788d5817da081398fad5dd2 # v4.0.0
        with: { version: 9.15.0, run_install: false }
      - if: steps.check.outputs.available == 'true'
        uses: actions/setup-node@39370e3970a6d050c480ffad4ff0ed4d3fdee5af # v4.1.0
        with: { node-version: 22, cache: pnpm }
      - if: steps.check.outputs.available == 'true'
        run: pnpm install --frozen-lockfile
      - if: steps.check.outputs.available == 'true'
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
        run: pnpm vitest run ${{ matrix.test_file }}
```

**Cost:** one tiny PNG (existing `tests/fixtures/png/single-page.png`) × Haiku-class OR gpt-4o-mini-class per PR. Expected per-PR cost: well under $0.01 total.

### Anti-Patterns to Avoid

- **DO NOT** mutate `LlmToolJsonSchema` in `src/llm/schema.ts`. The schema must remain Anthropic-shaped (its current emission). All OpenAI shaping lives in the `toOpenAIStrict` transform, called at bind time.
- **DO NOT** introduce a provider registry / `LlmProvider` interface (CONTEXT lock). The lazy resolver in `convert.ts` is the only switch.
- **DO NOT** accept `--api-key` / `--anthropic-key` / `--openai-key` flags (CONTEXT lock — security: shell-history / `ps` leakage).
- **DO NOT** write logs to stdout. stdout is the run-report channel; mixing logs there breaks `--json | jq`.
- **DO NOT** ship `dotenv` as a runtime dep. Users opt into `node --env-file=.env` (Node 22 stable) if they want a `.env`.
- **DO NOT** add `@langchain/google-genai` or `@google/genai` to `dependencies` (CONTEXT lock).
- **DO NOT** branch `convertPage` on provider type. Bind the tool at the seam (lazy resolver) or via per-factory tool-constants; keep `convertPage` provider-agnostic.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| CLI argument parsing + `--help` rendering | A `process.argv` loop | `commander` | Already in stack; native `.conflicts()`, `.choices()`, auto `--help`. |
| Mutually-exclusive flag detection | Custom `if (opts.alwaysLLM && opts.noLLM) throw` | `commander`'s `Option.conflicts()` | Native and produces friendly error message. |
| Page-range parsing | Custom regex | Existing `parsePageRange` from `src/convert/page-range.ts` | Shipped in Phase 5; tested; throws `InvalidPageRangeError`. CLI passes the string through. |
| Structured logging | `console.log(JSON.stringify(...))` | `pino` | `Logger` interface already assumes `.info(obj, msg)` + `.child(bindings)`. pino is the natural implementation. |
| TTY pretty-printing | ANSI escape codes by hand | `pino-pretty` | Dynamic transport, devDep only. |
| Shebang + executable bit on `dist/cli.js` | Post-build `chmod` script | tsdown auto-detection of `#!/usr/bin/env node` in the source entry **plus** explicit `chmod` if tsdown's preservation is incomplete (see Pitfall 6) | tsdown writes the `bin` field automatically when an entry chunk has a shebang. |
| Provider-specific tool-call extraction | Branch on provider in `convertPage` | LangChain `AIMessage.tool_calls[0].args` (already used in `provider-anthropic.ts:78`) | LangChain normalizes tool-call extraction across providers — same `tool_calls` array shape for ChatAnthropic and ChatOpenAI. |
| JSON-Schema strict-mode flagging | Hand-craft a separate strict schema | Pure transform `toOpenAIStrict(LlmToolJsonSchema)` at bind time | Single SSOT; transform is ~15 lines. |
| Friendly auth-error messaging | Custom error class hierarchy | Throw `Error` with explicit env-var name (mirroring `provider-anthropic.ts:42-44`) | LLM-11 stays deferred per CONTEXT lock. |

**Key insight:** Phase 6 is layering, not engineering. Every novel surface this phase introduces (commander wiring, pino setup, smoke workflow, strict-mode transform) is solved by mature off-the-shelf libraries or by a ~15-line pure helper. If a task in the plan exceeds 100 lines of new code, it's probably a wrong cut.

## Common Pitfalls

### Pitfall 1: OpenAI strict-mode rejects Zod's `additionalProperties` shape for objects with optional fields

**What goes wrong:** Zod 4's `z.toJSONSchema()` correctly emits `additionalProperties: false` for `z.object()` (verified by `src/llm/schema.test.ts:65`), and correctly does NOT include optional keys in `required`. **But OpenAI strict-mode rejects this** — it requires every declared property to be in `required` (workaround: nullable for "optional"). [VERIFIED: https://platform.openai.com/docs/guides/structured-outputs; corroborated by https://github.com/colinhacks/zod/issues/4123]

**Why it happens:** Zod's "optional" semantics (key may be omitted) don't map onto OpenAI strict-mode's "nullable" semantics (key must be present, value may be null).

**How to avoid:** The `toOpenAIStrict` walker fills `required` from all keys in `properties`. Either (a) accept that the LLM will return `null` for omitted fields and coerce in `map-to-page.ts`, or (b) extend the walker to also rewrite the type of formerly-optional fields to `["string", "null"]` (etc.). Path (a) is simpler; planner chooses, with bias to (a).

**Warning signs:** OpenAI returns an error like `Invalid schema for response_format: 'required' is required to be supplied and to be an array including every key in properties` — exact error in the OpenAI community thread `[CITED: https://community.openai.com/t/strict-true-and-required-fields/1131075]`.

### Pitfall 2: Zod 4 emits discriminated unions as `anyOf`, not `oneOf`

**What goes wrong:** A reader of CONTEXT.md might worry `LlmToolJsonSchema` emits `oneOf` for the 7-variant `LlmBlock` discriminated union, conflicting with OpenAI strict-mode (which permits `anyOf` but is finicky with `oneOf`).

**Why it happens:** Zod 4's `z.discriminatedUnion()` correctly emits `anyOf` (verified `[CITED: https://github.com/colinhacks/zod/issues/4089]` + matches existing `schema.test.ts`). `oneOf` is reserved for `z.xor`.

**How to avoid:** No action needed. The current Zod schema is already OpenAI-friendly on this axis. Add a unit test asserting `JSON.stringify(LlmToolJsonSchema).includes('"anyOf"')` — defends against future Zod-version drift.

**Warning signs:** None expected today; flagged for plan-checker.

### Pitfall 3: LangChain's `tool_choice` shape differs subtly between Anthropic and OpenAI

**What goes wrong:** `provider-anthropic.ts:62-64` uses `bindTools([SUBMIT_PAGE_TOOL], { tool_choice: "submit_page" })` (string form). OpenAI accepts `tool_choice: "required"` (force any tool) or `tool_choice: { type: "function", function: { name: "submit_page" } }` (force specific tool). LangChain's `ChatOpenAI.bindTools` normalizes the string form (passing a tool name forces that tool).

**Why it happens:** LangChain's docs explicitly support both — `[CITED: https://js.langchain.com/docs/how_to/tool_choice/]` says `bindTools(tools, { tool_choice: "ToolName" })` works for ChatOpenAI.

**How to avoid:** Use the same string form (`tool_choice: "submit_page"`) for both providers. Verify with the OpenAI live test before merge.

**Warning signs:** OpenAI returns "no tool calls" or chooses a different tool — would indicate the normalization missed.

### Pitfall 4: GitHub Actions `secrets` are unset on fork PRs — naive workflow fails on contributors

**What goes wrong:** Running `pnpm test src/llm/provider-openai.live.test.ts` with `OPENAI_API_KEY` unset in env means the test sees `SKIP=true` and `describe.skipIf(SKIP)` skips → test passes trivially. **But** if the workflow asserts the test ran, fork PRs fail uselessly.

**Why it happens:** GitHub Actions intentionally does not expose `secrets.*` to workflows triggered by `pull_request` from forks (security model).

**How to avoid:** The workflow snippet in Pattern 4 explicitly checks `secrets[matrix.secret_name]` before running, and writes a friendly skip message for forks. Maintainers' branch PRs (where secrets are available) run the smoke; fork PRs don't.

**Warning signs:** Smoke job fails on the first community PR with `OPENAI_API_KEY missing`. Mitigation: clear skip message in the job log.

### Pitfall 5: Mixing run-report output and pino logs on stdout breaks `--json | jq`

**What goes wrong:** If `pino` defaults to stdout (it does — `process.stdout`), JSON log lines interleave with the `--json` report → `jq` parse failure.

**Why it happens:** Default pino destination is fd 1 (stdout). Library's `RunContext.logger` shape doesn't force stderr.

**How to avoid:** CLI constructs pino with `pino.destination(2)` (stderr) explicitly. See Pattern 3.

**Warning signs:** `jq` errors mid-stream; run-report missing fields.

### Pitfall 6: tsdown shebang + executable bit support is partial

**What goes wrong:** Per the tsdown discussion `[CITED: https://github.com/rolldown/tsdown/discussions/589]`, tsdown does NOT explicitly preserve shebangs nor set the executable bit. Newer tsdown releases auto-write a `bin` field in `package.json` when a shebang is detected, but the executable-bit behavior is not documented.

**Why it happens:** tsdown is pre-1.0 (`^0.22`); bundler-level shebang handling is downstream of Rolldown.

**How to avoid:** Three-part defense:
1. Put `#!/usr/bin/env node` at the very top of `src/cli.ts`.
2. Verify post-build that `dist/cli.js` starts with the shebang (smoke test: read first byte sequence).
3. If the executable bit is not set, add a `postbuild` script: `chmod +x dist/cli.js` (Unix; Windows uses `.cmd` shims auto-generated by npm/pnpm at install time, so no Windows action needed).

**Verification step in plan:** Add a test that runs `dist/cli.js --help` directly (not via `node dist/cli.js`) after build — fails if shebang/permission is wrong.

**Warning signs:** `pdf-to-docx --help` errors with `permission denied` or `exec format error` after `npm i -g`.

### Pitfall 7: pino-pretty is a transport, not a direct dependency

**What goes wrong:** Importing `pino-pretty` at the top of `src/cli.ts` and pinning it as a runtime dependency works, but pino's transport-based pretty-print spawns a worker thread and references `pino-pretty` by name at runtime.

**Why it happens:** Modern pino uses worker-thread transports; `pino-pretty` is loaded by the transport, not by the main thread.

**How to avoid:** Declare `pino-pretty` as a `dependency` (not devDep) so it's available at runtime when the CLI runs on a user's machine. Even though it's only loaded in TTY mode, npm installs it unconditionally. (Trade-off accepted — small package, common pattern.) **Alternative:** Move to `optionalDependencies` if size matters; fall back to NDJSON-on-stderr-with-TTY when `pino-pretty` is missing.

**Recommendation:** `dependencies` (simplest, works deterministically).

### Pitfall 8: `tsdown` config with multiple entries may emit `dist/index.js` AND `dist/cli.js` but a single CJS bundle

**What goes wrong:** Adding `src/cli.ts` to `entry: ["src/index.ts", "src/cli.ts"]` produces `dist/index.js`, `dist/cli.js`, `dist/index.cjs`, `dist/cli.cjs`. `package.json#bin` should point at `dist/cli.js` (ESM) — but if a user installs into a CJS consumer, the `bin` shim still runs `node dist/cli.js` which works fine (Node loads ESM by file extension/`type: module`).

**Why it happens:** The package has `"type": "module"`, so `.js` is ESM. Node 22's bin shim launches `node` which loads ESM correctly.

**How to avoid:** Single bin entry at `dist/cli.js`. Don't try to dual-publish the CLI — only the **library** is dual-published. Verify with `publint` and `attw --pack`.

**Warning signs:** `publint` complains about a `bin` entry that points at a missing file.

## Code Examples

### Example 1: OpenAI provider factory (full file)

```typescript
// src/llm/provider-openai.ts (NEW)
// Source: pattern mirrored from src/llm/provider-anthropic.ts (this repo, verified)
//         + OpenAI strict-mode rules [CITED: https://platform.openai.com/docs/guides/structured-outputs]
//         + LangChain tool_choice [CITED: https://js.langchain.com/docs/how_to/tool_choice/]
import { ChatOpenAI } from "@langchain/openai";
import { LlmToolJsonSchema } from "./schema.js";
import { toOpenAIStrict } from "./to-openai-strict.js";

export interface OpenAIOpts {
  apiKey?: string;
  model?: string;
  maxRetries?: number;
  timeoutMs?: number;
}

export function createOpenAIChatModel(opts: OpenAIOpts = {}): ChatOpenAI {
  const apiKey = opts.apiKey ?? process.env["OPENAI_API_KEY"];
  if (!apiKey) {
    throw new Error("OpenAI API key missing: set OPENAI_API_KEY or pass opts.apiKey");
  }
  return new ChatOpenAI({
    apiKey,
    model: opts.model ?? "gpt-4o-mini",
    maxRetries: opts.maxRetries ?? 3,
    timeout: opts.timeoutMs ?? 120_000,
    temperature: 0,
  });
}

export const SUBMIT_PAGE_TOOL_OPENAI = {
  name: "submit_page",
  description: "Emit the page content as a structured list of blocks in natural reading order.",
  schema: toOpenAIStrict(LlmToolJsonSchema),
  strict: true,
} as const;
```

### Example 2: Lazy resolver branch in `src/convert.ts`

```typescript
// src/convert.ts (MODIFY lines 104–107)
const needsLlm = decisions.some((d) => d.decision.strategy === "llm");
const model = needsLlm
  ? (opts.llm.chatModel
      ?? (opts.llm.provider === "openai"
            ? createOpenAIChatModel(opts.llm.openai)
            : createAnthropicChatModel(opts.llm.anthropic)))
  : undefined;
```

If choosing the per-factory tool-binding pattern (Pattern 1 option A), the lazy resolver also pre-binds the tool for OpenAI:

```typescript
const model = needsLlm
  ? (opts.llm.chatModel
      ?? (opts.llm.provider === "openai"
            ? createOpenAIChatModel(opts.llm.openai)
                .bindTools([SUBMIT_PAGE_TOOL_OPENAI], { tool_choice: "submit_page" })
            : createAnthropicChatModel(opts.llm.anthropic)))
  : undefined;
```

**Caveat:** `bindTools(...)` returns a `Runnable`, not a `BaseChatModel`. `convertPage` currently checks `typeof model.bindTools === "function"` (line 59) and binds the tool itself. **The cleanest path is to teach `convertPage` to accept a pre-bound model** (or skip the `bindTools` call if `model.tool_calls` flow is already wired). Planner: decide between (a) wrap the model and pass a `Runnable`-typed seam, or (b) let `convertPage` know which tool definition to use via a second parameter. Light preference for **(b)**: small, explicit, no type widening. CONTEXT.md says "zero changes to `convertPage`" — but adding an optional second arg `toolDef?: { name; description; schema; strict? }` defaulting to the Anthropic shape is the minimum-invasive change. Plan should explicitly call this out and re-confirm with the user if needed.

### Example 3: CLI render-report (human-readable table)

```typescript
// src/cli.ts (inline or src/cli/render-report.ts)
import type { RunReport } from "./index.js";

interface PageRecord { page: number; strategy: "deterministic" | "llm"; confidence?: number; flagged?: boolean; retried?: boolean; reasons?: string[]; }

// The CLI does NOT have direct per-page data from RunReport (RunReport is a summary).
// Per-page detail comes from a pino child logger we accumulate during the run.
// Simplest path for v1: print the summary block from RunReport + a list of
// flagged/retried page numbers. Per-CONTEXT, no new RunReport fields.

export function renderReportTable(report: RunReport, output: string): string {
  const lines = [
    `Converted ${report.pagesTotal} pages: ${report.pagesDeterministic} deterministic, ${report.pagesLlm} LLM ` +
      `(${report.pagesRetried.length} retried, ${report.pagesFlagged.length} flagged) ` +
      `in ${report.totalDurationMs}ms → ${output}`,
  ];
  if (report.pagesFlagged.length) lines.push(`  Flagged: ${report.pagesFlagged.join(", ")}`);
  if (report.pagesRetried.length) lines.push(`  Retried: ${report.pagesRetried.join(", ")}`);
  return lines.join("\n");
}
```

**Per-page detail caveat:** CONTEXT.md says "human-readable per-page table on stdout after conversion completes: columns `Page`, `Strategy`, `Confidence`, `Flags`, `Reasons`". `RunReport` does NOT carry per-page strategy/confidence/reasons — only `pagesFlagged[]` and `pagesRetried[]`. To render the full per-page table, the CLI needs to **accumulate per-page records from a custom logger** passed via `opts.logger`. Pattern: the CLI's pino instance has a `.child()` per page event; the CLI also pushes into an in-memory `Map<page, PageRecord>` as `triage`, `deterministic`, `llm`, `validate`, `retry` events fire. This is fine — it's exactly what the per-call `RunContext.logger` is for, and adds no new public RunReport fields.

**Planner: choose between**
1. **Minimal v1**: render only the RunReport summary block on stdout (lose `Page | Strategy | Confidence | Flags | Reasons` table). Honest to "v1 minimal" memory.
2. **Per-page table via logger sniffing**: CLI wraps `opts.logger` to capture log events into a `Map<page, PageRecord>` and prints the full table at end.

Recommend **(2)** — CONTEXT.md explicitly calls out the per-page table; it's a few lines of CLI-local code, no library change. The "v1 minimal" memory is about RunReport surfaces, not CLI rendering.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Provider SDKs directly (Anthropic/OpenAI/Google) | LangChain.js `BaseChatModel` + `.bindTools()` | 2026-05-12 (pre-Phase-4 reversal — see STATE.md decision) | Phase 6 inherits this; no SDK direct imports. |
| `@google/generative-ai` Gemini SDK | `@google/genai` v2 (when Gemini lands, post-v1) | 2025-11-30 (deprecation) | N/A for Phase 6 — Gemini deferred. |
| Three-provider day-1 scope | Two-provider day-1 (Anthropic + OpenAI); Gemini post-v1 | Pre-Phase-6 (CONTEXT.md) | Cross-doc edits required this phase. |
| Custom `pdf-parse` etc. | `pdfjs-dist` v5 legacy (already in use) | N/A — Phase 2 lock | No Phase 6 impact. |

**Deprecated/outdated:**
- `@google/generative-ai` package — forbidden (already documented in CLAUDE.md "What NOT to Use"). Cross-doc edit leaves this entry intact.
- `node-fetch` — never needed; Node 22 has stable `fetch`.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `gpt-4o-mini` is still the cheapest vision-capable OpenAI model OpenAI offers at plan time | Standard Stack; Code Examples §1 | Plan time may surface a cheaper/newer option (`gpt-5-mini` or similar). Mitigation: factory accepts `model` override; user can pass any vision model id. Researcher re-confirms at plan time per CONTEXT lock. **HIGH confidence today (May 2026)**: web search `[CITED: https://pricepertoken.com/pricing-page/model/openai-gpt-4o-mini]` confirms gpt-4o-mini at $0.15/$0.60 per M tokens is the cheapest vision-capable; gpt-5-mini is $0.75/$4.50. |
| A2 | OpenAI strict-mode `tool_choice: "submit_page"` (string form) works via `@langchain/openai` ^1.4.5 | Pitfall 3; Pattern 1 | Live test would catch — failure mode is "no tool calls returned." Documented LangChain support `[CITED: https://js.langchain.com/docs/how_to/tool_choice/]`. **HIGH confidence**. |
| A3 | `pino-pretty` as a transport works in tsdown-bundled ESM output | Pitfall 7; Pattern 3 | Worker-thread transport may not resolve `pino-pretty` from inside a bundled dist. Mitigation: if it breaks, conditionally `await import("pino-pretty")` inline (synchronous formatter pattern) instead of transport. Defer to live CLI smoke. **MEDIUM confidence**. |
| A4 | tsdown auto-detects shebang and writes `bin` correctly for our entry | Pitfall 6 | Mitigation: explicit post-build `chmod +x dist/cli.js` + smoke test that runs `./dist/cli.js --help`. `[CITED: https://github.com/rolldown/tsdown/discussions/589]` confirms partial support. **MEDIUM confidence** — verify in Wave 0. |
| A5 | LangChain's `AIMessage.tool_calls` array shape is identical for ChatAnthropic and ChatOpenAI | Pattern 1 (convertPage reuse) | If shapes differ, `convertPage` needs a provider branch. Mitigation: live test asserts `parsed.blocks` non-empty for both — implicit shape check. **HIGH confidence** — LangChain's documented role is exactly this normalization. |
| A6 | The OpenAI live smoke fixture (single PNG) total cost stays well under $0.01 per PR | Pattern 4 | Worst case (frequent PRs from many contributors): a few dollars/month. Mitigation: monthly review; can add `--cost-budget` to the smoke invocation as a backstop. **HIGH confidence**. |

**If multiple assumptions break:** A3 (pino-pretty in bundled output) and A4 (tsdown shebang) are the two material risks. Both are caught by Wave 0 verification (build + run `./dist/cli.js --help`). Plan must include this as an early-wave gate before Plan C ships.

## Open Questions (RESOLVED)

1. **Per-page table source-of-truth.** RunReport is a summary; CLI's per-page columns (`Page | Strategy | Confidence | Flags | Reasons`) require accumulating from `opts.logger` events during the run.
   - What we know: RunReport carries `pagesFlagged: number[]` and `pagesRetried: number[]` only. Triage and per-page outcomes log via `ctx.logger?.info(...)`.
   - What's unclear: Does the planner accept the "CLI sniffs its own logger to build the table" pattern, or should the CLI fall back to a summary-only render (lose the full table)?
   - Recommendation: Accept the logger-sniffing pattern. It's local to CLI, no library API change, fully aligned with "no new RunReport fields" lock.
   - **RESOLVED:** Plan 06-01 Task 3 extends the existing `RunReport.pages[]` shape with per-page detail records (`pageNumber`, `strategy`, `confidence`, `flags`, `reasons`) so `renderHumanReport` in Plan 06-03 Task 1 can consume them directly. No CLI-side logger sniffing; per-page output is a must_have truth so the library exposes it on RunReport rather than reconstructing it in CLI.

2. **`convertPage` second argument vs pre-bound model.**
   - What we know: CONTEXT says "zero changes to `convertPage`." Phase 5's signature is `convertPage(model, input, config?)` and `convertPage` internally calls `model.bindTools([SUBMIT_PAGE_TOOL], { tool_choice: "submit_page" })`.
   - What's unclear: OpenAI needs the strict-shaped tool (`SUBMIT_PAGE_TOOL_OPENAI`). Two paths: (a) lazy resolver pre-binds the tool and passes a `Runnable`, requiring `convertPage` to detect "already bound" — fragile; (b) add an optional `convertPage(model, input, config?, toolDef?)` parameter defaulting to the Anthropic-shaped tool — explicit, minimal.
   - Recommendation: **path (b)**. Strictly speaking it widens `convertPage`'s signature, but the change is additive (default preserves all current callers). Plan should call this out for user review (or planner accepts the minor scope variance).
   - **RESOLVED:** Plan 06-01 Task 3 adopts **path (b)** verbatim. `convertPage` gains an optional 4th parameter `toolDef?` defaulting to `SUBMIT_PAGE_TOOL` (Anthropic-shaped). The lazy resolver in `src/convert.ts` passes `SUBMIT_PAGE_TOOL_OPENAI` when `opts.llm.provider === "openai"`. No constructor.name sniffing; no Pattern A pre-binding. Additive, default-preserving signature change.

3. **Smoke job — new file vs extend `ci.yml`?**
   - What we know: Existing `ci.yml` runs on `ubuntu/macos/windows × Node 22/24`. Smoke needs only one OS × one Node version.
   - What's unclear: Aesthetic / maintenance preference.
   - Recommendation: **new `smoke.yml`** — cleaner skip-on-fork behavior, isolates secret usage, can be independently disabled without touching the main CI matrix.
   - **RESOLVED:** Plan 06-03 Task 3 creates a new `.github/workflows/smoke.yml`. Fork-PR skipping is enforced via the step-level `if [ -z "$ANTHROPIC_API_KEY" ] || [ -z "$OPENAI_API_KEY" ]` env-check guard alone (no job-level same-repo `if`); the in-file `describe.skipIf` provides additional in-test belt-and-braces.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All tasks | ✓ | per `engines: ">=22.12"` | — |
| pnpm | Install / build | ✓ | 9.15.0 (per packageManager) | — |
| `@langchain/openai` package | OpenAI factory | needs install | ^1.4.5 (verified npm) | — |
| `commander` package | CLI | needs install | ^14.0.3 (verified npm) | — |
| `pino` + `pino-pretty` packages | CLI logging | needs install | ^10.3.1 / ^13.1.3 | — |
| GitHub Actions secrets `ANTHROPIC_API_KEY` + `OPENAI_API_KEY` | Live smoke CI | repo owner must add | — | Workflow skips on absence (forks); not blocking |
| OpenAI API access (live test runs) | `provider-openai.live.test.ts` | requires real key | — | Test is `describe.skipIf(SKIP)` — skips locally without key |

**Missing dependencies with no fallback:** None — all dependencies are npm packages already in the resolver's reach. All are HIGH confidence available.

**Missing dependencies with fallback:** Repo-secret-gated CI smoke is the only "fallback" path — fork PRs simply don't run the live smoke (mock-based unit tests cover the code wiring on every PR including forks).

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | vitest 4.1.x (already configured) |
| Config file | `vitest.config.ts` |
| Quick run command | `pnpm vitest run <file or glob>` |
| Full suite command | `pnpm test` (aliased to `vitest run`) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| LLM-06 | `createOpenAIChatModel` returns a `ChatOpenAI` with expected defaults | unit (mocked) | `pnpm vitest run src/llm/provider-openai.test.ts` | ❌ Wave 0 |
| LLM-06 | Strict-schema transform on `LlmToolJsonSchema` produces valid OpenAI strict shape | unit | `pnpm vitest run src/llm/to-openai-strict.test.ts` | ❌ Wave 0 |
| LLM-06 | Real OpenAI accepts the strict-bound `submit_page` tool and returns `Block[]` | live (opt-in) | `OPENAI_API_KEY=... pnpm vitest run src/llm/provider-openai.live.test.ts` | ❌ Wave 0 |
| LLM-08 | `convert()` routes to OpenAI when `opts.llm.provider === "openai"` | integration (mocked LLM) | `pnpm vitest run src/convert/convert.mocked-llm.test.ts` (extend existing) | ✅ extend |
| LLM-08 | `ConvertOptionsSchema` accepts `provider: "anthropic" \| "openai"` and rejects others | unit | `pnpm vitest run src/convert/options.test.ts` (extend) | ✅ extend |
| LLM-09 | OpenAI factory throws friendly error when `OPENAI_API_KEY` unset and no `opts.apiKey` | unit | `pnpm vitest run src/llm/provider-openai.test.ts` | ❌ Wave 0 |
| LLM-09 | OpenAI factory uses `opts.apiKey` over `process.env.OPENAI_API_KEY` | unit | same | ❌ Wave 0 |
| API-04 | CLI parses required positional args and rejects missing input/output | unit | `pnpm vitest run src/cli.test.ts` (exec via `Command.exitOverride()`) | ❌ Wave 0 |
| API-04 | `--always-llm` + `--no-llm` together rejected with friendly error | unit | same | ❌ Wave 0 |
| API-04 | `--provider`, `--model`, `--dpi`, `--concurrency`, `--pages`, `--cost-budget`, `--verbose` parse to expected types | unit | same | ❌ Wave 0 |
| API-04 | CLI translates flags into `ConvertOptions` correctly | unit (mock `convert`) | same | ❌ Wave 0 |
| API-05 | `--json` mode emits valid `RunReport` JSON on stdout, logs stay on stderr | integration | `pnpm vitest run src/cli.integration.test.ts` (spawn child process) | ❌ Wave 0 |
| API-05 | Default mode renders human-readable summary on stdout | integration | same | ❌ Wave 0 |
| API-05 | Exit code 1 on missing API key | integration | same | ❌ Wave 0 |
| API-05 | Exit code 1 on `InvalidPageRangeError` | integration | same | ❌ Wave 0 |
| QUAL-07 | Two-provider live smoke runs on PR + push:main; skips on forks | workflow | `.github/workflows/smoke.yml` — verified by running a PR | ❌ Wave 0 (workflow file) |
| QUAL-07 | Live smoke asserts tool call succeeded + `blocks` non-empty for both providers | live | `provider-anthropic.live.test.ts` (exists) + `provider-openai.live.test.ts` (new) | ✅ Anthropic exists; ❌ OpenAI Wave 0 |
| Phase-wide | tsdown emits `dist/cli.js` with valid shebang; `./dist/cli.js --help` runs | build smoke | `pnpm build && ./dist/cli.js --help` (added to CI or `prepublishOnly`) | ❌ Wave 0 |

### Sampling Rate

- **Per task commit:** `pnpm vitest run <relevant file or directory>` (≤ 5s for unit, < 30s for integration)
- **Per wave merge:** `pnpm test && pnpm typecheck && pnpm lint && pnpm build` — full vitest suite + dist build
- **Phase gate:** Full suite green + `pnpm publint` + `pnpm attw --pack` + manual `./dist/cli.js --help` smoke + live smoke run via temporary PR-with-secrets, before `/gsd-verify-work`

### Wave 0 Gaps

- [ ] `src/llm/provider-openai.test.ts` — mocked unit tests for factory + apiKey resolution (LLM-06, LLM-09)
- [ ] `src/llm/to-openai-strict.ts` + `src/llm/to-openai-strict.test.ts` — strict-mode transform + tests
- [ ] `src/llm/provider-openai.live.test.ts` — opt-in live test mirroring Anthropic's
- [ ] `src/cli.test.ts` — commander parsing unit tests (use `Command.exitOverride()` to catch exits)
- [ ] `src/cli.integration.test.ts` — spawn CLI as child process; assert stdout/stderr separation, exit codes
- [ ] `src/cli.ts` source file with shebang
- [ ] `.github/workflows/smoke.yml` — live smoke workflow
- [ ] Build-smoke step: `pnpm build && ./dist/cli.js --help` exits 0 (add to CI or prepublishOnly)
- [ ] `src/convert/convert.mocked-llm.test.ts` — extend with OpenAI-provider routing case (no new file)
- [ ] `src/convert/options.test.ts` — extend with `provider` field cases (no new file)

## Security Domain

> `security_enforcement` is not set in `.planning/config.json`. Treating as enabled by default.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | yes | API keys via env vars (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`); no key persistence; programmatic override accepted. Factory throws friendly error on absent key — same pattern as Anthropic. |
| V3 Session Management | no | CLI is single-shot; no sessions. |
| V4 Access Control | no | Library — caller's process owns the keys. |
| V5 Input Validation | yes | `ConvertOptionsSchema` (zod) validates every CLI flag → option mapping at the `parseConvertOptions` boundary. Page-range string passes through `parsePageRange` which throws `InvalidPageRangeError` on malformed input. |
| V6 Cryptography | no | No crypto operations in this phase; TLS/HTTPS is provided by Node's `fetch` (Node 22 stable) and the LangChain SDKs. |
| V7 Error Handling | yes | Friendly errors (no stack traces) for: missing API keys, malformed `--pages`, file open errors, cost-budget abort. Non-friendly errors propagate with exit code 1 — acceptable for a CLI. |
| V14 Configuration | yes | No secrets in CLI flags (only env). No `.env` file shipped or read by library. tsdown build does not embed secrets. |

### Known Threat Patterns for Node/CLI/LLM stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| API key leakage via `--api-key` flag (shell history, `ps aux`) | Information Disclosure | **Forbidden in CLI surface** (CONTEXT lock). Env vars only. |
| API key in error message / log | Information Disclosure | Friendly auth-error messages reference the env var NAME, not the value. pino logger does not log apiKey field (factory never logs the resolved key). |
| Path traversal via `input.pdf` argument | Tampering | CLI passes paths verbatim to `openPdf`, which uses Node `fs` — same threat profile as any CLI accepting file paths. Document in README. |
| Malicious PDF causing pdfjs DoS | DoS | Phase 2 lock: pdfjs is the only consumer; resource lifecycle verified by 5-iter RSS stress test. Not Phase 6 surface. |
| Prompt injection via PDF content | Tampering / Repudiation | Existing SSOT system prompt (`src/llm/system-prompt.ts`) is the only mitigation — CONTEXT lock: don't change it. |
| Fork PR exposes secrets | Information Disclosure | GitHub Actions security model + explicit "skip on missing secret" pattern in `smoke.yml` (Pattern 4). |
| Dependency confusion (npm scope hijack) | Tampering | `pnpm install --frozen-lockfile` in CI; all new deps are well-known scoped or unscoped packages from npm (verified live). |

## Sources

### Primary (HIGH confidence)

- npm registry (`npm view <pkg> version`) — verified all proposed dependency versions on 2026-05-13: `@langchain/openai 1.4.5`, `commander 14.0.3`, `pino 10.3.1`, `pino-pretty 13.1.3`, `openai 6.37.0`
- This repo, verified files:
  - `src/llm/provider-anthropic.ts` — canonical factory shape to mirror
  - `src/llm/schema.ts` + `src/llm/schema.test.ts` — confirms current Zod-emission shape (no `$ref`, has `additionalProperties:false`, top-level `LlmToolInput` uses `z.object()` not `strictObject`)
  - `src/convert.ts` lines 104–107 — lazy resolver site
  - `src/convert/options.ts` — `ConvertOptionsSchema`, `LlmInput`, `parseConvertOptions` deep-merge pattern
  - `src/convert/pipeline.ts` — `processLlmPage` (no changes needed)
  - `src/llm/provider-anthropic.live.test.ts` — live-test template
  - `tsdown.config.ts` — current config to extend
  - `.github/workflows/ci.yml` — existing CI shape
- `.planning/phases/06-remaining-providers-cli/06-CONTEXT.md` — locked decisions

### Secondary (MEDIUM-HIGH confidence)

- [OpenAI Structured Outputs guide](https://platform.openai.com/docs/guides/structured-outputs) — strict-mode requirements
- [OpenAI community: strict + required fields](https://community.openai.com/t/strict-true-and-required-fields/1131075) — corroborates exact error message and rule
- [LangChain.js — How to force tool calling](https://js.langchain.com/docs/how_to/tool_choice/) — string-form `tool_choice` works for OpenAI
- [Zod v4 JSON Schema docs](https://zod.dev/json-schema) — discriminated unions emit `anyOf`; `additionalProperties: "false"` by default for `z.object`
- [Zod issue #4123 — optional vs required JSON schema](https://github.com/colinhacks/zod/issues/4123) — confirms emission shape
- [commander.js conflicts example](https://github.com/tj/commander.js/blob/master/examples/options-conflicts.js) — `.conflicts()` pattern
- [tsdown discussion #589 — shebang/bin](https://github.com/rolldown/tsdown/discussions/589) — partial built-in support; recommends explicit `bin` field + careful verification

### Tertiary (verified pricing reference)

- [Pricepertoken — gpt-4o-mini](https://pricepertoken.com/pricing-page/model/openai-gpt-4o-mini) — gpt-4o-mini at $0.15/$0.60 per M tokens; cheapest vision-capable
- [Anthropic — Claude pricing 2026](https://evolink.ai/blog/claude-api-pricing-guide-2026) — Haiku 4.5 at $1.00/$5.00, cheapest Claude with vision

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — every version verified live against npm registry on 2026-05-13
- Architecture: HIGH — patterns are direct mirrors of existing in-repo files (provider-anthropic.ts, options.ts, convert.ts); minimal new surface
- Pitfalls: HIGH on schema strict-mode (cross-referenced OpenAI docs + community + Zod issue); MEDIUM on tsdown shebang (recommend Wave 0 verification)
- CI smoke workflow: HIGH — patterns standard; the only material risk is the secret-check `if` step which is the well-documented GitHub Actions fork-PR pattern

**Research date:** 2026-05-13
**Valid until:** 2026-06-13 (30 days — model ids and library versions can move; re-verify gpt-4o-mini-as-cheapest at plan time per CONTEXT lock)

## RESEARCH COMPLETE

**Phase:** 06 — Remaining Providers + CLI
**Confidence:** HIGH

### Key Findings

1. **Phase 6 is layering, not engineering.** Every new file (`provider-openai.ts`, `to-openai-strict.ts`, `cli.ts`, `smoke.yml`) is < 100 lines or a direct mirror of an existing file. No orchestration changes. No new public types. No new RunReport fields. The only non-trivial logic is the strict-schema walker (~15 lines).
2. **OpenAI strict-mode requires a JSON-Schema transform, not a schema rewrite.** The Zod SSOT in `src/llm/schema.ts` already emits `additionalProperties: false` and `anyOf` (not `oneOf`) — exactly what OpenAI accepts. The only missing piece is `required` enumerating every property (strict-mode rule). A 15-line recursive walker fixes this at bind time. SSOT remains untouched (CONTEXT lock honored).
3. **`gpt-4o-mini` confirmed as cheapest vision-capable OpenAI model in May 2026** ($0.15/$0.60 per M tokens vs gpt-5-mini at $0.75/$4.50). Default for the OpenAI factory.
4. **`convertPage` may need a 4th optional argument** (`toolDef`) to cleanly support OpenAI's strict-shaped tool definition without provider-detection. CONTEXT said "zero changes" — but this additive change is minimum-invasive. Flagged as Open Question #2 for planner / user review.
5. **tsdown shebang/bin support is partial.** Wave 0 must include a build-smoke step (`./dist/cli.js --help`) and an explicit `chmod +x` postbuild if tsdown's preservation falls short.

### File Created

`.planning/phases/06-remaining-providers-cli/06-RESEARCH.md`

### Confidence Assessment

| Area | Level | Reason |
|------|-------|--------|
| Standard Stack | HIGH | All versions verified via `npm view` on 2026-05-13 |
| Architecture | HIGH | Mirrors existing in-repo patterns line-for-line |
| OpenAI strict-mode rules | HIGH | Cross-verified: OpenAI docs + community + Zod issue + existing test asserts |
| LangChain.js tool_choice parity across providers | HIGH | Documented LangChain support |
| tsdown shebang + executable bit | MEDIUM | Partial built-in support per maintainer discussion; Wave 0 verification mandatory |
| Per-page table source-of-truth | MEDIUM | Requires CLI-local accumulator from logger events; needs planner buy-in (Open Q #1) |

### Open Questions for Planner

1. Per-page table: accept logger-sniffing pattern in CLI (recommended), or fall back to summary-only render? Affects CLI complexity but not library API.
2. `convertPage` 4th optional arg `toolDef?` to support OpenAI's strict tool definition without provider-branching. Recommended; technically widens signature but additive.
3. `smoke.yml` as new file vs extending `ci.yml`. Recommended: new file (clean fork-PR skip; isolates secret usage).

### Ready for Planning

Research complete. Planner can now create PLAN.md files. Three-plan decomposition from CONTEXT.md (Plan A: provider-openai + strict-transform; Plan B: cross-doc Gemini drop; Plan C: CLI + smoke) remains a valid sketch — planner refines waves.
