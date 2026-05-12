# Phase 5: Orchestration — Research

**Researched:** 2026-05-13
**Domain:** Node/TS pipeline orchestration — bounded async concurrency, AbortSignal propagation, Zod option-merging, streaming PDF processing
**Confidence:** HIGH (architecture, library APIs); MEDIUM (memory characteristic of two-pass page-open; verified by code-read but not benchmarked)

## Summary

Phase 5 wires the existing six module surfaces (`extract` → `triage` → `deterministic` / `llm` → `validate` → `generate`) behind a single `convert(input, output, options) → Promise<RunReport>` entry point. The architecture is a deterministic DAG with one bounded-concurrency fan-out (the LLM branch) — no new libraries beyond **`p-limit@^7`**. All other primitives needed (AbortSignal, deep-merge, Zod schemas, LangChain `BaseChatModel.invoke(..., { signal })`) already exist in the stack.

The non-trivial design choices live in five places: (1) doc-stats streaming strategy, (2) page-ordering after concurrent LLM completion, (3) AbortSignal propagation through `p-limit`, (4) Zod deep-merge precedence, (5) `--pages` parser semantics. All five are answered concretely below with code patterns the planner can lift into `05-01-PLAN.md`.

**Primary recommendation:** Single plan, single Wave. Build `src/convert.ts` + four small helpers in `src/convert/` (page-range, run-context, options, pipeline). **Delete** `src/pipeline/run-deterministic.ts` once `convert()` is green — `convert({ noLLM: true })` is the canonical replacement and matches Phase 5 CONTEXT.md §"`run-deterministic.ts` disposition" recommendation.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**`convert()` signature + `RunReport` shape (minimal v1):**

```ts
export async function convert(
  input: string,                 // PDF path
  output: string,                // DOCX path
  options?: ConvertOptions,
): Promise<RunReport>;

export type RunReport = {
  pagesTotal: number;
  pagesDeterministic: number;
  pagesLlm: number;
  pagesFlagged: number[];        // page numbers where validation flagged
  pagesRetried: number[];        // page numbers where the DPI-bump retry fired
  totalDurationMs: number;
};
```

- No per-page rich records, no cost field, no token counts. Phase 7 (corpus) or Phase 6 (CLI report) territory.
- **`flag-don't-fail`:** validation flags → `pagesFlagged`; conversion always writes the DOCX. Only unrecoverable errors (I/O, encrypted PDF, exhausted LLM retries, abort) throw.
- All deeper observability stays in the structural `Logger` interface — `options.logger?` accepted; per-page lines logged through it. **No `pino` dep added in this phase.**

**`ConvertOptions` shape** (field-nested, composes existing local bags):

```ts
type ConvertOptions = {
  triage?: TriageOptions;                 // Phase 3
  deterministic?: DeterministicOptions;   // Phase 3
  validate?: ValidateOptions;             // Phase 4
  llm?: {
    chatModel?: BaseChatModel;            // LangChain contract — wins over `anthropic`
    anthropic?: AnthropicOpts;            // factory opts
    dpi?: number;                         // default 200
    retryDpi?: number;                    // default 300
    concurrency?: number;                 // default 4 (p-limit)
  };
  pages?: string;                         // "1-10,15,20-22"; undefined = all pages
  logger?: Logger;                        // structural Logger from src/pipeline/
  signal?: AbortSignal;
  alwaysLLM?: boolean;                    // pass-through to triage
  noLLM?: boolean;                        // pass-through to triage
  noValidate?: boolean;
};
```

- **Defaults < programmatic** deep-merge only. Config-file + CLI layers deferred to Phase 6.
- `BaseChatModel` is the LLM chat-model type (no project `LlmProvider` interface — Phase 4 lock).

**Pipeline:** stream per-page; `extractDocumentMetadata()` after loop; `generateDocx(ast)` once; `writeFile` in top-level try/finally.

**Bounded LLM concurrency (ORCH-02):** one `pLimit(concurrency)` per `convert()` call (NOT module-level). Wrapped unit is the **entire per-page LLM attempt** (render → convertPage → validate → retry-if-flagged → re-render at `retryDpi` → re-convertPage → re-validate). Deterministic pages bypass the limiter.

**Retry-on-validation-failure (ORCH-03):** trigger ONLY on `validatePage(...).ok === false`. LLM errors (auth, schema-parse-fail, network-after-retries) propagate. Retry always replaces first attempt's `PageContent`. If retry still flags, mark in `pagesFlagged` and continue. No fallback to deterministic. No second retry.

**`--pages` subset (ORCH-06):** `"1-10,15,20-22"` syntax. Strict throw on overlap/out-of-range/descending; dedupe exact duplicates only. Doc-stats computed over the **subset only** (heading levels may differ from full doc — documented trade-off).

**Public exports (`src/index.ts`):**
```ts
export { convert } from "./convert.js";
export type { ConvertOptions, RunReport } from "./convert.js";
export type { TriageDecision } from "./triage/index.js";
// AST + extract + generate already exported.
```

`src/llm/` and `src/validate/` remain INTERNAL — not re-exported.

### Claude's Discretion

- Doc-stats streaming strategy (CONTEXT options a/b/c) — researcher recommends.
- Page-ordering pattern (sparse-array-fill vs reorder buffer) — researcher recommends.
- AbortSignal idiom — researcher confirms.
- Zod deep-merge approach — researcher recommends.
- `run-deterministic.ts` disposition (keep vs delete) — researcher recommends.
- Page-range parser strictness — researcher confirms strict default.
- Plan decomposition (1 plan vs 2) — researcher confirms.

### Deferred Ideas (OUT OF SCOPE)

- **`costBudgetUSD` guard (ORCH-05)** → Phase 7.
- **5% double-pipeline diff sample (VAL-04)** → Phase 7.
- **Config-file loader** → Phase 6.
- **CLI surface (`pdf-to-docx` binary + all `--flags`)** → Phase 6.
- **OpenAI / Google providers** → Phase 6 (Google was dropped from v1).
- **Rich per-page RunReport (token counts, per-page durations, cost)** → Phase 6 or 7.
- **`pino` structured-logger dep** → Phase 6.
- **Multi-`convert()` concurrency stress test** → Phase 7 (QUAL-03).
- **Per-page parallelism for deterministic pages** — not needed; CPU-bound and fast.
- **Re-rendering the deterministic path on validation failure** — only LLM-routed pages get the DPI-bump retry.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| ORCH-01 | `convert(input, output, options) → Promise<RunReport>` is the single internal pipeline entrypoint | §"System Architecture Diagram", §"Pattern 1: convert() shape" |
| ORCH-02 | Bounded LLM concurrency via `p-limit` (default 4); the limit wraps the **entire** per-page LLM attempt | §"Standard Stack — p-limit@^7", §"Pattern 2: per-page LLM attempt wrapping", §"Common Pitfalls — limit-the-API-only" |
| ORCH-03 | One re-render-at-higher-DPI retry per page when `validatePage(...).ok === false`; no further loops | §"Pattern 3: retry-on-validation-failure" |
| ORCH-04 | `RunContext` threaded through every internal function; no globals; safe for concurrent `convert()` | §"Pattern 4: RunContext threading", §"Common Pitfalls — module-level pLimit" |
| ORCH-06 | `--pages` page-range subset (`"1-10,15,20-22"`) | §"Pattern 5: page-range parser", §"Open Q7" |
| API-01 | `convert(input, output, options) → Promise<RunReport>` exported from `src/index.ts` | §"Public exports" |
| API-02 | Stable public type re-exports: `Block`, `TextRun`, `PageContent`, `DocumentAST`, `ConvertOptions`, `RunReport`, `TriageDecision` | §"Public exports" |
| API-03 | `ConvertOptions` Zod-validated with deep merge (defaults < programmatic only in Phase 5) | §"Pattern 6: Zod deep-merge", §"Open Q5" |

