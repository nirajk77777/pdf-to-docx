# Requirements — pdf-to-docx v1

**Status:** v1 scope frozen for roadmap planning
**Last updated:** 2026-05-12

This document scopes v1 of pdf-to-docx. All v1 requirements are hypotheses until shipped and validated against the public test corpus.

REQ-ID format: `[CATEGORY]-[NUMBER]`. Categories: AST, EXT (extract), TRI (triage), DET (deterministic), LLM, VAL (validate), GEN (generate), ORCH (orchestration), API (library/CLI surface), QUAL (quality/corpus), DIST (distribution).

---

## v1 Requirements

### AST (Shared Contract)

- [ ] **AST-01**: Export a `Block` discriminated union covering `heading`, `paragraph`, `list`, `table`, `image`, `pageBreak`, `horizontalRule` with all fields specified in plan.md (level, runs, alignment, ordered, items, cells with colSpan/rowSpan/header, data/mimeType, caption)
- [ ] **AST-02**: Export a `TextRun` type with `text`, `bold`, `italic`, `underline`, `strike`, `superscript`, `subscript`, `fontSize`, `fontFamily`, `color`, `equation`, and `href` (hyperlink)
- [ ] **AST-03**: Export `PageContent { pageNumber, blocks, source: "deterministic" | "llm", confidence, notes? }` and `DocumentAST { pages, metadata }`
- [ ] **AST-04**: Provide a Zod v4 schema mirroring the AST that is the single source of truth for both TypeScript types and LLM tool-use JSON Schema generation

### Extract (PDF Parsing)

- [ ] **EXT-01**: `openPdf(input: string | Buffer)` opens a local PDF file via `pdfjs-dist` v5 legacy build with internally configured worker and `@napi-rs/canvas` `CanvasFactory`
- [ ] **EXT-02**: `getRawPage(n)` exposes structured layout per page: text items with `{ text, x, y, width, height, fontName, fontSize, bold, italic, rotated }`, drawing operators (rects + line segments from operator list), and `hasImages` flag
- [ ] **EXT-03**: `renderPage(n, dpi)` rasterizes a page to a PNG Buffer at the requested DPI (default 200)
- [ ] **EXT-04**: `getRawText(n)` returns concatenated raw text via `pdfjs.getTextContent()` for validation use
- [ ] **EXT-05**: `extractDocumentMetadata()` reads PDF info dictionary (title, author, subject, keywords, creator) and exposes a `DocumentMetadata` value
- [ ] **EXT-06**: Resource lifecycle — `page.cleanup()` after each page; `pdfDocument.destroy()` on close — verified by a 5-iteration RSS stress test
- [ ] **EXT-07**: Encrypted/password-protected PDFs fail with a typed error (no silent zero-page output)

### Triage (Per-Page Router)

- [ ] **TRI-01**: `triagePage(rawPage)` returns a pure `TriageDecision { strategy: "deterministic" | "llm", reasons: string[], signals: {...} }`
- [ ] **TRI-02**: Triage signals computed: text-item count, rotated-text presence, estimated column count (x-axis projection), tabular-drawing detection (≥3 horizontal + ≥2 vertical line segments in a region), image presence, PUA-character ratio
- [ ] **TRI-03**: Default thresholds match plan.md (scanned < 5 items, columns ≥ 2 → LLM, table drawings → LLM, images → LLM, rotated text → LLM, PUA ratio > 2% → LLM); thresholds exposed as configurable options
- [ ] **TRI-04**: `alwaysLLM: true` override forces every page to the LLM branch regardless of signals
- [ ] **TRI-05**: `noLLM: true` (offline/privacy) override forces every page to the deterministic branch and emits a warning in the run report when deterministic confidence is low

### Deterministic Pipeline

- [ ] **DET-01**: `computeDocStats(pages)` returns document-level statistics — median font size, sorted set of "heading sizes" (sizes > 1.15× median AND appearing in < 15% of items) — used for consistent heading-level mapping across pages
- [ ] **DET-02**: Cluster text items into lines by y-coordinate (tolerance ≈ half line height); sort top-to-bottom, items left-to-right within a line
- [ ] **DET-03**: Join items into line text; insert a space when horizontal gap exceeds ~0.3× average char width
- [ ] **DET-04**: Group lines into blocks — same font + same size + same bold + vertical gap < 1.5× line height = same block; bullet/numbered markers force their own group
- [ ] **DET-05**: Classify each block: unordered list (`• ● – *`), ordered list (`1. a) i)`), heading (heading-size + short or bold; mapped to H1/H2/H3 by `headingSizes` bucket), otherwise paragraph
- [ ] **DET-06**: Build runs preserving bold/italic by merging consecutive pdfjs items with identical formatting
- [ ] **DET-07**: Detect alignment per block by comparing left and right margins to page bounds (left / right / center)
- [ ] **DET-08**: Hyperlinks — pdfjs link annotations are threaded into `TextRun.href` where they overlap a run
- [ ] **DET-09**: Per-page confidence — start at 0.95; subtract for unhandled signals (many drawings, images)

