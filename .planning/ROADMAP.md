# Roadmap — pdf-to-docx v1

**Granularity:** standard (7 phases)
**Mode:** yolo
**Last updated:** 2026-05-12

The phase decomposition follows the research-derived dependency graph: `ast/` must be frozen first (it is the shared contract); `extract/` and `generate/` parallelize (both depend only on `ast/`); deterministic + triage follow extract; the LLM branch lands one provider first (Anthropic) alongside validate; orchestration ties everything together; remaining providers + CLI are thin wrappers; corpus + npm publish is last because quality numbers require a stable pipeline.

## Phases

- [x] **Phase 1: Foundations (AST, Options, Context, CI)** — Freeze the shared semantic AST and the cross-cutting `RunContext`/`Telemetry`/`RunReport` shapes before anything depends on them; stand up CI matrix and Node `>=22.12` enforcement. ✓ 2026-05-12
- [x] **Phase 2: Extract + Generate (parallel)** — Implement the only pdfjs-dist consumer (`extract/`) and, in parallel, the AST-only DOCX generator (`generate/`) with a single shared numbering bank; dual ESM+CJS publish scaffold. ✓ 2026-05-12
- [x] **Phase 3: Deterministic Backbone + Triage** — Produce the first end-to-end PDF → DOCX conversion with no LLM: doc-wide font stats, line/block grouping, classification, run merging, alignment, hyperlinks, plus pure per-page triage signals. ✓ 2026-05-12
- [x] **Phase 4: LLM Branch (Anthropic) + Validate (parallel)** — Bring the vision-LLM page path online with Anthropic as the first provider (LCD JSON Schema, forced tool-use, structured output → AST), plus the multi-check hallucination validator with PUA/empty-text skip rules. (completed 2026-05-12)
- [x] **Phase 5: Orchestration** — Wire extract → triage → branch → validate → generate into the single internal pipeline; bounded LLM concurrency, one-shot re-render-on-validation-failure retry, optional cost guard, 5% double-pipeline diff sample, public `convert()` entry. ✓ 2026-05-13
- [ ] **Phase 6: Remaining Providers + CLI** — Add `OpenAIProvider` and `GoogleProvider` (`@google/genai` v2) behind the same `LlmProvider` interface; ship the CLI; three-provider CI smoke on every PR.
- [ ] **Phase 7: Corpus, Quality Numbers, npm Publish** — License-audited public test corpus, measurable quality numbers in README, memory stress test as release-blocker, MIT license, GitHub public repo, npm publish under semver.

## Phase Details

### Phase 1: Foundations (AST, Options, Context, CI)
**Goal**: A stable shared semantic AST and pipeline plumbing exist that every downstream module can depend on without churn.
**Depends on**: Nothing (first phase)
**Requirements**: AST-01, AST-02, AST-03, AST-04, API-07, DIST-03
**Success Criteria** (what must be TRUE):
  1. `Block`, `TextRun`, `PageContent`, `DocumentAST` are exported from `src/ast/` with the exact shapes specified in `plan.md` — and TypeScript's exhaustiveness check fires when a new block variant is added.
  2. A single Zod v4 schema mirrors the AST and is the source of truth from which TypeScript types and (later) LLM tool-use JSON Schemas are derived.
  3. `package.json` enforces `engines.node >=22.12`; a project initialized on Node 20 refuses to install.
  4. CI runs green on the full matrix (ubuntu / macOS / windows × Node 22 / Node 24) for a hello-world build that imports the AST types.
**Plans**: 3 plans
- [x] 01-01-PLAN.md (Wave 1) -- Package scaffold: package.json (engines.node >=22.12), tsconfig (strict + NodeNext), Biome, vitest, tsdown dual-publish, LICENSE -- API-07, DIST-03
- [x] 01-02-PLAN.md (Wave 2) -- AST + Zod schema: Block/TextRun/PageContent/DocumentAST as discriminated union with z.infer-derived types and assertNever exhaustiveness proof -- AST-01..04
- [x] 01-03-PLAN.md (Wave 2) -- CI matrix: ubuntu/macos/windows x Node 22/24 + engine-floor proof + Dependabot -- DIST-03, API-07


