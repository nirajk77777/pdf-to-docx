# Architecture Research

**Domain:** PDF → DOCX hybrid pipeline (Node.js / TypeScript library + CLI)
**Researched:** 2026-05-12
**Confidence:** HIGH (architecture is largely pre-specified in `plan.md`; research validates against Marker / Docling and translates to TS module layout)

This document does not redesign the architecture. The 6-component shape (Extract / Triage / Deterministic / LLM / Validate / Generate) and the shared semantic AST in `plan.md` are taken as given. The job here is to:

1. Pin down a concrete TS module/file layout that fits that design.
2. Make component boundaries (exports vs. internals) explicit.
3. Derive a build order from the dependency graph.
4. Specify the LLM provider interface concretely enough that Anthropic / OpenAI / Google adapters slot in without touching the orchestrator.
5. Validate the design against how Marker and Docling are actually organized, and call out where their patterns translate (or don't).

---

## Validation Against Reference Projects

| Project | Architectural shape | Pattern that translates | Pattern that does NOT translate |
|---|---|---|---|
| **Marker** (datalab-to) | Provider → Builder → Processor → Renderer, orchestrated by a `Converter` over a long-lived `Document` object; 27 default processors, LLM enhancers optional, shared `artifact_dict` of loaded models. | (a) AST-as-document mutated through stages, (b) LLM as an *enhancer* slotted into a deterministic pipeline rather than the whole pipeline, (c) bounded set of opinionated processors over a plugin marketplace. | The 27-processor chain is appropriate for a Python ML monolith with heavy model state; for our TS library it's overkill. We collapse to 2 page-level strategies (deterministic, llm) plus 1 validate pass. We do *not* need a long-lived model dictionary — `pdfjs-dist` and `docx` are stateless. |
| **Docling** (IBM) | Parser backends → pipeline (per-page model ensemble) → post-processing → `DoclingDocument` → serializers (MD/JSON/HTML). | (a) A single canonical semantic document type (`DoclingDocument` ≈ our `DocumentAST`) as the *only* contract between pipeline and renderers, (b) per-page processing then aggregation, (c) renderers are pure functions of the document. | Docling routes every page through the same ML ensemble; our value prop is *not* routing every page through ML — triage is the differentiator. We also do not need pluggable parser backends (pdfjs is the one source of truth) and do not need multiple output formats (DOCX is the one output for v1). |
| **Unstructured** | Strategy enum (`fast` / `hi_res` / `ocr_only`) chosen per-document. | The strategy-per-unit idea, but **applied per-page** rather than per-document — finer-grained, which is our wedge. | Their partition functions return `Element` lists with no nesting (flat). Our AST is nested (lists, tables containing blocks) because DOCX is hierarchical. |
| **LlamaParse / Nougat** | End-to-end LLM/transformer-only. | Validates that "LLM-only" is a viable strategy on hard pages — i.e. the LLM branch in isolation can produce a faithful PageContent. | They have *no* deterministic branch, so they pay the LLM cost on every page. We explicitly route around this. |

**Net takeaway:** the `plan.md` design is structurally closest to **Docling minus the ML ensemble, plus Marker's "LLM as an enhancer of a deterministic path" stance**, expressed in plain TS with no framework layer. The shared semantic document type and per-page strategy routing are well-precedented; the absence of a model registry / framework is appropriate for the smaller surface area.

---

## System Overview

```
                            ┌──────────────────────────────────────┐
                            │             CLI (src/cli)            │
                            │   argv → ConvertOptions → convert()  │
                            └────────────────┬─────────────────────┘
                                             │
                            ┌────────────────▼─────────────────────┐
                            │      Library Entry (src/index.ts)    │
                            │   convert(input, output, options)    │
                            │     = orchestrate() + emit report    │
                            └────────────────┬─────────────────────┘
                                             │
       ┌─────────────────────────────────────┴────────────────────────────────┐
       │                       Orchestrator (src/pipeline)                    │
       │  openPdf → extract pages → computeStats → per-page route →           │
       │  validate → assemble DocumentAST → generate DOCX → RunReport         │
       └──┬───────────────────┬────────────────┬──────────────┬───────────┬──┘
          │                   │                │              │           │
   ┌──────▼──────┐    ┌───────▼──────┐  ┌──────▼──────┐ ┌─────▼─────┐ ┌───▼───┐
   │   extract   │    │    triage    │  │ deterministic│ │    llm    │ │validate│
   │ (pdfjs +    │    │  signals →   │  │ (line cluster│ │ (raster + │ │(recall │
   │  canvas)    │    │  strategy    │  │  + blocks +  │ │  vision + │ │ + len  │
   │ → RawPage   │    │              │  │  classify)   │ │ tool-use) │ │ ratio) │
   └──────┬──────┘    └──────┬───────┘  └──────┬───────┘ └─────┬─────┘ └───┬───┘
          │                  │                 │               │           │
          └──────────────────┴─────────┬───────┴───────────────┘           │
                                       │                                   │
                                ┌──────▼───────────┐                       │
                                │  AST  (src/ast)  │◄──────────────────────┘
                                │ Block / TextRun  │
                                │ PageContent / …  │
                                └──────┬───────────┘
                                       │
                                ┌──────▼───────────┐
                                │ generate         │
                                │ (AST → docx lib) │
                                └──────────────────┘
```

---

## Recommended Project Structure

```
pdf-to-docx/
├── src/
│   ├── index.ts                       # Library entry: exports convert(), AST types, ConvertOptions
│   │
│   ├── ast/                           # FOUNDATIONAL — no internal deps
│   │   ├── index.ts                   # Re-exports Block, TextRun, PageContent, DocumentAST, DocumentMetadata
│   │   ├── types.ts                   # All AST type definitions (discriminated unions)
│   │   └── guards.ts                  # isHeading(b), isList(b), etc. (type predicates)
│   │
│   ├── options/                       # FOUNDATIONAL — no internal deps
│   │   ├── index.ts                   # ConvertOptions type + defaults + merge()
│   │   ├── schema.ts                  # Zod schema for validation (also used to parse config files)
│   │   └── defaults.ts                # DEFAULT_OPTIONS constant
│   │
│   ├── context/                       # FOUNDATIONAL — RunContext threaded through pipeline
│   │   ├── index.ts                   # RunContext { options, logger, telemetry, abortSignal }
│   │   ├── logger.ts                  # Minimal pino-style logger interface + console impl
│   │   └── telemetry.ts               # PerPageTelemetry collector → produces RunReport
│   │
│   ├── extract/                       # depends on: ast, context
│   │   ├── index.ts                   # exports openPdf(input) → PdfHandle; getRawPage(handle, n) → RawPage
│   │   ├── pdf.ts                     # pdfjs-dist wrapper, document open/close lifecycle
│   │   ├── layout.ts                  # extractTextItems(page) → TextItem[] with font/style/coords
│   │   ├── drawings.ts                # parseOperatorList(page) → { rects, lines, hasImages }
│   │   ├── raster.ts                  # renderPage(page, dpi) → PNG Buffer via @napi-rs/canvas
│   │   ├── metadata.ts                # extractDocumentMetadata(handle) → DocumentMetadata
│   │   └── types.ts                   # RawPage, TextItem, DrawingOps (extract-internal shapes)
│   │
│   ├── triage/                        # depends on: extract (types), context
│   │   ├── index.ts                   # exports triagePage(page, opts) → TriageDecision
│   │   ├── signals.ts                 # countTextItems, hasRotated, estimateColumns, detectTabular, hasImages
│   │   ├── columns.ts                 # x-axis projection / occupancy band algorithm
│   │   └── decide.ts                  # combines signals + thresholds → strategy + reasons[]
│   │
│   ├── deterministic/                 # depends on: ast, extract (types), context
│   │   ├── index.ts                   # exports deterministicPage(page, stats) → PageContent
│   │   ├── stats.ts                   # computeDocStats(pages) → { medianFontSize, headingSizes[] }
│   │   ├── lines.ts                   # clusterIntoLines(items) + joinIntoLineText
│   │   ├── blocks.ts                  # groupLinesIntoBlocks(lines, stats)
│   │   ├── classify.ts                # classifyBlock(block, stats) → Block (heading/list/paragraph)
│   │   ├── runs.ts                    # buildRuns(items) → TextRun[] (merge bold/italic)
│   │   └── alignment.ts               # detectAlignment(block) → 'left'|'center'|'right'
│   │
│   ├── llm/                           # depends on: ast, context
│   │   ├── index.ts                   # exports convertPageWithLLM(png, pageNumber, ctx) → PageContent
│   │   ├── provider.ts                # LlmProvider interface + factory by name
│   │   ├── schema.ts                  # JSON Schema for tool-use input (mirrors Block[])
│   │   ├── prompt.ts                  # SYSTEM_PROMPT constant + buildUserMessage(pageNumber)
│   │   ├── map.ts                     # mapToolInputToPageContent(rawToolInput) → PageContent
│   │   ├── retry.ts                   # withBackoff(fn) — generic exponential retry for rate-limits
│   │   └── providers/
│   │       ├── anthropic.ts           # AnthropicProvider implements LlmProvider
│   │       ├── openai.ts              # OpenAIProvider implements LlmProvider
│   │       └── google.ts              # GoogleProvider implements LlmProvider
│   │
│   ├── validate/                      # depends on: ast, extract (raw text), context
│   │   ├── index.ts                   # exports validatePage(rawPage, content, opts) → ValidationResult
│   │   ├── extractRawText.ts          # rawPdfText(rawPage) → string (uses pdfjs getTextContent)
│   │   ├── concatRuns.ts              # concatPageContentText(content) → string
│   │   └── metrics.ts                 # tokenRecall(raw, llm), lengthRatio(raw, llm)
│   │
│   ├── generate/                      # depends on: ast only — INTENTIONALLY isolated
│   │   ├── index.ts                   # exports generateDocx(ast, output) → Promise<void>
│   │   ├── document.ts                # builds the top-level Document with numbering config + metadata
│   │   ├── blocks/                    # one renderer per block type
│   │   │   ├── heading.ts
│   │   │   ├── paragraph.ts
│   │   │   ├── list.ts
│   │   │   ├── table.ts
│   │   │   ├── image.ts
│   │   │   ├── pageBreak.ts
│   │   │   └── horizontalRule.ts
│   │   ├── runs.ts                    # textRunToDocx(run) → TextRun (docx lib)
│   │   └── numbering.ts               # Shared numbering reference config
│   │
│   ├── pipeline/                      # depends on: ALL of the above
│   │   ├── index.ts                   # exports orchestrate(input, output, options) → RunReport
│   │   ├── concurrency.ts             # p-limit wrapper for LLM calls
│   │   ├── perPage.ts                 # routePage(rawPage, stats, ctx) → PageContent (calls triage + branch)
│   │   ├── retryLlm.ts                # one-shot re-render-at-higher-DPI retry on validation failure
│   │   └── report.ts                  # assembleRunReport(telemetry) → RunReport
│   │
│   └── cli/                           # depends on: index, options
│       ├── index.ts                   # bin entrypoint (#!/usr/bin/env node)
│       ├── args.ts                    # argv → ConvertOptions (uses options/schema)
│       └── output.ts                  # human-readable report printer
│
├── tests/
│   ├── unit/                          # per-module, mirror src/ tree
│   │   ├── ast/
│   │   ├── triage/signals.test.ts
│   │   ├── deterministic/lines.test.ts
│   │   ├── deterministic/blocks.test.ts
│   │   ├── validate/metrics.test.ts
│   │   ├── generate/blocks/*.test.ts
│   │   └── llm/map.test.ts            # tests tool-input → AST mapping (no network)
│   │
│   ├── integration/
│   │   ├── deterministic-path.test.ts # PDF → AST via deterministic only
│   │   ├── llm-path.test.ts           # PDF → AST with mocked LlmProvider
│   │   ├── full-conversion.test.ts    # PDF → DOCX end-to-end (mocked LLM)
│   │   └── round-trip.test.ts         # generated DOCX text contains source PDF text
│   │
│   ├── fixtures/
│   │   ├── pdfs/                      # tiny synthetic PDFs (clean text, two-column, table, scanned)
│   │   ├── pages/                     # serialized RawPage JSON for unit tests w/o pdfjs
│   │   └── ast/                       # canonical AST snapshots
│   │
│   └── snapshots/                     # vitest __snapshots__ for AST + run-report shapes
│
├── corpus/                            # public test corpus (separate from unit fixtures)
│   ├── manifest.json                  # url + license + expected metrics per doc
│   └── scripts/fetch.ts               # download script (CI does not commit binaries)
│
├── plan.md
├── PROJECT.md (in .planning/)
└── package.json
```

### Structure Rationale

- **`ast/` and `options/` are leaf modules with zero internal deps.** Everything else imports from them. They are the only modules that can be safely written in isolation; nothing else can start until `ast/` is stable.
- **`generate/` depends *only* on `ast/`.** This is intentional: it means the DOCX writer is decoupled from how the AST was produced. You can build it in parallel with `extract`/`triage`/`deterministic`/`llm` provided you have AST fixtures. This is the same separation Docling has between `DoclingDocument` and its serializers.
- **`extract/` is the only module that touches pdfjs-dist.** Both `triage/` and `deterministic/` consume `RawPage` and have no awareness of pdfjs. `validate/` is the one slight bend: it asks `extract/` to do a *separate* `getTextContent()` call (the "raw text" baseline). That belongs in `extract/` and is re-exported, not duplicated in `validate/`.
- **`llm/providers/` is the only place where Anthropic / OpenAI / Google SDKs are imported.** The rest of the codebase only sees the `LlmProvider` interface. This contains the "switch a provider" blast radius to one folder.
- **`pipeline/` is the integrator and has no domain logic of its own.** It only wires modules together, applies concurrency, and assembles telemetry. This is critical: if `pipeline/index.ts` starts growing logic (signal computation, AST manipulation), that logic is in the wrong place.
- **`cli/` is the thinnest possible wrapper** over `src/index.ts`. It exists so that no business logic is coupled to argv. This matches the "library-first, CLI second" stance in PROJECT.md.

---

## Component Boundaries (Public Surface)

| Module | Public exports | Private (do not import from outside) |
|---|---|---|
| `ast` | `Block`, `TextRun`, `PageContent`, `DocumentAST`, `DocumentMetadata`, type guards | (none — all public) |
| `options` | `ConvertOptions`, `DEFAULT_OPTIONS`, `mergeOptions(partial)`, `parseOptionsFromJson(str)` | `optionsSchema` (zod internal) |
| `context` | `RunContext`, `createContext(opts)`, `Logger`, `Telemetry`, `RunReport` | concrete impl classes |
| `extract` | `openPdf(input) → PdfHandle`, `getRawPage(handle, n) → RawPage`, `renderPage(page, dpi) → Buffer`, `getRawText(page) → string`, `extractDocumentMetadata(handle)`, `type RawPage`, `type TextItem` | `parseOperatorList`, internal canvas wiring |
| `triage` | `triagePage(page, opts) → TriageDecision`, `type TriageDecision = { strategy: 'deterministic' \| 'llm'; reasons: string[]; signals: Signals }` | per-signal helpers |
| `deterministic` | `computeDocStats(pages) → DocStats`, `deterministicPage(page, stats, ctx) → PageContent` | line/block/classify helpers |
| `llm` | `convertPageWithLLM(png, pageNumber, ctx) → PageContent`, `type LlmProvider`, `createProvider(name, config) → LlmProvider` | concrete provider classes, prompt strings, tool schema |
| `validate` | `validatePage(rawPage, content, opts) → ValidationResult`, `type ValidationResult = { passed: boolean; recall: number; lengthRatio: number; reasons: string[] }` | metric helpers |
| `generate` | `generateDocx(ast, output) → Promise<void>` | per-block renderers, numbering config |
| `pipeline` | `orchestrate(input, output, options) → Promise<RunReport>` | (none) |
| `src/index.ts` | `convert(input, output, options?) → Promise<RunReport>`, re-exports all AST types, re-exports `ConvertOptions`, re-exports `LlmProvider` (so users can plug custom ones) | nothing |

### `ast/` shape (the contract)

`ast/types.ts` is the single source of truth — taken verbatim from `plan.md`:

```ts
export type Alignment = 'left' | 'center' | 'right' | 'justify';

export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  fontSize?: number;
  fontFamily?: string;
  color?: string;       // hex
  equation?: boolean;   // true ⇒ text is LaTeX
}

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; runs: TextRun[]; alignment?: Alignment }
  | { type: 'paragraph'; runs: TextRun[]; alignment?: Alignment; indent?: number }
  | { type: 'list'; ordered: boolean; items: { runs: TextRun[]; level: number }[] }
  | { type: 'table'; rows: TableRow[]; caption?: string }
  | { type: 'image'; data: Buffer; mimeType: string; widthPt?: number; heightPt?: number; caption?: string }
  | { type: 'pageBreak' }
  | { type: 'horizontalRule' };

export interface TableRow { cells: TableCell[]; }
export interface TableCell { blocks: Block[]; colSpan?: number; rowSpan?: number; header?: boolean; }

export interface PageContent {
  pageNumber: number;
  blocks: Block[];
  source: 'deterministic' | 'llm';
  confidence: number;     // 0..1
  notes?: string[];
}

export interface DocumentMetadata {
  title?: string; author?: string; subject?: string; keywords?: string[];
  creator?: string; producer?: string; createdAt?: Date; modifiedAt?: Date;
}

export interface DocumentAST {
  pages: PageContent[];
  metadata: DocumentMetadata;
}
```

The decision to keep AST **purely semantic with no x/y coordinates** is the discipline that lets both pipelines plug into one generator. `Block` and `TextRun` know nothing about PDF points, pdfjs items, or font dictionaries. That's `extract/`'s problem.

---

## LLM Provider Interface (concrete)

In `src/llm/provider.ts`:

```ts
import type { PageContent } from '../ast';

export interface LlmProviderConfig {
  apiKey: string;
  model: string;                          // provider-specific id, e.g. "claude-sonnet-4-5"
  maxTokens?: number;
  temperature?: number;                   // default 0 — determinism is a feature
  timeoutMs?: number;                     // request timeout
}

export interface LlmCallInput {
  pngBuffer: Buffer;
  pageNumber: number;
  systemPrompt: string;                   // injected by orchestrator (not provider-owned)
  toolSchema: ToolSchema;                 // injected: JSON schema for Block[] tool-use
}

export interface LlmCallResult {
  toolInput: unknown;                     // raw JSON the model passed to the tool
  usage?: { inputTokens: number; outputTokens: number };
  modelVersion: string;                   // for run report
}

export interface LlmProvider {
  readonly name: 'anthropic' | 'openai' | 'google' | string;
  call(input: LlmCallInput): Promise<LlmCallResult>;
}

export type ProviderFactory = (config: LlmProviderConfig) => LlmProvider;

export function createProvider(
  name: 'anthropic' | 'openai' | 'google',
  config: LlmProviderConfig
): LlmProvider;
```

**Where retry/backoff lives:**

| Concern | Lives in | Why |
|---|---|---|
| Rate-limit / 429 retry with exponential backoff | `src/llm/retry.ts` — wraps `provider.call()` | Generic across all providers; provider clients should *not* swallow 429s, they should throw a tagged error |
| Network/timeout retry (1 attempt) | `src/llm/retry.ts` | Same reason |
| Re-render-at-higher-DPI retry on validation failure | `src/pipeline/retryLlm.ts` | This is a *pipeline* decision (it requires re-rendering and re-validating) — not a provider concern |
| Provider-specific error shape normalization | each `src/llm/providers/*.ts` | Each SDK throws differently; normalize to `LlmProviderError { code: 'rate_limit' \| 'auth' \| 'timeout' \| 'invalid_tool_input' \| 'unknown' }` |

Result: the provider files stay thin (~50 lines each: build the SDK request, parse the tool-use response, throw normalized errors). All retry policy is in two files, both shared.

---

## Data Flow (exact shapes)

### Page-level flow

```
PdfHandle ──extract.getRawPage(n)──▶ RawPage {
                                        pageNumber, widthPt, heightPt,
                                        textItems: TextItem[],
                                        drawings: { rects[], lines[], hasImages },
                                        rotation, _pdfjsPage (private handle for rendering)
                                      }
                                            │
                              ┌─────────────┴─────────────┐
                              │                           │
              triage.triagePage(page)               (independent of triage)
                              │
                              ▼
              TriageDecision { strategy, reasons, signals }
                              │
                ┌─────────────┴─────────────┐
                │                           │
       strategy = 'deterministic'    strategy = 'llm'
                │                           │
                ▼                           ▼
   deterministic.deterministicPage  extract.renderPage(page, dpi)
        (page, docStats)                    │
                │                           ▼
                │                  llm.convertPageWithLLM(png, n)
                │                           │
                └─────────────┬─────────────┘
                              ▼
                         PageContent
                              │
                              ▼ (if validate.enabled)
              validate.validatePage(rawPage, content)
                              │
                              ▼
                  PageContent (annotated with notes if flagged)
```

### Document-level flow (orchestrator)

```
1. handle = extract.openPdf(input)
2. metadata = extract.extractDocumentMetadata(handle)
3. rawPages = [extract.getRawPage(handle, i) for i in 1..N]    // sequential — pdfjs is single-threaded per doc
4. docStats = deterministic.computeDocStats(rawPages)          // ONCE, across all pages (drives consistent heading levels)
5. contents = await pMap(rawPages, page => routePage(page, docStats, ctx),
                         { concurrency: ctx.options.llm.concurrency }) // bounded only because of llm calls
6. ast = { pages: contents.sort(byPageNumber), metadata }
7. await generate.generateDocx(ast, output)
8. return ctx.telemetry.assembleReport()
```

Note steps 3 and 4 are **document-wide** preconditions. Step 4 cannot start until *all* deterministic-routed pages are known (you need the doc-wide font histogram). Two valid implementations:

- **A (simpler, picked):** Run extract on all pages first, then compute stats, then start per-page work. Adds latency only for the extract phase (which is fast — pdfjs is in-process).
- **B (faster on huge docs):** Compute stats from a sample (first N pages + random sample) and update lazily. YAGNI for v1.

---

## Configuration & Options

Single type `ConvertOptions` in `src/options/`:

```ts
export interface ConvertOptions {
  triage: {
    alwaysLLM: boolean;                  // default false
    scannedTextThreshold: number;        // default 5
    columnGapPt: number;                 // default 20
    tableMinLines: { horizontal: number; vertical: number }; // default {3, 2}
  };
  llm: {
    provider: 'anthropic' | 'openai' | 'google';
    model: string;
    apiKey?: string;                     // falls back to env vars per provider
    dpi: number;                         // default 200
    concurrency: number;                 // default 6
    timeoutMs: number;                   // default 60_000
    maxRetries: number;                  // default 3 (for rate-limits)
  };
  validate: {
    enabled: boolean;                    // default true
    minRecall: number;                   // default 0.9
    lengthRatioRange: [number, number];  // default [0.7, 1.3]
    retryLlmOnFailure: boolean;          // default true — re-render at higher DPI once
  };
  output: {
    docxNumberingReference: string;      // default 'default-numbering'
  };
  logging: {
    level: 'silent' | 'error' | 'warn' | 'info' | 'debug';
  };
}
```

**Merge order (highest priority last, last wins):**

1. `DEFAULT_OPTIONS` (compiled-in)
2. Config file (if present): `.pdf-to-docxrc.json` discovered by walking up from `input`
3. Programmatic options (the `options` arg to `convert()`)
4. CLI flags (only relevant when invoked via CLI)

`mergeOptions(...)` is a deep-merge with a zod re-parse at the end to enforce types and ranges (e.g. `dpi ∈ [72, 600]`, `minRecall ∈ [0, 1]`).

`apiKey` resolution falls back to environment in this order: explicit `options.llm.apiKey` → `PDF_TO_DOCX_{PROVIDER}_API_KEY` → provider's standard env var (`ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GOOGLE_API_KEY`). Resolution happens in `createProvider`, not at config-merge time, so a config without an API key is still valid for library users who inject their own provider instance.

---

## Cross-Cutting Concerns: RunContext

Every pipeline-internal function takes a `RunContext` as its last (or only) argument:

```ts
export interface RunContext {
  options: ConvertOptions;
  logger: Logger;            // { error, warn, info, debug }
  telemetry: Telemetry;      // mutable per-run collector
  abortSignal?: AbortSignal; // user cancellation
}

export interface Telemetry {
  recordPage(p: {
    pageNumber: number;
    strategy: 'deterministic' | 'llm';
    triageReasons: string[];
    confidence: number;
    validation?: ValidationResult;
    llmUsage?: { inputTokens: number; outputTokens: number; modelVersion: string };
    durationMs: number;
    error?: string;
  }): void;
  assembleReport(): RunReport;
}

export interface RunReport {
  pagesTotal: number;
  pagesByStrategy: { deterministic: number; llm: number };
  flagged: Array<{ pageNumber: number; reason: string; recall?: number }>;
  llmCost?: { totalInputTokens: number; totalOutputTokens: number };
  durationMs: number;
  pages: PerPageTelemetry[];
}
```

The orchestrator constructs the context once and threads it. Modules never read process.env or console.log directly — everything is mediated by `ctx.logger` and `ctx.telemetry`. This is what makes the library safely embeddable (no log spam in host applications) and makes telemetry-driven debugging trivial.

---

## Build Order (Phase Implications)

The dependency graph dictates a strict partial order. Anything to the right of `→` depends on everything to its left.

```
[Phase 0]  ast,  options,  context           ← leaves; can be done in parallel within phase
[Phase 1]  extract  →  deterministic.docStats only          (extract is bottleneck for everything)
[Phase 1]  generate     (parallelizable with extract — depends only on ast)
[Phase 2]  deterministic (full)  +  triage   ← both consume RawPage from extract
[Phase 3]  llm  (provider interface + 1 provider + mapper + retry)
[Phase 3]  validate     (parallelizable with llm — depends on extract + ast)
[Phase 4]  pipeline (orchestration + concurrency + retry-on-validate-fail)
[Phase 5]  remaining llm providers (OpenAI, Google)
[Phase 5]  cli
[Phase 6]  corpus + quality measurement + npm publish
```

### Strict precedence (the must-haves)

- **`ast/` must exist and be stable before any pipeline phase.** Every other module imports its types. Changing `Block` mid-build is a cross-cutting rewrite.
- **`options/` and `context/` must exist before any pipeline module is testable in isolation** (every module signature includes `ctx: RunContext`).
- **`extract/` must produce a frozen `RawPage` shape before `triage/` or `deterministic/` can be unit-tested.** Until extract emits something, downstream modules can only be tested against hand-built `RawPage` JSON fixtures (which is fine and recommended for unit tests, but you need at least one real extract output to keep fixtures honest).
- **`validate/` depends on both `extract/` (`getRawText`) and `ast/` (run concatenation).** Cannot start before extract has `getRawText`. Can start before any pipeline branch is complete (it operates on `PageContent`, and you can hand-build those).
- **`generate/` is independent of pipelines once AST is stable** — can be built in parallel with extract/triage/deterministic/llm using AST fixtures. This is the single biggest parallelization opportunity.
- **`pipeline/` cannot start meaningfully until extract + at least the deterministic branch + generate exist.** It can be sketched earlier as a typed skeleton, but it has no working code path to test until those three are live.
- **`cli/` is last** — depends on `src/index.ts` (which depends on `pipeline/`), and adds nothing functionally; it's purely a UX wrapper.

### Within-phase dependencies (subtler)

- Inside `deterministic/`, `stats.ts` must exist before `classify.ts` (heading classification reads docStats). But `lines.ts` → `blocks.ts` → `classify.ts` is a strict chain.
- Inside `llm/`, the **schema, prompt, and mapper can be built and tested without a real provider** — they're pure functions of types. Build the Anthropic provider first because the Anthropic tool-use API is the cleanest of the three (and the schema closely mirrors what OpenAI and Google need). OpenAI/Google adapt to the same `LlmProvider` interface in phase 5.
- Inside `generate/`, `runs.ts` is needed by every block renderer, so build it first. Numbering config (`numbering.ts`) is only needed once you start emitting lists; can lag heading/paragraph renderers.

### Critical-path observations for the roadmapper

1. **The shortest path to a usable smoke test is:** `ast` → `extract` (text-only minimal) → `deterministic` (minimal: paragraphs only) → `generate` (paragraph + headings only). That gives you "clean text PDF in, ugly DOCX out" with no LLM, no triage, no validation. This is the right phase-1 milestone.
2. **`generate/` can and should be parallelized with the pipeline branches** because both sides need only the AST contract. If two contributors exist, split here.
3. **The LLM branch is the highest-risk, lowest-tested area**, but it is *not* the longest critical path. The longest critical path is extract + deterministic + generate. The roadmap should not front-load LLM work — front-load the deterministic backbone, then add LLM as a strategy *into* a working pipeline.
4. **Multi-provider is genuinely cheap once `LlmProvider` is right.** Anthropic in phase 3, OpenAI + Google in phase 5 (or even merged into phase 3 once one is working — they're maybe 50 LoC each).

---

## Testing Structure

| Layer | Location | What it tests | How it tests |
|---|---|---|---|
| Unit | `tests/unit/<module>/*.test.ts` | Pure functions: line clustering, signal computation, AST guards, validation metrics, tool-input mapping | Hand-built fixtures (JSON `RawPage`s, `PageContent`s); zero I/O; vitest snapshots for AST outputs |
| Integration (deterministic) | `tests/integration/deterministic-path.test.ts` | Real pdfjs → real extract → real deterministic → AST | Tiny synthetic PDFs in `tests/fixtures/pdfs/clean-text.pdf`; snapshot the AST |
| Integration (LLM) | `tests/integration/llm-path.test.ts` | Real triage → mocked LLM provider → AST | Stub `LlmProvider` that returns canned tool inputs; verify mapper + validate logic |
| Integration (full) | `tests/integration/full-conversion.test.ts` | PDF → DOCX end-to-end | Mocked LLM; assert DOCX file opens, contains expected runs, has correct numbering |
| Snapshot | `tests/snapshots/` | Stable AST shape + RunReport shape | Vitest `toMatchSnapshot()` for AST; for DOCX, extract text via `mammoth` and snapshot the plain text |
| Corpus | `corpus/scripts/run.ts` | Quality regression on real-world PDFs | Runs `convert()` with each provider, asserts recall ≥ 0.9 per page (not committed binaries — downloaded by CI from manifest) |

**Snapshot strategy:**

- **AST snapshots** are committed (small JSON). Drift means a real change to extraction logic; review and update intentionally.
- **DOCX byte snapshots are NOT committed** (zips are noisy, binary diffs are useless). Instead snapshot the *extracted text* of the DOCX via `mammoth`, plus a structural assertion (e.g. "3 paragraphs, 1 heading, 1 list of 4 items"). This is what Marker and Docling do — they don't snapshot rendered outputs, they snapshot the canonical document.
- **Run-report snapshots** are committed and are the best regression test for the orchestrator (per-page strategy assignment is the integration test).

---

## Architectural Patterns Used

### Pattern 1: Discriminated-Union Domain Type as Single Contract

**What:** `Block` is a discriminated union on `type`. Both pipelines return `Block[]`. The generator switch-cases on `type`.
**Why:** Adding a new block type is one new union variant + one new renderer + one new (optional) pipeline emitter. Zero ripple. TS exhaustiveness checking enforces the switch covers all cases.
**Mirrors:** Docling's `DoclingDocument`; Marker's `Block` hierarchy.

### Pattern 2: Strategy-per-Page via Triage Decision

**What:** `triage()` returns a `TriageDecision` value, not a callback. Pipeline reads the value and dispatches.
**Why:** Triage is pure and testable. Decisions are loggable (every page's reasons go into the run report). New strategies (e.g. future OCR fallback) are added by extending the union, not by editing triage.
**Trade-off:** Triage cannot adaptively re-route based on validation — that's by design. Re-routing on failure happens in `pipeline/retryLlm.ts` as an explicit, capped feedback loop, not by re-running triage.

### Pattern 3: Provider Adapter behind a Thin Interface

**What:** `LlmProvider` interface is intentionally small (one async method, normalized errors). Each provider folder is ~50 LoC.
**Why:** Provider SDKs churn; isolating them means a breaking SDK update touches one file. Also: users can `import type { LlmProvider } from 'pdf-to-docx'` and supply their own (Ollama, Bedrock, custom proxy) without forking.

### Pattern 4: RunContext as Threaded Capability

**What:** `RunContext` (logger, telemetry, options, abort) is passed explicitly through every internal function.
**Why:** No globals. Multiple concurrent `convert()` calls in the same process are safe. Library users can capture per-conversion logs without monkey-patching `console`. Tests inject a mock context.
**Trade-off:** Slightly verbose function signatures. Worth it.

### Pattern 5: Pipeline-as-Function, Not Class

**What:** `orchestrate()` is a function, not a `Pipeline` class. State (telemetry, abort) lives in `RunContext`. The 6 components are functions, not classes.
**Why:** Marker uses classes because Python ML models have lifecycle; we have no model state. Adding class boilerplate for the sake of it is the kind of "framework smell" `plan.md` explicitly rejects. Functions are easier to test, easier to compose, and produce shorter stack traces.

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Coupling generate/ to pipeline/

**What people do:** Generator inspects `PageContent.source` to decide formatting ("LLM-sourced lists are different from deterministic-sourced lists").
**Why wrong:** Breaks the "AST is the only contract" invariant. Any pipeline that emits the AST should produce identical DOCX.
**Instead:** All meaningful distinctions live *in* the AST (e.g. `confidence`, `notes`). `generate/` is `source`-blind.

### Anti-Pattern 2: Triage that Calls Pipelines

**What people do:** Triage runs the deterministic branch, inspects the output, and falls back to LLM if the output looks bad.
**Why wrong:** That's not triage, that's a hidden ensemble. It doubles cost on bad pages and is impossible to attribute in telemetry.
**Instead:** Triage is pure signal-based. Adaptive re-routing happens once, in `pipeline/retryLlm.ts`, on explicit validation failure.

### Anti-Pattern 3: Sharing Mutable Document State Between Modules

**What people do:** Build a `Document` object that each module mutates (Marker-style).
**Why wrong:** Marker can afford this in Python because ML processors are stateful by nature. In our TS world, mutation-driven pipelines are harder to test, harder to parallelize across pages, and harder to reason about than functional immutable transforms.
**Instead:** Each stage returns a new value. `RawPage → PageContent` is a function, not a mutation.

### Anti-Pattern 4: LLM Provider Knows About Prompts

**What people do:** Embed the system prompt and tool schema inside `AnthropicProvider`.
**Why wrong:** Three providers, three copies of the same prompt that drift. The prompt is the most critical artifact in the LLM branch (per `plan.md`) and should have exactly one owner.
**Instead:** `src/llm/prompt.ts` and `src/llm/schema.ts` own these constants. Providers receive them as part of `LlmCallInput`.

### Anti-Pattern 5: A "Smart" Triage That Tries to Be a Classifier

**What people do:** Train or call a model to decide deterministic-vs-LLM.
**Why wrong:** Adds latency, model dependency, and non-determinism for a routing decision that has 5 signals. `plan.md` is explicit: "Telemetry over intelligence."
**Instead:** Threshold-based triage with reasons in the run report. Tune thresholds based on corpus evidence, not by training.

---

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---|---|---|
| Anthropic API | SDK in `src/llm/providers/anthropic.ts`; tool-use only | Normalize 429 → `LlmProviderError('rate_limit')` |
| OpenAI API | SDK in `src/llm/providers/openai.ts`; function-calling mode | GPT-5 tool-use schema differs slightly from Anthropic — `schema.ts` exports both shapes |
| Google Gemini API | SDK in `src/llm/providers/google.ts`; function-calling | Vision input is base64 inline; max image size differs from Anthropic, set in provider |

### Internal Boundaries

| Boundary | Communication | Notes |
|---|---|---|
| `extract` ↔ `triage` | Direct fn call: `triagePage(rawPage, opts)` | Triage reads `RawPage` only; no pdfjs handle leak |
| `extract` ↔ `deterministic` | Direct fn call: `deterministicPage(rawPage, stats, ctx)` | Deterministic does not import pdfjs |
| `extract` ↔ `llm` | Indirect: `extract.renderPage()` → buffer → `llm.convertPageWithLLM(buffer, ...)` | LLM module never sees `RawPage` — only the PNG and page number |
| `extract` ↔ `validate` | Direct fn call: `extract.getRawText(rawPage)` re-used | One canonical raw-text source |
| Any pipeline branch ↔ `generate` | Indirect via `DocumentAST` only | Strict — no other module imports from `generate/` either way |
| All modules ↔ `context` | Last function arg | Threaded explicitly, never via singleton |

---

## Scaling Considerations

This is a library, not a service, so "scale" here means *document size and conversion volume per process*, not user concurrency.

| Scale | Architecture adjustments |
|---|---|
| Small docs (≤50 pages) | Default. Sequential extract, bounded-concurrency LLM, single process. No tuning needed. |
| Medium docs (50–500 pages) | Increase `llm.concurrency` (6 → 12) if provider rate limits allow. Consider streaming the run report rather than buffering all telemetry. |
| Large docs (500+ pages) | The orchestrator should process pages and emit AST in chunks, not hold the entire `PageContent[]` in memory before generation. `generate/` does already stream via the `docx` library's writer — preserve that. Images in AST are `Buffer`s; for large docs, switch `Block.image.data` to a `() => Promise<Buffer>` lazy loader and resolve at generate-time. Document this as a v2 concern. |
| Many docs / batch | Out of library scope. Users wrap `convert()` in `p-limit` themselves. |

**First bottleneck (predicted):** LLM cost & latency on table-heavy documents (all tables route to LLM in v1). Mitigated by per-page concurrency. The architectural lever already exists.

**Second bottleneck:** Memory growth from holding all `RawPage` objects (with text items + drawings) before per-page processing starts. For 1000-page documents this is real. Fix when it shows up by streaming: extract page → process → discard, keeping only stats accumulator and the growing `PageContent[]`.

---

## Sources

- [datalab-to/marker on GitHub](https://github.com/datalab-to/marker) — Provider/Builder/Processor/Renderer architecture and shared `artifact_dict` model pattern
- [Marker architecture overview on DeepWiki](https://deepwiki.com/datalab-to/marker)
- [Docling on GitHub](https://github.com/docling-project/docling) — pipelines + parser backends + `DoclingDocument` data model
- [Docling Technical Report (arXiv 2408.09869)](https://arxiv.org/html/2408.09869v5) — single canonical document type as serializer contract
- [docling-parse on GitHub](https://github.com/docling-project/docling-parse) — separation of PDF parsing backend from semantic pipeline
- `/Users/niraj/Desktop/Projects/pdf-to-docx/plan.md` — primary input, the authoritative architecture spec
- `/Users/niraj/Desktop/Projects/pdf-to-docx/.planning/PROJECT.md` — scope, constraints, key decisions

---
*Architecture research for: PDF → DOCX hybrid pipeline*
*Researched: 2026-05-12*
