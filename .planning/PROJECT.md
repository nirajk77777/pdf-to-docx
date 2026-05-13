# pdf-to-docx

## What This Is

An open-source Node.js / TypeScript utility that converts PDF documents to DOCX using a hybrid pipeline: deterministic rule-based extraction for clean text pages and vision-LLM extraction for complex pages (multi-column, tables, scanned, images), routed per-page for the best quality-to-cost ratio. Ships as both a CLI and an importable library, published to npm.

## Core Value

**A converted DOCX faithfully reproduces the source PDF's content and reading order — no hallucinated text, no silently dropped pages.** Quality of the conversion is the product. Cost optimization (per-page routing) and speed are secondary; faithfulness is non-negotiable.

## Requirements

### Validated

<!-- Shipped and confirmed valuable. -->

(None yet — ship to validate)

### Active

<!-- Current scope. Building toward v1. -->

- [ ] Open a PDF and expose per-page structured layout (text items with position/font/style, drawing operators, image flag) plus on-demand PNG rasterization
- [ ] Per-page triage router that classifies each page as deterministic-eligible or LLM-required using documented signals (text count, rotation, columns, table drawings, images)
- [ ] Deterministic pipeline: line clustering, block grouping, heading detection from doc-level font stats, list detection, alignment detection, bold/italic run preservation
- [ ] LLM pipeline: rasterize → vision call with structured tool-use output → map directly to AST; system prompt enforces verbatim text, reading order, artifact skipping
- [ ] Pluggable LLM client interface with Anthropic and OpenAI providers all working day 1; Google deferred post-v1
- [ ] Bounded concurrency for LLM calls (configurable, default 4–8 in-flight)
- [ ] Shared semantic AST (Block / TextRun / PageContent / DocumentAST) as the only contract between pipelines and generator
- [ ] Hallucination validation: token recall + length ratio vs. raw pdfjs text; flag (don't fail) out-of-threshold pages
- [ ] DOCX generator that walks the AST and emits headings, paragraphs, ordered/unordered lists, tables (with col/row span), images, page breaks, and document metadata
- [ ] Equation handling as plain-text LaTeX inside TextRuns (no OMML for v1)
- [ ] Run report listing per-page strategy, confidence, validation flags, and reasons
- [ ] CLI entrypoint (`pdf-to-docx input.pdf output.docx` with config flags)
- [ ] Public library API surface (single import returns a `convert(input, output, options)` function plus typed AST exports)
- [ ] Public test corpus sourced from open sources: academic papers, scanned documents, multi-column layouts, table-heavy pages, mixed content
- [ ] Quality measurement on the corpus (validation pass rate, token recall stats per page type) with results reported in README
- [ ] npm publish under a public package name; public GitHub repo with README, license, contribution guide

### Out of Scope

- **Agent / RAG / chain orchestration** — the pipeline is a deterministic DAG with one LLM call in one branch; LangChain.js is used **only** as the chat-model + tool-binding abstraction (`BaseChatModel`, `.bindTools()`), not for agents, chains, RAG, memory, or routing.
- **LLM-level memory, chains, or tool routing** — LLM is a pure function: image in, structured JSON out; all decisions made by orchestrator code
- **Native OMML equation rendering** — LaTeX-as-plain-text is sufficient for v1; OMML XML injection deferred until a real use case demands it
- **Deterministic table extractor** — all table-bearing pages route to LLM in v1; rule-based table extraction added only if token cost becomes a real problem
- **Multi-page LLM calls** — degrades quality and confuses error attribution; one page per call
- **OCR fallback (e.g., Tesseract)** — scanned pages go through the vision LLM; adding a separate OCR pipeline is a future "cheap path" optimization
- **Complex retry/feedback loops** — single retry around LLM call (rate-limit backoff + one re-render-at-higher-DPI on validation failure); anything more elaborate is YAGNI
- **Commercial / SaaS offering** — this is an open-source project; no hosted service, no auth, no billing
- **HTTP service mode** — CLI + library only for v1; service wrapper is downstream user concern

## Context

- **Reference design:** Full architecture is captured in `plan.md` at the project root — the 6 components (Extract, Triage, Deterministic, LLM, Validate, Generate), the shared AST, orchestration, and architectural principles. PROJECT.md and the roadmap derive from that plan.
- **Architectural principles to preserve** (from plan.md):
  - No agents, no RAG, no chains — deterministic DAG. LangChain.js is used **only** as the chat-model + tool-binding abstraction (`BaseChatModel` + `.bindTools()`), never for agent/chain/RAG layers
  - LLM as a pure function — structured output via tool-use, no chains
  - Shared AST as the only contract between pipelines
  - One feedback loop only — single retry on LLM, no elaborate recovery
  - Telemetry over intelligence — a good run report beats "smart" routing
- **Validation strategy:** For maximum paranoia, run both pipelines on a random 5% sample of pages and diff — ongoing calibration of triage rules.
- **Target audience:** Open-source users who need a higher-quality PDF→DOCX conversion than existing free tools and don't want to pay per-page for a commercial API on documents that don't need LLM processing.

## Constraints

- **Tech stack**: Node.js + TypeScript — required (matches plan.md and target distribution)
- **PDF parsing**: `pdfjs-dist` — chosen for structured-layout access and rendering
- **Canvas**: `@napi-rs/canvas` — no native build pain, works on serverless
- **DOCX generation**: `docx` (dolanmiu) — no first-class equation support (informs OMML out-of-scope decision)
- **LLM abstraction**: `@langchain/core` + provider packages (`@langchain/anthropic`, `@langchain/openai`) — `BaseChatModel` is the contract callers consume; we use `.bindTools()` for forced structured output. (The deprecated `@google/generative-ai` remains forbidden; Google/Gemini support is deferred post-v1.)
- **Node version**: `>=22.12` — Node 20 reached EOL on 2026-04-30
- **pdfjs-dist v5 in Node**: import from legacy build path (`pdfjs-dist/legacy/build/pdf.mjs`) with a custom `CanvasFactory` backed by `@napi-rs/canvas`
- **Concurrency**: `p-limit` — bounded LLM concurrency
- **Distribution**: npm registry — public package, semver releases
- **License**: must be OSS-compatible (decision deferred to Phase 1)
- **Faithfulness threshold**: validation default `minRecall ≥ 0.9`, length ratio in `[0.7, 1.3]` (per plan.md)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Hybrid per-page routing (deterministic + LLM) over single-strategy | Best quality-to-cost ratio: clean pages don't need a vision model; complex pages need one | — Pending |
| Shared semantic AST as the only pipeline contract | Lets pipelines plug into one generator; enables future pipelines (OCR, etc.) without refactor | — Pending |
| LangChain.js as the chat-model abstraction (thick) | Standardizes the three providers (`ChatAnthropic` / `ChatOpenAI` / `ChatGoogleGenerativeAI`) behind one `BaseChatModel` interface with built-in tool-binding and retries; no agents/chains/RAG | — Pending |
| LLM output forced through structured tool-use | More reliable than parsing free-form output; maps directly to AST | — Pending |
| Multi-provider (Anthropic + OpenAI) day 1; Google deferred post-v1 | OSS users have different provider preferences; LangChain `BaseChatModel` provides the pluggable interface; v1 scope locked to two providers to reduce schema-LCD and CI surface | — Pending |
| Ship as both CLI and library | CLI for end users, library for embedding into other Node tools | — Pending |
| Equations as plain-text LaTeX, not OMML | Ships faster; OMML XML injection deferred until demand | — Pending |
| Tables handled exclusively by LLM in v1 | Avoids building a complex deterministic table extractor before knowing if it's worth it | — Pending |
| Public test corpus sourced from open sources | Reproducible quality benchmarks; users can verify claims | — Pending |
| Validation flags pages but doesn't fail conversion | User can spot-check; failing on flags would block legitimate edge cases | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-05-12 after initialization*