### Phase 2: Extract + Generate (parallel)
**Goal**: Given a real PDF in, structured per-page layout comes out; given an AST in, a valid DOCX file comes out — both verified independently against fixtures.
**Depends on**: Phase 1
**Requirements**: EXT-01, EXT-02, EXT-03, EXT-04, EXT-05, EXT-06, EXT-07, GEN-01, GEN-02, GEN-03, GEN-04, GEN-05, GEN-06, GEN-07, GEN-08, GEN-09, GEN-10, GEN-11, API-06, DIST-04
**Success Criteria** (what must be TRUE):
  1. Opening a real PDF via `openPdf(path)` yields per-page `RawPage` with text items (position + font + style), drawing operators, `hasImages`, plus on-demand 200 DPI PNG rasterization — using pdfjs-dist v5's legacy build path with a custom `@napi-rs/canvas` `CanvasFactory`.
  2. Encrypted PDFs surface a typed error (not silent zero pages); a 5-iteration RSS stress test on a 200-page PDF shows memory within 20% across runs (cleanup discipline verified).
  3. Given a hand-built `DocumentAST` fixture, `generateDocx(ast, out)` produces a DOCX that opens in Microsoft Word desktop **and** Word Online with headings, paragraphs, three+ ordered lists, tables (with col/row span), images, hyperlinks, page breaks, and document metadata rendering correctly — verified via the single-shared-numbering-bank discipline.
  4. The generator never branches on `PageContent.source` — identical AST inputs produce identical DOCX output regardless of which pipeline created the AST.
  5. The published package layout (dual ESM+CJS, `exports` map, types-correct under `@arethetypeswrong/cli` and `publint`) installs and `import { generateDocx }`/`require()`-works in fresh CJS, ESM, and Next.js consumer projects.
**Plans**: 3 plans
- [x] 02-01-extract-PLAN.md (Wave 1) -- src/extract/: pdfjs-dist v5 legacy + @napi-rs/canvas CanvasFactory, RawPage extraction, 200 DPI PNG rasterization, raw text, metadata, typed errors (PdfEncryptedError/PdfOpenError), 5-iter RSS stress harness, license-clean PDF fixtures + MANIFEST -- EXT-01..07, API-06
- [x] 02-02-generate-PLAN.md (Wave 1) -- src/generate/: AST-only source-blind walker, shared abstract numbering bank (5 styles, per-list-instance counter), discriminated-union dispatch with assertNever, OOXML structural verification via jszip + fast-xml-parser, byte-equality source-blindness test -- GEN-01..11, API-06
- [x] 02-03-publish-scaffold-PLAN.md (Wave 2) -- Install-matrix fixtures (CJS, ESM, Next.js) consuming the packed tarball + CI workflow gating every PR -- DIST-04

### Phase 3: Deterministic Backbone + Triage
**Goal**: Clean-text PDFs convert end-to-end with no LLM call, and every page has a pure, loggable triage decision that decides whether the LLM branch will be needed.
**Depends on**: Phase 2
**Requirements**: DET-01, DET-02, DET-03, DET-04, DET-05, DET-06, DET-07, DET-08, DET-09, TRI-01, TRI-02, TRI-03, TRI-04, TRI-05
**Success Criteria** (what must be TRUE):
  1. A clean single-column text PDF passes through `extract → deterministic → generate` end-to-end and produces a DOCX whose headings, paragraphs, ordered/unordered lists, bold/italic runs, alignments, and hyperlinks faithfully match the source — with zero LLM calls.
  2. `computeDocStats(pages)` derives document-wide median font size and a sorted `headingSizes` bucket once per document, and heading levels assigned to blocks are consistent across pages (a "Section X" heading on page 2 is the same H-level as "Section Y" on page 50).
  3. `triagePage(rawPage)` is pure and returns `{ strategy, reasons[], signals }` for every page; multi-column, table-drawing, image-bearing, rotated-text, and PUA-garbage pages route to `"llm"` with a human-readable reason recorded; `alwaysLLM: true` and `noLLM: true` overrides take effect deterministically.
  4. Per-page deterministic confidence starts at 0.95 and is reduced by unhandled signals; the value is observable in the (pre-orchestration) `PageContent` it emits.
