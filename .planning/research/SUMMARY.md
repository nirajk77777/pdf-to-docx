# Project Research Summary

**Project:** pdf-to-docx
**Domain:** Node.js / TypeScript hybrid PDF-to-DOCX conversion library + CLI (deterministic pipeline + vision-LLM per-page routing)
**Researched:** 2026-05-12
**Confidence:** HIGH

## Executive Summary

This project occupies a genuine gap in the OSS ecosystem: a Node-native, DOCX-first PDF converter that routes each page to the cheapest strategy that achieves faithful output — deterministic rule-based extraction for clean pages, vision-LLM for everything complex. Every existing tool misses at least one corner of this triangle: Python-native AI parsers (Marker, Docling, LlamaParse) emit Markdown/JSON rather than DOCX; rule-only converters (pdf2docx, now unmaintained) fail on multi-column, scanned, and table-heavy pages; commercial APIs are proprietary. The six-component architecture specified in `plan.md` — Extract / Triage / Deterministic / LLM / Validate / Generate — is well-precedented (structurally Docling without the ML ensemble, plus Marker's LLM-as-enhancer stance), and the shared semantic AST as the only pipeline contract is the right disciplinary anchor.

The recommended stack is firmly established: `pdfjs-dist` v5 (legacy build for Node) + `@napi-rs/canvas` for rendering, `docx` (dolanmiu) for generation, `@anthropic-ai/sdk` / `openai` / `@google/genai` for the three LLM providers, `p-limit` for bounded concurrency, and `zod` v4 as the single schema source for LLM tool-use across all three providers. **Critical correction to plan-of-record:** the `@google/generative-ai` package referenced in `PROJECT.md` Constraints was deprecated by Google on 2025-11-30 and must be replaced with `@google/genai`. **Node floor must be `>=22.12`** because Node 20 reached EOL on 2026-04-30.

Core risks cluster around three themes: (1) faithfulness — the validator must go beyond bag-of-words recall to catch reordering and numeric substitution; (2) pdfjs-specific hazards — CID-mapped/PUA font garbage that makes raw extraction untrustworthy as a validation baseline, the v5 legacy-build Node integration pattern, and memory leaks on large documents; and (3) LLM provider divergence — the three providers differ in tool-use schema dialects, forced-tool semantics, and vision billing, so the provider adapter layer must be built against a lowest-common-denominator JSON Schema from day one.

---

## Key Findings

### Recommended Stack

ESM-first, Node 22+, TypeScript 5.7 with `"module": "NodeNext"`. `pdfjs-dist` v5 is the only library that simultaneously provides structured text items with coordinates, drawing operator lists (needed for table detection in triage), and `render()` to canvas — but in Node it must be imported from the legacy build path (`pdfjs-dist/legacy/build/pdf.mjs`) and paired with a custom `CanvasFactory` backed by `@napi-rs/canvas`. `tsdown` (ESM-first, Rolldown-based) for dual ESM+CJS publish; `vitest` v4 for testing; `@biomejs/biome` v2 for lint+format. Toolchain (`pnpm`, `changesets`, `publint`, `@arethetypeswrong/cli`) is standard 2026 OSS TS practice.

**Core technologies:**
- **Node.js `>=22.12`** — Node 20 EOL was 2026-04-30
- **TypeScript `^5.7`** with `"module": "NodeNext"`
- **`pdfjs-dist ^5.7.284`** — legacy build for Node + custom CanvasFactory
- **`@napi-rs/canvas ^1.0.0`** — prebuilt N-API canvas; no native build pain
- **`docx ^9.6.1`** — no first-class OMML (informs LaTeX-as-text decision)
- **`@anthropic-ai/sdk ^0.95`**, **`openai ^6.37`**, **`@google/genai ^2.1`** (replaces deprecated `@google/generative-ai`)
- **`p-limit ^7.3`** — bounded concurrency
- **`zod ^4.4`** — single AST schema source, generates provider-specific tool schemas via `z.toJSONSchema()`
- **`commander ^14`** — CLI
- **`pino ^10.3`** — structured logging

**What NOT to use:** `@google/generative-ai` (deprecated), `pdf-parse` (unmaintained), Automattic `canvas` (Cairo native build), agent frameworks, `ts-node`, `jest`.

### Expected Features

**Must have (table stakes):**
File-path input/output via CLI + `convert()` library API; TS types and exported AST as public surface; text, headings, paragraphs, lists, bold/italic, alignment, hyperlinks (deterministic); tables with col/row span (LLM-routed); images extracted/embedded; multi-column and scanned PDFs (LLM-routed); page-range subset; per-provider model selection; API keys via env vars; progress indication + run report; MIT license + README.

**Should have (competitive differentiators):**
Hybrid per-page routing (no competitor does this per-page); anti-hallucination validation baked in with per-page flags; multi-provider day 1 with pluggable `LlmProvider`; `--always-llm` and `--no-llm` overrides; single retry on LLM (rate-limit backoff + re-render-at-higher-DPI on validation failure); public reproducible test corpus with quality numbers in README.

**Defer to v1.x:** `--dry-run`, `--estimate-cost`, token/cost in run report, Stream/Buffer I/O, `--force-llm-pages`, `--password` for encrypted PDFs.
**Defer to v2+:** Deterministic table extractor, native OMML, Tesseract OCR fallback, plugin system, URL input.
**Anti-features (do not build):** SaaS endpoint, HTTP service mode, agent frameworks, multi-page LLM calls, auto-translate.

### Architecture Approach

Deterministic DAG — six pure-function modules wired by a thin `pipeline/orchestrate()`, with a shared semantic AST (`Block` discriminated union + `TextRun` + `PageContent` + `DocumentAST`) as the only inter-module contract. A `RunContext` (options, logger, telemetry, abort signal) threaded through every internal function — no globals; safe for concurrent `convert()` calls.

**Modules:**
1. `src/ast/` — foundational leaf; `Block` discriminated union + `TextRun`; zero internal deps; must be stable before all else
2. `src/options/` + `src/context/` — `ConvertOptions` (Zod-validated deep merge), `RunContext`, `Telemetry`, `RunReport`
3. `src/extract/` — sole pdfjs-dist consumer; `openPdf`, `getRawPage`, `renderPage`, `getRawText`, `extractDocumentMetadata`
4. `src/triage/` — pure signal computation on `RawPage`; `TriageDecision { strategy, reasons, signals }`; no pdfjs imports
5. `src/deterministic/` — line clustering → block grouping → classification → run merging
6. `src/llm/` — `LlmProvider` interface + factory + three adapters; system prompt + tool schema owned in `prompt.ts` + `schema.ts`; `retry.ts`
7. `src/validate/` — token recall + LCS ratio + numeric exact-match + length ratio; skips check for PUA/empty pages
8. `src/generate/` — AST-only dependency; source-blind; one renderer per Block type; single shared numbering bank
9. `src/pipeline/` — orchestrator; wires all; p-limit bounded concurrency; validation-retry loop; assembles `RunReport`
10. `src/cli/` — thinnest wrapper over `src/index.ts`

**Key patterns:** discriminated-union `Block` as single contract (generator source-blind); strategy-per-page via pure triage value; provider adapter behind one-method interface; pipeline-as-function not class.

### Critical Pitfalls

1. **pdfjs PUA/CID font garbage makes raw text an unreliable validation baseline** — detect >2% PUA chars (U+E000–U+F8FF) as both a forced-LLM triage signal and a validator skip gate; normalize ligature codepoints before validation; label raw text "raw extraction" not "ground truth."
2. **Bag-of-words recall misses reordering, number flips, cell shuffling** — supplement with ordered LCS ratio, numeric-token exact-match multiset, capitalized-token recall, per-block count sanity.
3. **docx list numbering breaks in Word Online without a single shared abstract bank** — declare numbering once at `Document` construction; reuse one concrete instance per list style.
4. **pdfjs v5 Node integration requires legacy build path + internal worker setup** — import from `pdfjs-dist/legacy/build/pdf.mjs`; set `GlobalWorkerOptions.workerSrc` internally; test in CJS, ESM, Next.js from day one.
5. **Multi-provider tool-use schemas diverge silently** — LCD JSON Schema (no `oneOf`/`anyOf`/recursive `$ref`); thin per-provider adapters; Zod validation of tool output before AST mapping; all three providers in CI on every PR.
6. **LLM self-reported confidence is uncalibrated** — replace with externally computed validator outcomes + triage reason + retry-fired flag.
7. **Concurrency × retries × validation re-renders cascade into rate-limit storms** — cap total attempts per page across all layers; expose optional `costBudgetUSD` guard; wrap entire LLM-attempt-including-retries in p-limit.

---

## Implications for Roadmap

Architecture research proposes a **7-phase decomposition**, derived from the dependency graph:

### Phase 0: Foundations (AST, Options, Context)
Stabilize the shared contract before anything else depends on it. Delivers: `Block`, `TextRun`, `PageContent`, `DocumentAST`, `ConvertOptions` (Zod), `RunContext` + `Telemetry` + `RunReport`, pino logger, CI matrix (ubuntu/macOS/windows × Node 22/24), project scaffold (tsdown, vitest, biome, pnpm, changesets). Avoids Pitfalls 10 (AST breaking changes) and 12 (Windows).

### Phase 1: Extract + Generate (parallel workstreams)
`extract/` is bottleneck for everything downstream; `generate/` depends only on `ast/` — single biggest parallelization opportunity. Delivers: pdfjs legacy-build Node integration with `CanvasFactory`; full extract API; full `generateDocx` with shared numbering bank; dual ESM+CJS publish scaffold; install-matrix CI. Avoids Pitfalls 4, 5, 8.

### Phase 2: Deterministic Backbone + Triage
With `extract/` stable, build both `deterministic/` and `triage/`. Produces first end-to-end conversion (no LLM). Delivers: `computeDocStats`, line clustering, block grouping, heading/list/paragraph classification, run merging, alignment; triage signals with conservative defaults (PUA forced-LLM, scanned <50 items); unit test suite. Avoids Pitfalls 1, 6. **Research flag:** triage thresholds are provisional; calibrate via 5% double-pipeline diff.

### Phase 3: LLM Branch (Anthropic) + Validate (parallel)
Anthropic first — cleanest tool-use API. `validate/` operates on `PageContent` fixtures, independent of real LLM. Delivers: `LlmProvider` interface + factory; LCD JSON Schema; system prompt; tool-input → PageContent mapper; rate-limit backoff + per-page retry cap; `AnthropicProvider`; multi-check `validatePage`; PUA/garbage skip logic. Avoids Pitfalls 2, 3, 7, 11. **Research flag:** system prompt is iterative.

### Phase 4: Orchestration (pipeline, p-limit, retries, RunReport)
Wires extract → triage → branch → validate → generate end-to-end. Delivers: `orchestrate()`, p-limit-bounded LLM calls wrapping entire attempt-including-retries; one-shot re-render-at-higher-DPI retry on validation failure; `RunReport` assembly; `src/index.ts` public entry; integration + round-trip tests; 5% double-pipeline diff sampling. Avoids Pitfall 11.

### Phase 5: Remaining Providers (OpenAI, Google) + CLI
Multi-provider is cheap once interface is right (~50 LoC each). Delivers: `OpenAIProvider`, `GoogleProvider`; CLI flags; human-readable run report printer; three-provider CI smoke test. Avoids Pitfalls 7, 12. **Research flag:** Gemini forced-function-call empirical verification.

### Phase 6: Corpus + Quality Measurement + npm Publish
Quality numbers are the OSS trust signal. Delivers: license-audited corpus (US public-domain govt, CC-BY arXiv, CC0/Gutenberg, synthetic); fetch script; quality run (recall ≥ 0.9, numeric fidelity, multi-column reading order); README results table; npm publish; CONTRIBUTING.md with synthetic-reproduction-only policy. Avoids Pitfalls 9, 10. **Memory stress test** before publish.

### Phase Ordering Rationale

- `ast/` before everything — shared contract.
- `generate/` parallel with `extract/` — biggest speed-up.
- Deterministic backbone before LLM — LLM is high-risk/cost; deterministic produces working conversion sooner.
- One LLM provider before three — Anthropic first; adding providers to correct interface is ~50 LoC.
- CLI last — no business logic.
- Corpus after pipeline stable — quality numbers on changing pipeline are noise.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Versions verified against npm 2026-05-12; Node EOL is dated fact; Google deprecation verified |
| Features | MEDIUM-HIGH | Competitor analysis verified via multiple sources; scope grounded in PROJECT.md/plan.md |
| Architecture | HIGH | Pre-specified in plan.md; validated against Marker/Docling; concrete TS layout from dependency graph |
| Pitfalls | MEDIUM-HIGH | pdfjs/docx HIGH (official issue trackers); LLM provider quirks MEDIUM (field moves quarterly) |

**Overall confidence:** HIGH

### Gaps to Address Before Roadmap
- **PROJECT.md Constraints:** `@google/generative-ai` → `@google/genai` (must correct before roadmap is written)
- **Triage threshold calibration:** initial defaults are educated guesses; retune via 5% diff in Phase 3+
- **LLM prompt engineering:** Phase 3 prompt must be iterated against corpus; plan iteration time
- **Gemini `@google/genai` v2 forced function-call behavior:** empirical verification in Phase 5

---
*Research completed: 2026-05-12*
*Ready for roadmap: yes*