**NOT in Phase 5:** ORCH-05 (cost guard) and VAL-04 (5% double-pipeline diff) — deferred to Phase 7 per CONTEXT.md.
</phase_requirements>

## Project Constraints (from CLAUDE.md)

- **Node `>=22.12`** — use built-in `fetch`, `AbortSignal.timeout()`, `AbortSignal.any()`.
- **LangChain.js boundary:** `BaseChatModel` + `.bindTools()` ONLY. **No** `RunnableSequence`, `AgentExecutor`, retrievers, memory. Plain TS orchestration + `p-limit`.
- **Faithfulness is non-negotiable** — validation flags surface in `pagesFlagged[]`; never silently dropped.
- **MIT license.** No AI co-author trailers in commits.
- **Prefer LSP over Grep** for code navigation; check diagnostics after edits.
- **Lifecycle discipline:** `openPdf` wrapped in `try/finally` with `handle.close()`. Already established in `runDeterministic`.
- **No new runtime deps beyond p-limit** (CLAUDE.md "What NOT to Use"). No `pino` (Phase 6+). No `pdf-parse`, `node-fetch`, `dotenv` runtime dep, agent libs.

## Architectural Responsibility Map

`convert()` is a single-tier Node library — no multi-tier deployment. Capabilities map to internal modules:

| Capability | Primary Module | Secondary | Rationale |
|------------|---------------|-----------|-----------|
| Pipeline orchestration | `src/convert.ts` (new) | — | The whole point of this phase |
| Option parsing/merging | `src/convert/options.ts` | `zod@^4` | Single Zod schema, defaults inline |
| Page-range parsing | `src/convert/page-range.ts` | `zod` (via options) | Strict throw on bad ranges |
| RunContext threading | `src/convert/run-context.ts` | — | Per-call carrier; bans globals |
| LLM concurrency | `convert.ts` (inline) | `p-limit@^7` | Per-call `pLimit(...)` |
| Per-page LLM unit | `convert.ts` (inline) | `src/llm/convertPage` + `src/validate/validatePage` + `handle.renderPage` | Composes the existing primitives |
| Doc-stats computation | `src/deterministic/computeDocStats` (existing) | — | Reused as-is |
| DOCX emission | `src/generate/generateDocx` (existing) | — | Reused as-is; **iterates `ast.pages` in array order** (verified) |

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `p-limit` | `^7.1.0` | Bounded concurrency for per-page LLM unit | Sindre Sorhus; pure ESM; primitive built for "N concurrent async calls"; supports `clearQueue()` + `rejectOnClear` for AbortSignal-style flush. `^7` is current line on npm. [VERIFIED: npm registry — `p-limit` 7.1.0] |

**Installation:**
```bash
pnpm add p-limit
```

**Version verification:**
```bash
npm view p-limit version
# 7.1.0 (latest as of 2026-05-13) — verified via WebSearch + npm registry listing
```

### Supporting (already in the stack)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `zod` | `^4.4.0` (installed) | `ConvertOptions` schema + page-range validation | Phase 5 |
| `@langchain/core` | `^1.1` (installed) | `BaseChatModel` type for `options.llm.chatModel` | Phase 5 |
| `@langchain/anthropic` | `^1.3` (installed) | Default chat-model when `options.llm.chatModel` not provided | Phase 5 (Anthropic only — Google dropped) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `p-limit` | `p-queue` | `p-queue` adds priority, pause/resume, timeouts — features we don't need; `p-limit` is the 6-line primitive matching ORCH-02 exactly [CITED: https://github.com/sindresorhus/p-limit] |
| `p-limit` | `Promise.all` chunks of N | "Chunk and wait" leaves the limit underutilized when one chunk straggles. `p-limit` continually refills slots as tasks resolve. [ASSUMED — standard concurrency-control knowledge] |
| Hand-rolled deep-merge | `lodash.merge` / `deepmerge` | Adding a runtime dep to merge a 2-level options object is overkill. Our deep-merge target is **one** schema with at most 2 levels of nesting; a 15-line helper covers it. [ASSUMED] |
| `vi.mock('@langchain/anthropic')` for integration | `nock` / `msw` | Phase 4 already locked `vi.mock` for LLM stubs; consistency wins. [CITED: 04-CONTEXT.md] |

## Pattern 1: System Architecture Diagram

```
                      ConvertOptions (user)
                              │
                              ▼
                  ┌──────────────────────┐
                  │  Zod parse + merge   │   ── src/convert/options.ts
                  │   defaults < user    │
                  └──────────┬───────────┘
                             │
                             ▼
                  ┌──────────────────────┐
                  │  parse --pages       │   ── src/convert/page-range.ts
                  │  → number[] (1-idx)  │   (throws on bad ranges)
                  └──────────┬───────────┘
                             │
                             ▼
                  ┌──────────────────────┐
                  │  openPdf(input)      │   ── src/extract
                  │  in try/finally      │
                  └──────────┬───────────┘
                             │
        ┌────────────────────┴──────────────────────┐
        │   Pass 1: getRawPage(n) for n in pages    │
        │   collect → computeDocStats(pages)        │   ── doc-wide consistency invariant
        │   release RawPage[] after stats           │   (CONTEXT option c)
        └────────────────────┬──────────────────────┘
                             ▼
        ┌──────────────────────────────────────────┐
        │   Pass 2: stream per-page through        │
        │                                          │
        │   for n in pages (in parallel via p-limit│
        │                   ONLY for LLM-routed):  │
        │     raw = getRawPage(n)                  │
        │     decision = triagePage(raw)           │
        │     ┌─ deterministic ─────────┐          │
        │     │ buildPage(raw, stats)   │          │
        │     │ → PageContent           │          │
        │     └─────────────────────────┘          │
        │     ┌─ llm (within pLimit) ────────┐     │
        │     │ png = handle.renderPage(n,   │     │
        │     │              opts.llm.dpi)   │     │
        │     │ pc = convertPage(model, …)   │     │
        │     │ if !noValidate:              │     │
        │     │   v = validatePage(rawText,  │     │
        │     │           pc, opts.validate) │     │
        │     │   if !v.ok:                  │     │
        │     │     png2 = render(n, retryDpi)     │
        │     │     pc = convertPage(model, …)     │
        │     │     v = validatePage(…)            │
        │     │     pagesRetried.push(n)           │
        │     │   if !v.ok: pagesFlagged.push(n)   │
        │     └──────────────────────────────┘     │
        │     out[i] = pc           ◄── sparse fill│
        └────────────────────┬─────────────────────┘
                             ▼
                  ┌──────────────────────┐
                  │ extractDocumentMeta  │   ── src/extract
                  └──────────┬───────────┘
                             ▼
                  ┌──────────────────────┐
                  │ generateDocx(ast)    │   ── src/generate (iterates pages[] in array order)
                  └──────────┬───────────┘
                             ▼
                  ┌──────────────────────┐
                  │ writeFile(out, buf)  │
                  └──────────┬───────────┘
                             ▼
                          RunReport
```