**Plans**: 3 plans
- [x] 03-01-PLAN.md (Wave 1) -- AST listStyle + RawPage extension (pageWidth/pageHeight/linkAnnotations/line DrawingOp) + src/deterministic/* (computeDocStats, cluster-lines, join-line, group-blocks, classify-block, detect-alignment, thread-hyperlinks, confidence, buildPage) + generator listStyle routing -- DET-01..09
- [x] 03-02-PLAN.md (Wave 2) -- src/triage/* (signals: columns, pua, table-drawings, rotation, aggregator; pure triagePage with override-first precedence + configurable thresholds) -- TRI-01..05
- [x] 03-03-PLAN.md (Wave 3) -- src/pipeline/run-deterministic.ts + SC#1 integration test + synthetic deterministic-showcase.pdf fixture (internal-only; not exported from src/index.ts) -- DET-01..09, TRI-01

### Phase 4: LLM Branch (Anthropic) + Validate (parallel)
**Goal**: A single rasterized page can be sent to a vision LLM, returned as structured tool-use output, mapped to `PageContent`, and independently checked for hallucinations before being trusted.
**Depends on**: Phase 3
**Requirements**: LLM-01, LLM-02, LLM-03, LLM-04, LLM-05, LLM-10, LLM-11, VAL-01, VAL-02, VAL-03, VAL-05
**Success Criteria** (what must be TRUE):
  1. LangChain.js `BaseChatModel` is the chat-model contract callers see; there is no project-owned `LlmProvider` interface. `src/llm/` owns the system prompt and the LCD JSON Schema as single-source-of-truth constants and binds them via `.bindTools()`; the provider factory is a thin function around `new ChatAnthropic(...)` and never embeds prompts or schema. Errors propagate as LangChain's typed errors (no project-owned error-code normalization in this phase).
  2. The `AnthropicProvider` factory returns a `ChatAnthropic` bound to a hand-written LCD JSON Schema (no `oneOf`/`anyOf`/recursive `$ref` — the same schema is reused for `ChatOpenAI` and `ChatGoogleGenerativeAI` in Phase 6); a single page PNG → Zod-valid `Block[]` via `model.bindTools([tool]).invoke([HumanMessage(image+text)])`. Rate-limit 429s are handled by LangChain's built-in `maxRetries` with exponential backoff (configured at construction time).
  3. The system prompt enforces the three rules verbatim — exact text (no paraphrasing or typo correction), natural reading order (finish a column before moving on), skip page artifacts (page numbers, running headers/footers, watermarks) — and is captured as a single source-of-truth constant.
  4. `validatePage(rawText, pageContent)` runs token recall, ordered LCS ratio, numeric-token multiset equality, and length ratio against configurable thresholds; pages with empty raw text or PUA-character ratio > 2% are skipped with "no validation baseline" noted; validation failures **flag** the page (do not fail the conversion).
**Plans**: 2 plans
- [x] 04-01-PLAN.md (Wave 1) -- src/llm/: Zod LCD schema + SYSTEM_PROMPT + ChatAnthropic factory + convertPage helper + LlmBlock→PageContent mapper + mock unit tests + opt-in live test -- LLM-01 (superseded), LLM-02, LLM-03, LLM-04, LLM-05, LLM-10, LLM-11
- [x] 04-02-PLAN.md (Wave 1) -- src/validate/: tokenize (Unicode word + numeric regex) + validatePage (4 checks + PUA/empty skip + flag-don't-fail + threshold overrides) -- VAL-01, VAL-02, VAL-03, VAL-05

### Phase 5: Orchestration
**Goal**: The library entry `convert(input, output, options)` runs the full hybrid pipeline end-to-end with bounded concurrency, a single retry feedback loop, and an assembled run report.
**Depends on**: Phase 4
**Requirements**: ORCH-01, ORCH-02, ORCH-03, ORCH-04, ORCH-05, ORCH-06, API-01, API-02, API-03, VAL-04
**Success Criteria** (what must be TRUE):
  1. A user calls `convert(input, output, options)` from a Node program and receives a `RunReport` listing per-page strategy, triage reasons, validation flags, and total duration — without setting any global state and safely runnable concurrently in the same process.
  2. Bounded LLM concurrency wraps the **entire** per-page LLM attempt (call + rate-limit retries + validation re-render retry), not just the API call — so a 100-page document with 30 LLM-bound pages never exceeds the configured in-flight limit (default 4).
  3. When a page fails validation, exactly one re-render-at-higher-DPI retry fires (e.g., 200 → 300 DPI); no further retry loops; an optional `costBudgetUSD` aborts the run cleanly when exceeded.
  4. A `--pages 1-10,15,20-22` subset converts only those pages; the 5% double-pipeline diff sample runs both pipelines on a small random fraction of deterministic-eligible pages and records structural disagreement for ongoing triage calibration.
  5. `ConvertOptions` is Zod-validated with deep-merged precedence (defaults < config file < programmatic options < CLI flags) and the public type exports (`Block`, `TextRun`, `PageContent`, `DocumentAST`, `ConvertOptions`, `RunReport`, `TriageDecision`) are stable from `src/index.ts`. The LLM chat-model parameter is typed as LangChain's `BaseChatModel`.
**Plans**: 3 plans
- [x] 05-01-PLAN.md (Wave 1) -- src/convert/: p-limit dep + page-range parser (InvalidPageRangeError, strict semantics) + ConvertOptionsSchema + CONVERT_DEFAULTS + parseConvertOptions deep-merge + RunContext/Logger interfaces -- ORCH-04, ORCH-06, API-03
- [x] 05-02-PLAN.md (Wave 1) -- Upstream refactors: widen convertPage (model: BaseChatModel + optional { signal } -> RunnableConfig); add computeDocStatsFromFontSizes sibling in doc-stats.ts (computeDocStats becomes thin wrapper) -- ORCH-02, API-02
- [x] 05-03-PLAN.md (Wave 2) -- src/convert.ts: convert() orchestrator (two-pass streaming stats, p-limit per-call, processLlmPage helper with one DPI-bump retry, AbortSignal wiring, sparse-array-fill page ordering, RunReport) + src/index.ts barrel updates + delete src/pipeline/run-deterministic.ts + integration tests (noLLM end-to-end + mocked-LLM mixed-page + opt-in live) -- ORCH-01, ORCH-02, ORCH-03, ORCH-04, ORCH-06, API-01, API-02, API-03

### Phase 6: Remaining Providers + CLI
**Goal**: All three LLM providers (Anthropic, OpenAI, Google) work day-one through the same interface, exercised in CI on every PR, and end users can drive a conversion from the shell.
**Depends on**: Phase 5
**Requirements**: LLM-06, LLM-07, LLM-08, LLM-09, API-04, API-05, QUAL-07
**Success Criteria** (what must be TRUE):
  1. The same test PDF produces semantically equivalent DOCX output under `--provider anthropic`, `--provider openai`, and `--provider google` — each backed by the corresponding LangChain.js chat model (`ChatAnthropic`, `ChatOpenAI`, `ChatGoogleGenerativeAI`; the Google path uses `@langchain/google-genai` over `@google/genai` v2, not the deprecated `@google/generative-ai`); switching providers is a single CLI flag with no other code changes.
  2. API keys resolve via env vars (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_API_KEY`) with programmatic override via options; missing keys produce a friendly error pointing the user at the right env var, not a stack trace.
  3. The `pdf-to-docx input.pdf output.docx` binary accepts `--provider`, `--model`, `--dpi`, `--concurrency`, `--always-llm`, `--no-llm`, `--no-validate`, `--pages`, `--verbose`, prints a human-readable per-page run report on completion, and emits structured JSON with `--json`.
  4. CI runs a three-provider smoke fixture (Haiku-class, GPT-mini-class, Gemini Flash) on every PR — provider drift is caught before merge.
**UI hint**: no
**Plans**: 3 plans
- [ ] 06-01-PLAN.md (Wave 1) -- src/llm/provider-openai.ts + to-openai-strict transform + ConvertOptions widen + lazy resolver branch + mocked-LLM + opt-in live tests -- LLM-06, LLM-08, LLM-09
- [ ] 06-02-PLAN.md (Wave 1) -- Cross-doc Gemini drop: ROADMAP.md / REQUIREMENTS.md / PROJECT.md / CLAUDE.md edits per CONTEXT.md scope lock -- LLM-08, LLM-09 (LLM-07 explicitly deferred post-v1)
- [ ] 06-03-PLAN.md (Wave 2) -- src/cli.ts (commander v14) + src/cli/render-report.ts + tsdown bin entry + package.json bin field + .github/workflows/smoke.yml -- API-04, API-05, QUAL-07

### Phase 7: Corpus, Quality Numbers, npm Publish
**Goal**: The project ships publicly with measured quality numbers users can verify, under a permissive license, on the npm registry.
**Depends on**: Phase 6
**Requirements**: QUAL-01, QUAL-02, QUAL-03, QUAL-04, QUAL-05, QUAL-06, DIST-01, DIST-02
**Success Criteria** (what must be TRUE):
  1. The public test corpus is sourced exclusively from license-clean origins (US public-domain government PDFs, CC-BY arXiv papers, CC0 / Project Gutenberg, synthetic-generated PDFs); `corpus/manifest.json` lists each item with origin URL, license, expected difficulty, and per-page-type ground-truth assertions; `corpus/scripts/fetch.ts` reproducibly downloads it (no PDFs committed when license forbids redistribution).
  2. The corpus covers clean single-column text, multi-column academic, scanned/image-only, table-heavy, mixed-content, RTL/non-Latin, and equation-heavy samples — and `pnpm corpus:run` produces measurable numbers (validation pass rate, median token recall, numeric fidelity, reading-order accuracy) that are published in the README.
  3. The 5-iteration memory stress test on a 200-page PDF passes (RSS within 20% across runs) and is gated as a release-blocker in CI.
  4. The package is published to npm under a public name with `changesets`-driven semver; the public GitHub repo carries an MIT `LICENSE`, a README with quickstart + hybrid-routing explainer + corpus quality numbers + per-provider setup, and a `CONTRIBUTING.md` with a synthetic-reproduction-only policy for user-submitted bug PDFs.
**Plans**: 2 plans
- [ ] 04-01-PLAN.md (Wave 1) -- src/llm/: Zod LCD schema + SYSTEM_PROMPT + ChatAnthropic factory + convertPage helper + LlmBlock→PageContent mapper + mock unit tests + opt-in live test -- LLM-01 (superseded), LLM-02, LLM-03, LLM-04, LLM-05, LLM-10, LLM-11
- [ ] 04-02-PLAN.md (Wave 1) -- src/validate/: tokenize (Unicode word + numeric regex) + validatePage (4 checks + PUA/empty skip + flag-don't-fail + threshold overrides) -- VAL-01, VAL-02, VAL-03, VAL-05

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundations (AST, Options, Context, CI) | 3/3 | Complete | 2026-05-12 |
| 2. Extract + Generate | 3/3 | Complete | 2026-05-12 |
| 3. Deterministic Backbone + Triage | 0/0 | Not started | - |
| 4. LLM Branch (Anthropic) + Validate | 2/2 | Complete   | 2026-05-12 |
| 5. Orchestration | 0/0 | Not started | - |
| 6. Remaining Providers + CLI | 0/0 | Not started | - |
| 7. Corpus, Quality Numbers, npm Publish | 0/0 | Not started | - |

## Coverage Summary

**Total v1 requirements:** 75
**Mapped:** 75/75 (100%)
**Orphaned:** 0

| Category | Count | Phases |
|----------|-------|--------|
| AST | 4 | Phase 1 |
| EXT | 7 | Phase 2 |
| GEN | 11 | Phase 2 |
| DET | 9 | Phase 3 |
| TRI | 5 | Phase 3 |
| LLM | 11 | Phase 4 (LLM-01..05, 10, 11), Phase 6 (LLM-06, 07, 08, 09) |
| VAL | 5 | Phase 4 (VAL-01, 02, 03, 05), Phase 5 (VAL-04) |
| ORCH | 6 | Phase 5 |
| API | 7 | Phase 1 (API-07), Phase 2 (API-06), Phase 5 (API-01, 02, 03), Phase 6 (API-04, 05) |
| QUAL | 7 | Phase 6 (QUAL-07), Phase 7 (QUAL-01..06) |
| DIST | 4 | Phase 1 (DIST-03), Phase 2 (DIST-04), Phase 7 (DIST-01, 02) |