### LLM Pipeline

- [ ] **LLM-01**: Define `LlmProvider` interface with a single method: `convertPage(input: LlmCallInput) → Promise<LlmCallResult>` where `LlmCallInput` includes `{ pngBuffer, pageNumber, systemPrompt, toolSchema }`
- [ ] **LLM-02**: System prompt enforces three rules verbatim: reproduce exact text (no paraphrasing/normalization/typo correction), emit blocks in natural reading order (finish one column before the next), skip page artifacts (page numbers, running headers/footers, watermarks)
- [ ] **LLM-03**: Force structured output via tool-use: the LCD JSON Schema for `Block[]` is generated from Zod v4 (kept conservative — no `oneOf`/`anyOf`/recursive `$ref` — for compatibility with Anthropic and OpenAI v1 providers)
- [ ] **LLM-04**: Zod-validate tool output before mapping to AST; map directly with no parsing in the happy path
- [ ] **LLM-05**: Implement `AnthropicProvider` (claude vision + forced tool-use) — primary provider for v1
- [ ] **LLM-06**: Implement `OpenAIProvider` (Responses API, `strict: true` tool schema)
- [ ] **LLM-07** *(superseded — Deferred post-v1)*: ~~Implement `GoogleProvider` (Gemini function-declarations, flattened schema; `@google/genai` v2)~~ — v1 ships Anthropic + OpenAI only; Google support lands as its own post-v1 phase.
- [ ] **LLM-08**: Provider selection via `provider: "anthropic" | "openai"` option (CLI: `--provider`); model selection via `model` option (CLI: `--model`)
- [ ] **LLM-09**: API keys via env vars (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`); programmatic override via options
- [ ] **LLM-10**: One LLM call per page (no multi-page batching)
- [ ] **LLM-11**: Provider-shared rate-limit backoff with per-page retry cap; provider-specific 429 normalization into one error code

### Validate (Hallucination Defense)

- [ ] **VAL-01**: `validatePage(rawText, pageContent)` runs four checks: token recall (default min 0.9), ordered LCS ratio (min 0.7), numeric-token exact-match multiset, length ratio (in [0.7, 1.3])
- [ ] **VAL-02**: Skip validation when raw text is empty (scanned page) or PUA-character ratio > 2% (CID-mapped font garbage); note "no validation baseline" in run report
- [ ] **VAL-03**: Flagged pages do NOT fail the conversion; they are listed in the run report with reason
- [ ] **VAL-04**: Optional 5% double-pipeline sample — randomly run both pipelines on a small fraction of deterministic-eligible pages and diff for ongoing triage calibration
- [ ] **VAL-05**: Validation thresholds (`minRecall`, `minLcs`, lengthRatioRange) exposed as options

### Generate (AST → DOCX)

- [ ] **GEN-01**: `generateDocx(ast, output)` walks `DocumentAST.pages[].blocks[]` and emits `docx` library primitives
- [ ] **GEN-02**: Heading → `Paragraph({ heading: HeadingLevel.HEADING_N, children: [...TextRun] })` with bold/italic preserved
- [ ] **GEN-03**: Paragraph → `Paragraph({ children: [...TextRun], alignment })`
- [ ] **GEN-04**: List — single shared abstract numbering bank defined once at `Document` construction; ordered lists reuse one concrete instance per list style (verified rendering in MS Word desktop and Word Online)
- [ ] **GEN-05**: Table → `Table` with col/row span honored; cell contents are arbitrary nested `Block[]`
- [ ] **GEN-06**: Image → `ImageRun` inside a `Paragraph`; width/height in points when known
- [ ] **GEN-07**: Page break → `PageBreak`; horizontal rule → empty paragraph with bottom border
- [ ] **GEN-08**: Hyperlinks — `TextRun.href` rendered via `ExternalHyperlink`
- [ ] **GEN-09**: Equations — `TextRun.equation === true` rendered as plain-text LaTeX in a monospace run (no OMML in v1)
- [ ] **GEN-10**: Document metadata populated from `DocumentMetadata` (title, creator, subject, keywords)
- [ ] **GEN-11**: Generator is source-blind (no branching on `PageContent.source`) — the AST is the only contract

### Orchestration

- [ ] **ORCH-01**: `orchestrate(input, output, options) → Promise<RunReport>` is the single internal pipeline entrypoint
- [ ] **ORCH-02**: Bounded LLM concurrency via `p-limit` (default 4, configurable); the limit wraps the entire per-page LLM attempt including retries
- [ ] **ORCH-03**: One re-render-at-higher-DPI retry per page when validation fails (e.g., 200 → 300 DPI); no further retry loops
- [ ] **ORCH-04**: `RunContext` threaded through every internal function (options, logger, telemetry, abort signal); no globals; safe for concurrent `convert()` calls in the same process
- [ ] **ORCH-05**: Optional `costBudgetUSD` guard aborts the run when cumulative estimated LLM cost exceeds the budget
- [ ] **ORCH-06**: `--pages` option supports a page-range subset (e.g. `1-10,15,20-22`)

### Public API & CLI

- [ ] **API-01**: `convert(input, output, options) → Promise<RunReport>` exported from `src/index.ts` as the primary library entry
- [ ] **API-02**: Public type exports: `Block`, `TextRun`, `PageContent`, `DocumentAST`, `ConvertOptions`, `LlmProvider`, `RunReport`, `TriageDecision`
- [ ] **API-03**: `ConvertOptions` validated via Zod with deep merge of defaults < config file < programmatic options < CLI flags
- [ ] **API-04**: CLI binary `pdf-to-docx` accepts `input.pdf` and `output.docx` positional args plus flags: `--provider`, `--model`, `--dpi`, `--concurrency`, `--always-llm`, `--no-llm`, `--no-validate`, `--pages`, `--verbose`
- [ ] **API-05**: CLI prints a human-readable run report (per-page strategy, confidence, validation flags, reasons, total cost estimate) on completion; structured JSON via `--json`
- [ ] **API-06**: Package publishes both ESM and CJS via tsdown; types-correct under `@arethetypeswrong/cli` and `publint`
- [ ] **API-07**: `engines.node >= 22.12` enforced in `package.json`

### Quality / Corpus

- [ ] **QUAL-01**: Public test corpus sourced from license-clean origins: US public-domain government PDFs, CC-BY arXiv papers, CC0 / Project Gutenberg texts, programmatically synthesized PDFs
- [ ] **QUAL-02**: Corpus covers: clean single-column text, multi-column academic, scanned/image-only, table-heavy, mixed-content, RTL/non-Latin sample, equation-heavy sample
- [ ] **QUAL-03**: `corpus/manifest.json` lists each PDF with origin, license, expected difficulty, and per-page-type ground-truth assertions
- [ ] **QUAL-04**: `corpus/scripts/fetch.ts` reproducibly fetches the corpus from public URLs (no PDFs committed to the repo if license forbids redistribution)
- [ ] **QUAL-05**: Quality run produces measurable numbers — validation pass rate, token recall median, numeric fidelity rate, reading-order accuracy — published in README
- [ ] **QUAL-06**: 5-iteration memory stress test on a 200-page PDF passes with RSS within 20% across runs (gated as a release-blocker)
- [ ] **QUAL-07**: Both providers (Anthropic, OpenAI) exercised in CI on every PR via a tiny shared smoke fixture on cheap models (Haiku-class, GPT-mini-class)

### Distribution

- [ ] **DIST-01**: Public GitHub repository with README (quickstart, hybrid-routing explainer, corpus quality numbers, provider setup), LICENSE (MIT), and CONTRIBUTING.md (synthetic-reproduction-only policy for user-submitted bug PDFs)
- [ ] **DIST-02**: Published to npm under a public package name; semver discipline with `changesets`
- [ ] **DIST-03**: CI matrix: ubuntu/macOS/windows × Node 22 LTS / Node 24
- [ ] **DIST-04**: Install-matrix tests verify the published package works in CJS, ESM, and Next.js consumer projects

---

## v1.x (Deferred to follow-up milestones)

- `--dry-run` mode (triage + cost estimate without LLM calls)
- `--estimate-cost` explicit pre-run cost estimator
- Token usage and per-provider cost in run report
- Stream/Buffer I/O for input and output
- `--force-llm-pages` page-list override
- `--password` flag for encrypted PDFs
- Pluggable user-supplied `LlmProvider` registration

## Out of Scope (Not Built)

- **Native OMML equation rendering** — LaTeX-as-plain-text is sufficient for v1
- **Deterministic table extractor** — all table-bearing pages route to LLM in v1
- **Tesseract / separate OCR pipeline** — scanned pages route to vision LLM
- **Multi-page LLM calls** — one page per call (quality, error attribution)
- **Complex retry/feedback loops** — one re-render retry only
- **Agent frameworks / LangChain / orchestration libraries** — deterministic DAG only
- **LLM-level memory, chains, or tool routing** — LLM is a pure function
- **Plugin / custom Block type system** — AST shape is fixed in v1
- **URL input** — file paths only in v1
- **Multi-file batch mode** — shell composition is the answer in v1
- **HTTP service mode** — CLI + library only
- **SaaS / hosted offering**

---

## Traceability

| REQ-ID | Phase | Status |
|--------|-------|--------|
| AST-01 | Phase 1 | Pending |
| AST-02 | Phase 1 | Pending |
| AST-03 | Phase 1 | Pending |
| AST-04 | Phase 1 | Pending |
| EXT-01 | Phase 2 | Pending |
| EXT-02 | Phase 2 | Pending |
| EXT-03 | Phase 2 | Pending |
| EXT-04 | Phase 2 | Pending |
| EXT-05 | Phase 2 | Pending |
| EXT-06 | Phase 2 | Pending |
| EXT-07 | Phase 2 | Pending |
| TRI-01 | Phase 3 | Pending |
| TRI-02 | Phase 3 | Pending |
| TRI-03 | Phase 3 | Pending |
| TRI-04 | Phase 3 | Pending |
| TRI-05 | Phase 3 | Pending |
| DET-01 | Phase 3 | Pending |
| DET-02 | Phase 3 | Pending |
| DET-03 | Phase 3 | Pending |
| DET-04 | Phase 3 | Pending |
| DET-05 | Phase 3 | Pending |
| DET-06 | Phase 3 | Pending |
| DET-07 | Phase 3 | Pending |
| DET-08 | Phase 3 | Pending |
| DET-09 | Phase 3 | Pending |
| LLM-01 | Phase 4 | Pending |
| LLM-02 | Phase 4 | Pending |
| LLM-03 | Phase 4 | Pending |
| LLM-04 | Phase 4 | Pending |
| LLM-05 | Phase 4 | Pending |
| LLM-06 | Phase 6 | Pending |
| LLM-07 | Deferred (post-v1) | Superseded |
| LLM-08 | Phase 6 | Pending |
| LLM-09 | Phase 6 | Pending |
| LLM-10 | Phase 4 | Pending |
| LLM-11 | Phase 4 | Pending |
| VAL-01 | Phase 4 | Pending |
| VAL-02 | Phase 4 | Pending |
| VAL-03 | Phase 4 | Pending |
| VAL-04 | Phase 5 | Pending |
| VAL-05 | Phase 4 | Pending |
| GEN-01 | Phase 2 | Pending |
| GEN-02 | Phase 2 | Pending |
| GEN-03 | Phase 2 | Pending |
| GEN-04 | Phase 2 | Pending |
| GEN-05 | Phase 2 | Pending |
| GEN-06 | Phase 2 | Pending |
| GEN-07 | Phase 2 | Pending |
| GEN-08 | Phase 2 | Pending |
| GEN-09 | Phase 2 | Pending |
| GEN-10 | Phase 2 | Pending |
| GEN-11 | Phase 2 | Pending |
| ORCH-01 | Phase 5 | Pending |
| ORCH-02 | Phase 5 | Pending |
| ORCH-03 | Phase 5 | Pending |
| ORCH-04 | Phase 5 | Pending |
| ORCH-05 | Phase 5 | Pending |
| ORCH-06 | Phase 5 | Pending |
| API-01 | Phase 5 | Pending |
| API-02 | Phase 5 | Pending |
| API-03 | Phase 5 | Pending |
| API-04 | Phase 6 | Pending |
| API-05 | Phase 6 | Pending |
| API-06 | Phase 2 | Pending |
| API-07 | Phase 1 | Pending |
| QUAL-01 | Phase 7 | Pending |
| QUAL-02 | Phase 7 | Pending |
| QUAL-03 | Phase 7 | Pending |
| QUAL-04 | Phase 7 | Pending |
| QUAL-05 | Phase 7 | Pending |
| QUAL-06 | Phase 7 | Pending |
| QUAL-07 | Phase 6 | Pending |
| DIST-01 | Phase 7 | Pending |
| DIST-02 | Phase 7 | Pending |
| DIST-03 | Phase 1 | Pending |
| DIST-04 | Phase 2 | Pending |