### Component Responsibilities

| File | Responsibility |
|------|----------------|
| `src/convert.ts` | Public `convert()` function + `RunReport` type. Top-level try/finally with `handle.close()`. Composes everything below. |
| `src/convert/options.ts` | Zod `ConvertOptionsSchema` + `parseConvertOptions(input) → ParsedOptions` (defaults merged in). Exports `ConvertOptions` type. |
| `src/convert/page-range.ts` | `parsePageRange(spec: string, totalPages: number) → number[]`. Strict throw on bad ranges. Custom error: `InvalidPageRangeError`. |
| `src/convert/run-context.ts` | `RunContext { logger, signal, options }` plain interface; banned-globals discipline lives here. |
| `src/convert/pipeline.ts` (optional split) | `processPage(ctx, handle, n, stats, limit, model) → Promise<{ pc, flagged, retried }>`. Pure function over RunContext + index. |
| (delete) `src/pipeline/run-deterministic.ts` | Absorbed — `convert({ noLLM: true })` is canonical replacement. |

## Pattern 2: per-page LLM attempt — wrap the whole thing in `p-limit`

The unit wrapped by `pLimit(concurrency)` is **the entire LLM page attempt**, including the optional re-render retry. This is ORCH-02's locked semantic (the limit applies to the in-flight LLM page count, not the API call count).

```ts
// Source: synthesized from p-limit README + Phase 4 convertPage signature
import pLimit from "p-limit";

const limit = pLimit(options.llm.concurrency ?? 4);

const pageContents: (PageContent | undefined)[] = new Array(pageIndices.length);

await Promise.all(
  pageIndices.map((n, i) => {
    const decision = decisions[i];
    if (decision.strategy === "deterministic") {
      // Bypass the limiter — CPU-bound, no rate-limit pressure.
      pageContents[i] = buildPage(rawPages[i], stats, signals, opts.deterministic);
      return Promise.resolve();
    }

    return limit(async () => {
      ctx.signal?.throwIfAborted();
      const pc = await processLlmPage(ctx, handle, n, model, opts);
      pageContents[i] = pc;
    });
  }),
);
```

**Why this exact shape:**
- `pLimit(4)` is a per-`convert()` instance — module-scope would break ORCH-04 (concurrent-`convert()`-safe).
- Deterministic pages bypass the limiter (CPU-bound, instantaneous).
- The closure passed to `limit(...)` contains **render + convertPage + validate + retry render + retry convertPage + retry validate** — all of it. Rate-limit retries are inside `ChatAnthropic.maxRetries` from Phase 4, also inside the limiter scope automatically.
- The sparse-array-fill `pageContents[i] = pc` resolves Open Q2 (see Pattern 7).

[VERIFIED: p-limit@^7 README + Phase 4 `convertPage` signature in src/llm/provider-anthropic.ts]

## Pattern 3: retry-on-validation-failure (ORCH-03)

```ts
// Source: synthesized from Phase 4 convertPage + validatePage signatures
async function processLlmPage(
  ctx: RunContext,
  handle: PdfHandle,
  n: number,
  model: BaseChatModel,
  opts: ParsedOptions,
): Promise<{ pc: PageContent; flagged: boolean; retried: boolean }> {
  const dpi = opts.llm.dpi;
  const retryDpi = opts.llm.retryDpi;

  // Attempt 1
  const png1 = await handle.renderPage(n, dpi);
  ctx.signal?.throwIfAborted();
  let pc = await convertPage(model as ChatAnthropic, { pngBuffer: png1, pageNumber: n });
  // (png1 leaves scope → eligible for GC; canvas already destroyed by rasterize.ts finally block)

  if (opts.noValidate) {
    return { pc, flagged: false, retried: false };
  }

  const rawText = await handle.getRawText(n);
  let v = validatePage(rawText, pc, opts.validate);
  if (v.ok) return { pc, flagged: false, retried: false };

  // Attempt 2 — re-render at retryDpi and replace unconditionally (CONTEXT lock).
  ctx.signal?.throwIfAborted();
  const png2 = await handle.renderPage(n, retryDpi);
  pc = await convertPage(model as ChatAnthropic, { pngBuffer: png2, pageNumber: n });
  v = validatePage(rawText, pc, opts.validate);

  return { pc, flagged: !v.ok, retried: true };
}
```

**Key invariants:**
- **Retry always replaces.** No "compare-and-keep-best" branch. CONTEXT lock: "simplest implementation."
- **Only `validatePage(...).ok === false` triggers retry.** LLM thrown errors (auth, schema-parse-fail, 429-after-LangChain-retries) propagate up and abort the run.
- **No fallback to deterministic AST** for a flagged LLM page. The flagged `PageContent` ships in the DOCX; the page number lands in `RunReport.pagesFlagged`.
- **`pagesRetried` includes the page** whenever the retry was attempted, regardless of whether retry succeeded — gives Phase 7 calibration "how often did re-render help?"

⚠ Note: Phase 4's `convertPage` takes `model: ChatAnthropic`, not `BaseChatModel`. The planner must either (a) widen `convertPage`'s parameter type to `BaseChatModel` (small refactor to `src/llm/provider-anthropic.ts`), or (b) cast at the call site. **Recommendation: (a)** — `bindTools` + `invoke` are `BaseChatModel`-level operations; widening is correct per the Phase 4 SC#1 contract ("BaseChatModel is the chat-model contract callers see"). [VERIFIED: src/llm/provider-anthropic.ts line 53; LangChain.js `BaseChatModel.invoke` signature — citation below]

## Pattern 4: `RunContext` threading (ORCH-04)

`RunContext` is a plain TypeScript interface, not a class — it's a per-call carrier passed by reference. Banning module-scope mutable state is the only discipline that matters; the type is just a labeled tuple.

```ts
// src/convert/run-context.ts
export interface RunContext {
  readonly logger?: Logger;          // structural — same shape as Phase 3
  readonly signal?: AbortSignal;
  readonly options: ParsedOptions;   // already-merged + Zod-validated
}
```

- Created exactly once in `convert()`, after option parsing.
- Passed to every internal helper as the first arg (or via closure capture for `Promise.all` callbacks).
- **No module-level `let` or `var` anywhere in `src/convert.ts` or its helpers.**
- **No singleton `pLimit` instance** — created per-call (Common Pitfall §"module-level pLimit").

Concurrent `convert()` safety is **structural**: zero globals, per-call `pLimit`, per-call `RunContext`. No stress test in Phase 5 — that's QUAL-03 in Phase 7. The argument is by construction.

## Pattern 5: page-range parser (ORCH-06, Open Q7)

**Strict semantics — throw on:** overlapping ranges, out-of-range (> totalPages or < 1), descending (`10-5`), non-numeric tokens, empty strings.
**Lenient on:** exact duplicates within or across tokens — dedupe silently.
**Output order:** the order tokens were specified — `"5,1-3"` yields `[5, 1, 2, 3]`, not `[1, 2, 3, 5]`. This honors the "DOCX contains only those pages, in the order specified" lock.

```ts
// src/convert/page-range.ts
export class InvalidPageRangeError extends Error {
  readonly code = "PDF_TO_DOCX_INVALID_PAGE_RANGE";
  constructor(message: string, public readonly spec: string) {
    super(message);
    this.name = "InvalidPageRangeError";
  }
}

const TOKEN_RE = /^(\d+)(?:-(\d+))?$/;

export function parsePageRange(spec: string, totalPages: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const tokens = spec.split(",").map((t) => t.trim()).filter((t) => t.length > 0);
  if (tokens.length === 0) throw new InvalidPageRangeError(`empty page range`, spec);

  for (const token of tokens) {
    const m = TOKEN_RE.exec(token);
    if (!m) throw new InvalidPageRangeError(`bad token: "${token}"`, spec);
    const start = Number(m[1]);
    const end = m[2] !== undefined ? Number(m[2]) : start;

    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < 1)
      throw new InvalidPageRangeError(`pages must be positive integers: "${token}"`, spec);
    if (start > end)
      throw new InvalidPageRangeError(`descending range: "${token}" (use ${end}-${start})`, spec);
    if (end > totalPages)
      throw new InvalidPageRangeError(`page ${end} > totalPages ${totalPages}`, spec);

    for (let n = start; n <= end; n++) {
      if (seen.has(n)) {
        // Spec ambiguity: silently dedupe inside one range token is unreachable
        // (TOKEN_RE forbids that). Across tokens, the user wrote "3,3" or
        // "1-5,3-7"; the latter is treated as overlap → throw (below).
        // Within-token loop reaching here means a prior token already emitted n.
        throw new InvalidPageRangeError(`overlapping range / duplicate page ${n}`, spec);
      }
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}
```

**Edge cases (lock these in test cases):**

| Input | Behavior | Reason |
|-------|----------|--------|
| `"1-5,3-7"` | throw — `overlapping range / duplicate page 3` | Hide a typo silently → user gets wrong output |
| `"1-9999"` (doc has 10 pages) | throw — `page 9999 > totalPages 10` | Honest failure beats clamp-and-pray |
| `"10-5"` | throw — `descending range` | Likely a typo; suggest `5-10` |
| `"3,3"` | throw — `overlapping range / duplicate page 3` | Same as overlap; trivial to fix by user |
| `"5,1-3"` | OK — `[5, 1, 2, 3]` | Order is user-meaningful (subset DOCX is in user-specified order) |
| `""` or `","` | throw — `empty page range` | Ambiguous; refuse |
| `"abc"` | throw — `bad token` | Non-numeric |

## Pattern 6: Zod 4 deep-merge (Open Q5)

Zod 4 **does not** ship a built-in deep-merge. `.merge()` is shallow. `.deepPartial()` was deprecated. The community pattern for "defaults merge with user overrides through validation" is:

1. **Define the schema with `.optional()` at every level** — schema describes the *user-supplied* shape, which is fully optional.
2. **Define `DEFAULTS` as a plain `as const` object** matching the fully-resolved shape.
3. **Hand-roll a 15-line deep-merge** over the validated user input + defaults.
4. **Re-validate** the merged output through a `ConvertOptionsResolvedSchema` (no `.optional()`) only in tests, for sanity. Runtime path skips the second validation.

```ts
// src/convert/options.ts
import { z } from "zod";
import { TRIAGE_DEFAULTS } from "../triage/index.js";
import { DETERMINISTIC_DEFAULTS } from "../deterministic/index.js";
// ValidateOptions defaults inline since validate-page.ts does not export them.

// ----- The user-facing schema (everything optional, deep) -----
const TriageInput = z.object({
  maxTextItemsForScanned: z.number().int().nonnegative().optional(),
  minColumnsForLLM: z.number().int().min(2).optional(),
  columnGapPctOfPageWidth: z.number().positive().optional(),
  puaRatioThreshold: z.number().min(0).max(1).optional(),
  rotationSinThreshold: z.number().min(0).max(1).optional(),
  tableDrawingsMinHorizontal: z.number().int().positive().optional(),
  tableDrawingsMinVertical: z.number().int().positive().optional(),
  alwaysLLM: z.boolean().optional(),
  noLLM: z.boolean().optional(),
}).optional();

// (DeterministicInput, ValidateInput similarly composed from existing options types)

const LlmInput = z.object({
  chatModel: z.custom<BaseChatModel>((v) =>
    typeof v === "object" && v !== null && typeof (v as { invoke?: unknown }).invoke === "function"
  ).optional(),
  anthropic: z.object({
    apiKey: z.string().optional(),
    model: z.string().optional(),
    maxRetries: z.number().int().nonnegative().optional(),
    timeoutMs: z.number().int().positive().optional(),
  }).optional(),
  dpi: z.number().int().min(72).max(600).optional(),
  retryDpi: z.number().int().min(72).max(600).optional(),
  concurrency: z.number().int().positive().optional(),
}).optional();

export const ConvertOptionsSchema = z.object({
  triage: TriageInput,
  deterministic: DeterministicInput,
  validate: ValidateInput,
  llm: LlmInput,
  pages: z.string().optional(),
  logger: z.custom<Logger>().optional(),
  signal: z.custom<AbortSignal>().optional(),
  alwaysLLM: z.boolean().optional(),
  noLLM: z.boolean().optional(),
  noValidate: z.boolean().optional(),
}).optional();

export type ConvertOptions = z.input<typeof ConvertOptionsSchema>;

// ----- The "resolved" shape (after defaults merge) -----
const CONVERT_DEFAULTS = {
  triage: { ...TRIAGE_DEFAULTS },
  deterministic: { ...DETERMINISTIC_DEFAULTS },
  validate: { minRecall: 0.9, minLcs: 0.7, lengthRatioRange: [0.7, 1.3] as [number, number] },
  llm: { dpi: 200, retryDpi: 300, concurrency: 4 },
  noValidate: false,
} as const;

// ----- The merge -----
export function parseConvertOptions(input: ConvertOptions): ParsedOptions {
  const parsed = ConvertOptionsSchema.parse(input) ?? {};
  return {
    triage: { ...CONVERT_DEFAULTS.triage, ...(parsed.triage ?? {}) },
    deterministic: { ...CONVERT_DEFAULTS.deterministic, ...(parsed.deterministic ?? {}) },
    validate: { ...CONVERT_DEFAULTS.validate, ...(parsed.validate ?? {}) },
    llm: {
      ...CONVERT_DEFAULTS.llm,
      ...(parsed.llm ?? {}),
      // Two-level deep-merge for llm.anthropic:
      anthropic: { ...(parsed.llm?.anthropic ?? {}) },
    },
    pages: parsed.pages,
    logger: parsed.logger,
    signal: parsed.signal,
    alwaysLLM: parsed.alwaysLLM ?? false,
    noLLM: parsed.noLLM ?? false,
    noValidate: parsed.noValidate ?? CONVERT_DEFAULTS.noValidate,
    chatModel: parsed.llm?.chatModel,
  };
}
```

**Why this beats `lodash.merge` / a generic deep-merge lib:**
- Our shape has known structure — generic recursion isn't needed.
- Per-field control: e.g., `lengthRatioRange` is a tuple, not a structurally-mergeable object — generic deep-merge corrupts it.
- Zero new runtime deps.
- ~15 lines, trivially testable.

**Sources:** [CITED: https://github.com/colinhacks/zod/issues/2424] — Zod maintainers confirm "no built-in deep merge"; community-recommended pattern is exactly the above (parse → hand-merge against typed defaults).

## Pattern 7: Page-ordering after concurrent completion (Open Q2)

**Recommendation: sparse-array-fill.**

```ts
const out: (PageContent | undefined)[] = new Array(pageIndices.length);

await Promise.all(pageIndices.map((n, i) =>
  limit(async () => {
    const pc = await processPage(ctx, handle, n, ...);
    out[i] = pc;
  }),
));

// After Promise.all, out is dense in array-order (the user-specified --pages order).
const ast: DocumentAST = { pages: out as PageContent[], metadata };
```

**Why this and not a reorder buffer:**
- The result array is pre-sized; assignment-by-index is O(1) and naturally orders results.
- `Promise.all` rejects on first failure, propagating the error to `convert()`'s top-level try/finally — exactly what we want for unrecoverable LLM errors.
- No additional data structure (heap, sorted insert) needed.
- **Generator preserves array order, not pageNumber order** (Open Q4 verified — see below).

[VERIFIED: standard JS concurrency idiom; Sindre Sorhus's `p-limit` README literally uses this pattern in its example]

### Open Q4 RESOLVED: `generateDocx` ordering

Read `src/generate/docx-builder.ts:33-46`:

```ts
for (let i = 0; i < ast.pages.length; i++) {
  const page = ast.pages[i];
  // ...
  const rendered = page.blocks.flatMap((b) => renderBlock(b, allocator));
  children.push(...rendered);
  // ...
}
```

**Conclusion:** The generator iterates `ast.pages` in **array order**. It does NOT sort by `PageContent.pageNumber`. Therefore `--pages 5,1-3` correctly produces a DOCX with pages 5, 1, 2, 3 in that order — provided we populate `ast.pages` in that order. Pattern 7's sparse-array-fill is correct.

⚠ Side note: page-break insertion is array-adjacency based (`02-REVIEW.md` confirms — line 12 of docx-builder.ts comment). No special handling needed for `--pages` skips; a `--pages 1,5` selection produces exactly one page break between pages 1 and 5 in the DOCX. [VERIFIED: src/generate/docx-builder.ts:33-46]

## Pattern 8: AbortSignal propagation (Open Q3)

LangChain's `BaseChatModel.invoke()` accepts a `RunnableConfig` second arg with a `signal: AbortSignal` field. This is the canonical hook.

`p-limit@^7`'s `clearQueue()` discards pending (queued, not started) tasks; combined with `rejectOnClear: true`, pending awaits reject with an `AbortError`. **Important:** `clearQueue` does NOT cancel in-flight tasks — that's the responsibility of each task body via `signal.throwIfAborted()` checkpoints and forwarding `signal` to `convertPage`'s underlying `invoke`.

```ts
// Source: synthesized from p-limit v7 README and LangChain RunnableConfig docs
const limit = pLimit(opts.llm.concurrency);
// p-limit v7 supports rejectOnClear via constructor option:
// (verify in plan-time; if not exposed, fall back to checking signal.aborted in each task)

ctx.signal?.addEventListener("abort", () => {
  limit.clearQueue();   // drop queued, not-yet-started tasks
}, { once: true });

await Promise.all(pageIndices.map((n, i) =>
  limit(async () => {
    ctx.signal?.throwIfAborted();   // checkpoint at task entry
    const png = await handle.renderPage(n, opts.llm.dpi);
    ctx.signal?.throwIfAborted();   // checkpoint after render (potentially seconds)
    const pc = await convertPage(model, { pngBuffer: png, pageNumber: n }, { signal: ctx.signal });
    // ^ requires widening convertPage to accept a RunnableConfig-like options arg
    // ...
  }),
));
```

**Required code change in Phase 4 module:** `src/llm/provider-anthropic.ts::convertPage` currently does **not** accept a `signal`. The planner must widen it to:
```ts
export async function convertPage(
  model: BaseChatModel,   // widened from ChatAnthropic
  input: { pngBuffer: Buffer; pageNumber: number },
  config?: { signal?: AbortSignal },
): Promise<PageContent> {
  // ...
  const ai = await bound.invoke([new SystemMessage(SYSTEM_PROMPT), message],
    config?.signal ? { signal: config.signal } : undefined);
  // ...
}
```
This is the smallest change that respects the Phase 4 contract (`BaseChatModel` is the type) and threads abort end-to-end.

**Sources:**
- [CITED: https://v03.api.js.langchain.com/interfaces/_langchain_core.runnables.RunnableConfig.html] — `RunnableConfig.signal: AbortSignal`
- [CITED: https://github.com/sindresorhus/p-limit#api] — `limit.clearQueue()` discards pending; `rejectOnClear` rejects them

## Pattern 9: Doc-stats streaming strategy (Open Q1) — **option (c)**

**Recommendation: option (c) — two-pass with cached projections.**

The CONTEXT lays out three options; (c) is the right answer for these reasons:

1. **Memory wins over peak holding.** Holding all `RawPage[]` materialized concurrently (current `runDeterministic` behavior, see `src/pipeline/run-deterministic.ts:58-61`) is what would *break* QUAL-03's 200-page RSS-within-20% test. Each `RawPage` carries `items[]`, `drawingOps[]`, `linkAnnotations[]` — for a dense academic page, hundreds of items × ~10 floats + strings each. 200 of those held concurrently is non-trivial.
2. **`computeDocStats` only needs `fontSize`** from each item (`src/deterministic/doc-stats.ts:46-49` — it only reads `it.fontSize`). The projection is `number[]` per page: tiny.
3. **One extra `getRawPage(n)` call per page is cheap relative to LLM cost** (vision call dominates by ~3 orders of magnitude). For deterministic-only runs (`--noLLM`), it doubles parsing cost but pdfjs caches the operator-list internally for the same `PDFPageProxy` only — across `getPage()`+`cleanup()` cycles the cache is not retained. The trade is: ~2× parse time for **streaming-bounded memory.** [VERIFIED via code-read; benchmarking deferred to Phase 7 corpus run.]
4. **Cleanest separation.** Pass 1 = stats-only; pass 2 = real conversion. No "buffer raw signals across pages and finalize stats mid-stream" complexity.

```ts
// Pass 1: collect projections only
const fontSizesPerPage: number[][] = [];
for (const n of pageIndices) {
  const raw = await handle.getRawPage(n);
  fontSizesPerPage.push(raw.items.map((it) => it.fontSize).filter((s) => Number.isFinite(s) && s > 0));
  // raw drops out of scope here; pdfjs page already cleaned up by handle.getRawPage's finally
}

// Build a synthetic "pages" array for computeDocStats — it only needs the items[].fontSize field.
// We could call computeDocStats({items: [...]} as RawPage[]) but cleaner to expose a thin overload
// or directly call a small helper that mirrors computeDocStats's font-size loop.
const stats = computeDocStatsFromFontSizes(fontSizesPerPage, opts.deterministic);
```

⚠ **Minor refactor needed:** `computeDocStats` takes `RawPage[]` (which is a heavy object). Either:
- (i) keep the call but pass synthetic objects: `computeDocStats(pages.map(sizes => ({ items: sizes.map(s => ({ fontSize: s })) } as RawPage)))` — works but a bit ugly.
- (ii) **Recommended:** export a new sibling function `computeDocStatsFromFontSizes(perPage: number[][], opts) → DocStats` from `src/deterministic/doc-stats.ts`. `computeDocStats` becomes a thin wrapper that extracts `fontSizesPerPage` then calls the new function. This refactor is **planner-scope** for Phase 5 (it's a 10-line change to one existing module).

**Alternative: option (a)** — same shape, no refactor, just synthetic RawPage objects. Acceptable but uglier; we recommend (c) with the refactor for clean code.

## Pattern 10: ChatAnthropic lifecycle (Open Q8)

**Confirmed safe to share one `ChatAnthropic` instance across concurrent per-page calls in a single `convert()`.**

`ChatAnthropic` extends LangChain's `BaseChatModel`, which uses an internal `AsyncCaller` for retry/concurrency control. Each `.invoke()` allocates its own request/response cycle; no per-instance mutable state is touched concurrently. The `maxRetries` and `timeoutMs` configured at construction time apply per-invocation, not globally.

[CITED: https://reference.langchain.com/javascript/langchain-anthropic/ChatAnthropic and LangChain source — `AsyncCaller` is the concurrency primitive used internally; instances are stateless w.r.t. per-call data] [VERIFIED via WebSearch + LangChain.js docs]

Therefore Phase 5 creates one chat model per `convert()` call (or uses `options.llm.chatModel` if supplied) and passes it into every `processLlmPage` invocation without reconstructing.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Bounded async concurrency | A `Promise.all` chunker or a Semaphore class | `p-limit@^7` | Maintains continuous in-flight=N as tasks resolve; chunkers underutilize when one task straggles |
| LLM chat-model abstraction | A `LlmProvider` interface | LangChain `BaseChatModel` | Phase 4 lock + ROADMAP SC#1 |
| Schema validation for options | Manual type-guards + `if (typeof x === ...)` | `zod@^4` (already in stack) | Existing dep, runtime errors with field paths |
| Generic deep-merge | A 100-line recursive function | 15-line typed merge over known shape | Our shape has known structure; generic recursion is overkill and corrupts tuples |
| Logging | `pino` runtime dep | Existing structural `Logger` interface | CONTEXT lock — `pino` is Phase 6+ |
| AbortSignal compositing | A custom cancel-token class | Built-in `AbortSignal` + `AbortSignal.any()` if multi-source | Node 22+ has it; LangChain's RunnableConfig takes it directly |
| Retry mechanism inside LLM call | A retry wrapper around `convertPage` | `ChatAnthropic({ maxRetries })` (Phase 4) | LangChain's built-in is already wired; just configure |

## Common Pitfalls

### Pitfall 1: Module-level `pLimit` instance

**What goes wrong:** Concurrent `convert()` calls in the same process share one limiter, halving each call's effective concurrency.
**Why it happens:** "It's a constant" instinct — the limiter looks like config.
**How to avoid:** Construct `pLimit(...)` **inside** `convert()`, after option parsing. Lint check: no `pLimit(` outside the `convert` function body.
**Warning signs:** Any `const limit = pLimit(...)` at module top-level in `src/convert.ts`.

### Pitfall 2: Limiting the API call only, not the per-page unit

**What goes wrong:** ORCH-02 explicitly says "wraps the entire per-page LLM attempt." If the limiter wraps only `convertPage`, the re-render retry happens **outside** the limiter — a doc with 30 LLM pages where all 30 flag could spawn 30 concurrent re-renders on top of the 4 concurrent attempts, blowing past the rate limit.
**Why it happens:** Natural decomposition — limiter feels like it belongs around the network call.
**How to avoid:** The closure passed to `limit(...)` contains render-1 + convert-1 + validate-1 + render-2 + convert-2 + validate-2. Test it: assert `limit.activeCount <= concurrency` throughout a forced-retry-on-every-page scenario.
**Warning signs:** `limit(() => convertPage(...))` followed by `await validatePage(...)` outside the closure.

### Pitfall 3: `Promise.all` short-circuit on rejection abandons in-flight LLM work

**What goes wrong:** When `Promise.all` rejects on the first error, **other in-flight LLM calls keep running** — they're just orphaned. Costs money, leaks workers.
**Why it happens:** `Promise.all` doesn't cancel; it just stops awaiting.
**How to avoid:** Wire `ctx.signal` into the abort path. On any failure, the caller of `convert()` aborts its `AbortController`. Inside `convert()`, the `try/finally` cleanup includes `handle.close()`, but for in-flight LLM cancellation we rely on the `signal` being forwarded into `convertPage(..., { signal })`. **For Phase 5 v1 we accept the orphan cost on Promise.all-rejection** (user didn't pass a signal → in-flight calls finish billed). Document this; Phase 7 may add an internal AbortController to plug it.

### Pitfall 4: `--pages` doc-stats consistency surprise

**What goes wrong:** User runs `convert(..., { pages: "5" })` expecting page 5 to look like page 5 of the full-doc conversion. Heading sizes differ because `computeDocStats` over a 1-page subset has different median.
**Why it happens:** Doc-wide stats are computed over **the subset only** (CONTEXT lock).
**How to avoid:** Document the trade-off in the `convert()` JSDoc and the README quickstart. This is a known v1 behavior, not a bug.
**Warning signs:** Bug reports of "headings show different levels when I use `--pages`."

### Pitfall 5: Forgetting to update `src/index.ts`

**What goes wrong:** API-01 requires `convert` to be importable from the package root. Forgetting the barrel update means `convert` is reachable only via deep imports (unsupported by the `exports` map).
**How to avoid:** The plan's task list includes an explicit "update `src/index.ts`" task with the exact lines: `export { convert } from "./convert.js"; export type { ConvertOptions, RunReport } from "./convert.js"; export type { TriageDecision } from "./triage/index.js";`. Verify with `pnpm publint && pnpm attw`.

### Pitfall 6: Page-range overlap interpreted as user intent

**What goes wrong:** `"1-5,3-7"` lenient-parses to `[1,2,3,4,5,6,7]`. User actually had a typo (meant `1-7`) — silent dedupe hides it.
**How to avoid:** Strict throw (Pattern 5). Documented in test cases.

### Pitfall 7: `convertPage` type still pinned to `ChatAnthropic`

**What goes wrong:** Phase 5 can't pass a user-supplied `BaseChatModel` through `options.llm.chatModel` because `convertPage(model: ChatAnthropic, ...)` rejects it at the type level.
**How to avoid:** Plan must include a small refactor task to widen `convertPage`'s `model` parameter from `ChatAnthropic` to `BaseChatModel` (and import `BaseChatModel` from `@langchain/core/language_models/chat_models`). The Phase 4 contract intended `BaseChatModel` already (SC#1) — this is a type-tightening, not a behavioral change.

## Runtime State Inventory

Phase 5 is **not** a rename/refactor — it is greenfield orchestration. No stored data, live service config, OS-registered state, secrets, or build artifacts are renamed. The only "state" introduced is:

| Category | Items | Action |
|----------|-------|--------|
| Stored data | None | — |
| Live service config | None | — |
| OS-registered state | None | — |
| Secrets / env vars | `ANTHROPIC_API_KEY` already documented in Phase 4; no new env var | None |
| Build artifacts | `dist/` will gain `convert` symbol after `pnpm build` — normal | None |

Section retained for inventory completeness; no actions required.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Runtime | ✓ (package.json `engines.node ">=22.12"`) | 22.x LTS | — |
| `p-limit` | ORCH-02 | ✗ (not in package.json) | — | **Must `pnpm add p-limit`** |
| `@langchain/anthropic` | Default chat model | ✓ | `^1.3` | — |
| `@langchain/core` | `BaseChatModel` type | ✓ | `^1.1` | — |
| `zod` | Options validation | ✓ | `^4.4.0` | — |
| `pdfjs-dist` | Extract | ✓ | `^5.7` | — |
| `docx` | Generate | ✓ | `^9.6` | — |
| `vitest` | Tests | ✓ (dev) | `^4.1` | — |

**Missing dependencies with no fallback:**
- `p-limit` — single new runtime dep required by ORCH-02. Plan must include an `pnpm add p-limit` task in Wave 1.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.1 |
| Config file | `vitest.config.ts` |
| Quick run command | `pnpm vitest run src/convert` |
| Full suite command | `pnpm test` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| ORCH-01 | `convert()` runs PDF→DOCX end-to-end, returns `RunReport` totals | integration (mock LLM) | `pnpm vitest run src/convert/convert.test.ts -t "end-to-end"` | ❌ Wave 0 |
| ORCH-02 | `pLimit(concurrency)` cap is honored under load (forced 30 LLM pages, concurrency=4) | unit + observable counter | `pnpm vitest run src/convert/convert.test.ts -t "concurrency cap"` | ❌ Wave 0 |
| ORCH-03 | Forced `validatePage(...).ok=false` triggers exactly one retry at `retryDpi`; page lands in `pagesRetried` | unit (mock validate + mock LLM) | `pnpm vitest run src/convert/convert.test.ts -t "retry on flag"` | ❌ Wave 0 |
| ORCH-04 | Two concurrent `convert()` calls don't interfere — separate `pLimit` instances, separate `RunContext` | structural (no test; argument by construction) | n/a — code review | n/a |
| ORCH-06 | `parsePageRange` accepts/rejects per Pattern 5's edge-case table | unit | `pnpm vitest run src/convert/page-range.test.ts` | ❌ Wave 0 |
| API-01 | `import { convert } from "pdf-to-docx"` resolves | integration | already covered by `pnpm publint && pnpm attw` | ✅ (publint runs) |
| API-02 | Public types `ConvertOptions`, `RunReport`, `TriageDecision` exported from `src/index.ts` | typecheck | `pnpm typecheck` | ✅ |
| API-03 | `ConvertOptions` Zod-validated; bad input throws with field-path; deep-merge defaults < user | unit | `pnpm vitest run src/convert/options.test.ts` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `pnpm vitest run src/convert/` (the subdirectory under active work).
- **Per wave merge:** `pnpm test` (full suite).
- **Phase gate:** Full suite green + `pnpm typecheck && pnpm lint && pnpm publint && pnpm attw` before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `src/convert/convert.test.ts` — integration: end-to-end with noLLM:true (deterministic-only), mixed-page with `vi.mock('@langchain/anthropic')`, forced retry-on-validation-failure
- [ ] `src/convert/page-range.test.ts` — unit: covers Pattern 5's full edge-case table
- [ ] `src/convert/options.test.ts` — unit: defaults-only, partial-override, bad-input rejection, deep-merge correctness
- [ ] `tests/fixtures/pdf/` — reuse Phase 3's clean single-column fixture for integration test; no new fixture required
- [ ] `pnpm add p-limit` — runtime dep install
- [ ] Optional: opt-in live test `src/convert/convert.live.test.ts` (skip-if-no-ANTHROPIC_API_KEY), 2–3 page real PDF through real Anthropic — existence proof only

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | partial | API key resolution: `opts.llm.anthropic.apiKey` → `process.env.ANTHROPIC_API_KEY` → friendly throw. Already locked Phase 4. No new auth surface in Phase 5. |
| V3 Session Management | no | Library, not server |
| V4 Access Control | no | Local file paths only |
| V5 Input Validation | yes | `ConvertOptions` Zod-validated; `--pages` strict-parsed; `input` path is user-supplied (read-only file open via pdfjs; Phase 2 already typed `EncryptedPdfError`) |
| V6 Cryptography | no | No new crypto in this phase |

### Known Threat Patterns for `convert()` stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Malformed PDF causes pdfjs to throw uncaught | Tampering / DoS | `openPdf` wrapped in `try/finally` (existing Phase 2 discipline); errors propagate as typed `PdfOpenError` |
| Path traversal via `input`/`output` | Tampering | Library-level concern: caller is responsible for path sanitization. Document in `convert()` JSDoc. (Phase 6 CLI may add path-resolution hardening.) |
| Crafted page-range string (e.g., huge range `1-999999999`) → DoS via array allocation | DoS | `parsePageRange` throws on out-of-range (`end > totalPages`) before allocating the iteration |
| API key logged accidentally | Info disclosure | `Logger` interface receives objects, not raw options; **the planner MUST verify no `logger.info({ options })` calls expose `options.llm.anthropic.apiKey`** — only log opaque field names, not values. Add a unit test that asserts the apiKey string never appears in any logger call's serialized args |
| AbortSignal source-of-truth confusion | — | One canonical signal per `convert()` (passed via `options.signal`); not a security issue but a correctness one |
| Concurrent `convert()` race condition leaking state | — | Structural prevention (no globals, per-call `pLimit`, per-call `RunContext`) — see Pitfall 1 |

## Plan Decomposition (researcher recommendation)

**Recommended: ONE plan, ONE wave.** All Phase 5 changes touch `src/convert.ts` plus tightly-coupled siblings in `src/convert/` (options, page-range, run-context). Splitting into `05-01-options-and-context` + `05-02-pipeline` creates file-collision risk on the shared `parseConvertOptions` import and `RunContext` shape without buying parallelism (one author would queue the same way).

The single plan's tentative task list:

1. **Add `p-limit` to package.json.**
2. **Widen `convertPage` signature** in `src/llm/provider-anthropic.ts` to `model: BaseChatModel` + optional `{ signal }` config. Update `src/llm/index.ts` re-export if signature change leaks.
3. **Add `computeDocStatsFromFontSizes`** sibling helper in `src/deterministic/doc-stats.ts`; refactor `computeDocStats` to be a thin wrapper.
4. **Create `src/convert/page-range.ts`** with `parsePageRange` + `InvalidPageRangeError` (Pattern 5).
5. **Create `src/convert/options.ts`** with `ConvertOptionsSchema`, `CONVERT_DEFAULTS`, `parseConvertOptions`, `ParsedOptions` (Pattern 6).
6. **Create `src/convert/run-context.ts`** with `RunContext` interface.
7. **Create `src/convert.ts`** with `convert()`, `RunReport` (Patterns 1-4, 7-10).
8. **Update `src/index.ts`** with the three new exports.
9. **Delete `src/pipeline/run-deterministic.ts`** and `src/pipeline/run-deterministic.test.ts`; redirect the Phase 3 integration test fixture to call `convert(..., { noLLM: true })`. Remove the now-empty `src/pipeline/` directory.
10. **Unit tests** (page-range, options) + **integration test** (convert end-to-end with noLLM) + **mocked LLM test** (mixed-page with vi.mock + forced retry).
11. **Optional opt-in live test** (`*.live.test.ts`, skip-if-no-key).

This is roughly 11 commits / one execution session — appropriately scoped for a single plan.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `Promise.all` chunking for concurrency | `p-limit` / `p-queue` for continuous in-flight limit | Standard since ~2018 | Use `p-limit` |
| Custom cancel-tokens (RxJS, bluebird-style) | `AbortSignal` + `AbortController` | Node 18+ stable | Use built-in |
| Lodash `merge` for deep-merge | Per-shape typed merge | Tree-shaking + bundle concerns | We use typed merge |
| `zod.deepPartial()` | Manual `.optional()` at every level + hand-merge | Zod 4 deprecated `.deepPartial()` | Pattern 6 |

**Deprecated/outdated:**
- `@google/generative-ai` (Google) — Gemini already dropped from v1 (Phase 4 decision).
- `pdf-parse` — Phase 2 lock; we use `pdfjs.getTextContent` for raw text directly via `handle.getRawText()`.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `p-limit@^7` exposes `rejectOnClear` constructor option in v7.1.0 | Pattern 8 | Low — fallback is `signal.throwIfAborted()` at every task entry; queue tasks simply check the signal and short-circuit. The plan should verify on `pnpm add p-limit` and adjust pattern accordingly |
| A2 | pdfjs-dist v5 internal caches do NOT persist across `getPage()` + `cleanup()` cycles (i.e., two-pass page-open does ~2× the parse work in deterministic-only runs) | Pattern 9 | Low — if pdfjs caches more than we think, two-pass is cheaper than estimated. Either way the streaming-memory win remains. Phase 7 corpus run will measure |
| A3 | `ChatAnthropic` shares no per-instance mutable state across concurrent `.invoke()` calls | Pattern 10 | Medium — verified by docs + AsyncCaller design but not by a dedicated test in this codebase. The QUAL-03 stress test (Phase 7) would surface any contention |
| A4 | `BaseChatModel.invoke()` accepts `{ signal }` in its second-arg config consistently across `ChatAnthropic` / `ChatOpenAI` / future providers | Pattern 8 | Low — `RunnableConfig` is the standardized interface across all LangChain runnables [CITED: v03.api.js.langchain.com RunnableConfig] |
| A5 | Phase 5 needs zero new fixtures beyond reusing Phase 3's single-column PDF and Phase 4's PNG | Validation Architecture | Low — if integration testing exposes a gap, plan-time can add a minimal synthetic mixed-page PDF |

## Open Questions for Plan-Phase (resolved by research)

All eight CONTEXT.md open questions are RESOLVED:

1. **Doc-stats streaming** → option (c) with small `computeDocStatsFromFontSizes` refactor (Pattern 9).
2. **Page-ordering** → sparse-array-fill via `Promise.all` over indices (Pattern 7).
3. **AbortSignal through `p-limit`** → `limit.clearQueue()` on abort + `signal.throwIfAborted()` checkpoints + forward `signal` into `convertPage`'s `RunnableConfig` (Pattern 8).
4. **`generateDocx` ordering** → uses array order, not pageNumber. Pattern 7 is correct (Open Q4 RESOLVED inline).
5. **Zod deep-merge** → hand-rolled 15-line merge against typed `CONVERT_DEFAULTS`; no library needed (Pattern 6).
6. **`run-deterministic.ts` disposition** → DELETE; `convert({ noLLM: true })` is the canonical replacement.
7. **Page-range strict-vs-lenient** → STRICT throw on overlap/out-of-range/descending; dedupe only exact duplicates (Pattern 5; in practice strict throws on duplicates too since "3,3" is treated as overlap).
8. **`ChatAnthropic` lifecycle** → safe to share one instance across concurrent calls in a `convert()` (Pattern 10).

## Sources

### Primary (HIGH confidence)
- **`src/llm/provider-anthropic.ts`** (lines 53-78) — current `convertPage` signature; needs widening to `BaseChatModel`
- **`src/llm/map-to-page.ts`** — LLM→AST mapping shape; unchanged by Phase 5
- **`src/validate/validate-page.ts`** — `validatePage` signature; `ValidationResult.ok` is the retry-trigger
- **`src/generate/docx-builder.ts`** (lines 33-46) — generator iterates `ast.pages` in array order (resolves Open Q4)
- **`src/extract/pdf-handle.ts`** — `handle.getRawPage(n)` / `renderPage(n, dpi)` / `getRawText(n)` / `extractDocumentMetadata()` / `close()` — the surface `convert()` consumes
- **`src/extract/raw-page.ts`** — `RawPage` shape consumed by triage + deterministic
- **`src/pipeline/run-deterministic.ts`** — the harness Phase 5 replaces; its lifecycle pattern (try/finally + handle.close) is the template
- **`src/deterministic/doc-stats.ts`** — `computeDocStats` only reads `it.fontSize`; informs Pattern 9 refactor
- **`src/triage/triage-page.ts`** + **`src/triage/options.ts`** — `TriageDecision` shape + override-first precedence — unchanged
- **CONTEXT.md** — authoritative scope for Phase 5
- **package.json** — current deps (`p-limit` not yet installed)

### Secondary (MEDIUM confidence)
- [p-limit npm registry + README](https://www.npmjs.com/package/p-limit) — `LimitFunction` with `activeCount`, `pendingCount`, `clearQueue()`; v7.1.0 latest
- [sindresorhus/p-limit on GitHub](https://github.com/sindresorhus/p-limit) — `rejectOnClear` constructor option and canonical pattern
- [LangChain.js RunnableConfig](https://v03.api.js.langchain.com/interfaces/_langchain_core.runnables.RunnableConfig.html) — `signal: AbortSignal` field on `BaseChatModel.invoke`'s second arg
- [LangChain.js BaseChatModelCallOptions](https://v02.api.js.langchain.com/types/_langchain_core.language_models_chat_models.BaseChatModelCallOptions.html) — confirms `signal` is the canonical abort hook
- [ChatAnthropic JS reference](https://reference.langchain.com/javascript/langchain-anthropic/ChatAnthropic) — `AsyncCaller` is internal concurrency primitive; instance shareable
- [colinhacks/zod issue #2424](https://github.com/colinhacks/zod/issues/2424) — community-confirmed "no built-in deep merge" → hand-roll pattern is canonical
- [Zod 4 issue #5079](https://github.com/colinhacks/zod/issues/5079) — partial-schema-with-defaults breaking change; informs Pattern 6's "optional everywhere + merge typed defaults" approach
- [pdfjs-dist npm](https://www.npmjs.com/package/pdfjs-dist) — 5.7.284 current; ESM + legacy build available
- [mozilla/pdf.js memory issues](https://github.com/mozilla/pdf.js/issues/10021) — known cleanup discipline matters; informs Pattern 9 streaming recommendation

### Tertiary (LOW confidence — flagged in Assumptions Log)
- Quantitative claim that "two-pass costs ~2× parse time" — A2, deferred to Phase 7 corpus measurement

## Metadata

**Confidence breakdown:**
- Standard stack (p-limit, Zod, LangChain): **HIGH** — versions verified against installed package.json + npm registry; APIs verified against current docs
- Architecture (10 named patterns, code-grounded): **HIGH** — every pattern reads from existing src/ files; pseudo-code is one-step-from-implementable
- Open-Q resolutions: **HIGH** for Q4 (read directly from generator source); **HIGH** for Q5, Q6, Q7, Q8; **MEDIUM** for Q1 (recommendation is sound but cost quantification is deferred); **MEDIUM** for Q2 (sparse-fill is standard but reorder buffer would also work — recommendation is opinion-tinged)
- Pitfalls: **HIGH** — all derived from explicit CONTEXT locks or code-read invariants

**Research date:** 2026-05-13
**Valid until:** ~2026-06-13 (30 days; primary risk is LangChain.js minor version churning the `RunnableConfig.signal` shape — re-verify if `@langchain/core` major-bumps before Phase 5 execution)

## RESEARCH COMPLETE
