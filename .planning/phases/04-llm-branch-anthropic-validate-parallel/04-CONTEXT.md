# Phase 4 Context — LLM Branch (Anthropic) + Validate (parallel)

**Phase:** 04 — LLM Branch (Anthropic) + Validate
**Date:** 2026-05-12
**Status:** Context captured; ready for research + planning

---

## Domain

Phase 4 brings the vision-LLM page path online and lands the hallucination-defense layer alongside it. Two independent modules:

- **`src/llm/`** — single-source-of-truth system prompt + LCD JSON Schema (Zod-derived); thin `AnthropicProvider` factory that returns a LangChain `ChatAnthropic` bound via `.bindTools()`. One PNG buffer + page number → Zod-validated `LlmBlock[]` → mapped to `PageContent` with `source: "llm"`. No project-owned `LlmProvider` interface; LangChain's `BaseChatModel` is the contract.
- **`src/validate/`** — pure `validatePage(rawText, pageContent)` running 4 checks (token recall, ordered LCS, numeric multiset, length ratio) against configurable thresholds with PUA/empty-text skip rules. Returns an immutable result; never mutates `PageContent`; never throws to fail the conversion (flag-don't-fail).

No orchestration this phase. No `convert()` entry point. No retry-on-validation-failure loop. Phase 5 owns the wiring.

---

## Spec Lock vs ROADMAP

ROADMAP.md Phase 4 SC#1 explicitly **overrides** REQUIREMENTS LLM-01: there is **no project-owned `LlmProvider` interface**. The contract callers see is LangChain's `BaseChatModel`. REQUIREMENTS LLM-01 should be considered superseded by the ROADMAP success criterion and will be reconciled when REQUIREMENTS.md is touched next (see "Cross-doc Updates" below). Downstream agents: trust ROADMAP SC for this phase.

---

## Locked Decisions

### LCD JSON Schema shape (LLM-03)

- **Single source of truth: Zod 4.** Define `src/llm/schema.ts` with a Zod `discriminatedUnion("type", ...)` mirroring our AST `Block`. Generate JSON Schema via `z.toJSONSchema(LlmTool, { target: "draft-2020-12" })` and pass to `.bindTools([{ name: "submit_page", description, schema }])`.
- **Block variants in v1 LLM output:** `heading | paragraph | list | table | image | page-break | horizontal-rule`. Same set as AST `Block`.
- **TableCell is flat in the LCD.** `LlmCell = { runs: TextRun[], colSpan?: number, rowSpan?: number }` — **no recursive `Block[]` inside cells for v1.** This bounds the schema, avoids `$ref`, and matches what vision LLMs reliably produce. Nested-block table cells remain available in the AST for future use; the LLM just doesn't emit them this phase.
- **Mapping `LlmBlock` → AST `Block`** lives in `src/llm/map-to-page.ts` (one tiny per-variant translator, no parsing in the happy path — Zod has already validated). `LlmCell.runs` lifts to a single-paragraph cell on the AST side.
- **Schema canonical example:**
  ```ts
  const LlmTextRun = z.object({ text: z.string(), bold: z.boolean().optional(), italic: z.boolean().optional(), href: z.string().url().optional() });
  const LlmCell = z.object({ runs: z.array(LlmTextRun), colSpan: z.number().int().optional(), rowSpan: z.number().int().optional() });
  const LlmBlock = z.discriminatedUnion("type", [
    z.object({ type: z.literal("heading"), level: z.number().int().min(1).max(6), runs: z.array(LlmTextRun) }),
    z.object({ type: z.literal("paragraph"), runs: z.array(LlmTextRun), alignment: z.enum(["left","center","right"]).optional() }),
    z.object({ type: z.literal("list"), listStyle: z.enum(["bullet","decimal","lower-alpha","lower-roman","upper-roman"]), items: z.array(z.object({ runs: z.array(LlmTextRun) })) }),
    z.object({ type: z.literal("table"), rows: z.array(z.object({ cells: z.array(LlmCell) })) }),
    z.object({ type: z.literal("image"), alt: z.string().optional() }),
    z.object({ type: z.literal("page-break") }),
    z.object({ type: z.literal("horizontal-rule") }),
  ]);
  // Tool input: { blocks: LlmBlock[] }
  ```
- **Provider compatibility:** Anthropic accepts arbitrary JSON Schema. OpenAI strict mode supports `anyOf` with discriminator + requires `additionalProperties: false` everywhere — researcher must verify the exact shape Zod 4's `toJSONSchema` emits is OpenAI-strict-clean (and add `additionalProperties: false` injection if not). **Gemini is no longer a constraint** (see "Project-level scope change").

### Provider scope change (project-level)

**Drop Gemini for v1.** Two providers only: Anthropic (Phase 4) + OpenAI (Phase 6). This relaxes the LCD schema (no need to flatten away `anyOf`) and removes `@langchain/google-genai` from the dependency tree.

**Cross-doc updates this triggers** (NOT done in this phase — recorded for follow-up):
- `.planning/ROADMAP.md` Phase 6: drop "GoogleProvider" / "Gemini Flash" / "three-provider"; rename to two-provider.
- `.planning/REQUIREMENTS.md`: remove `LLM-07` (GoogleProvider); update `LLM-08` to `"anthropic" | "openai"`; update `LLM-09` to drop `GOOGLE_API_KEY`; update QUAL-07 wording (CI smoke is two-provider).
- `.planning/PROJECT.md` and `CLAUDE.md`: drop `@langchain/google-genai` from stack; remove Gemini mentions in "What NOT to Use" / "Stack" sections; remove the Zod-no-`oneOf`/`anyOf` Gemini caveat.
- `package.json`: do not install `@langchain/google-genai` in Phase 4.

Recommended way to enact: `/gsd-phase` to edit Phase 6 + a small `/gsd-quick` pass over REQUIREMENTS / PROJECT / CLAUDE / ROADMAP. Do this before Phase 6 plan-phase so the planner sees the updated scope.

### System prompt (LLM-02)

- Single source-of-truth constant: `SYSTEM_PROMPT` in `src/llm/system-prompt.ts`.
- Enforces three rules **verbatim** (no paraphrasing):
  1. Reproduce exact text — no paraphrasing, no normalization, no typo correction.
  2. Emit blocks in natural reading order — finish one column before moving to the next.
  3. Skip page artifacts — page numbers, running headers, running footers, watermarks.
- Exact wording is Claude's draft for the planner to land in 04-01; user reviews during execution if it feels off. (Not pre-dictated.)

### Anthropic factory (LLM-05)

- `createAnthropicChatModel(opts: { apiKey?: string; model?: string; maxRetries?: number; timeoutMs?: number }) → ChatAnthropic`.
- Defaults: `model: "claude-sonnet-4-5"` (latest Sonnet at time of plan; researcher to confirm exact model id — vision-capable Sonnet/Opus only); `maxRetries: 3` (LangChain's built-in exponential backoff handles 429s); `timeoutMs: 120_000` (vision pages can be slow).
- API key resolution: explicit `opts.apiKey` wins; else `process.env.ANTHROPIC_API_KEY`; else throw a friendly error pointing at `ANTHROPIC_API_KEY`.
- Errors propagate as LangChain's typed errors. **No project-owned error-code normalization in this phase.** (LLM-11's "provider-specific 429 normalization" is deferred to Phase 6 when a second provider exists to normalize against.)
- Exposes a `convertPage(input: { pngBuffer: Buffer; pageNumber: number }) → Promise<PageContent>` helper that builds the `HumanMessage` (image + tiny per-page user text), invokes the bound model, validates the tool call with Zod, maps to `PageContent` with `source: "llm"` and `confidence: 0.85`. This helper is the single LLM call site; all per-page concurrency / retry-on-validation-failure remains a Phase 5 concern.

### LLM-emitted PageContent shape

- `source: "llm"` (literal — no provider tag in source; provider is logged in the run report by Phase 5's orchestrator).
- `confidence: 0.85` for happy-path LLM pages (fixed; validation outcome does not modify confidence here — Phase 5 may revisit).
- `pageNumber`, `blocks` populated from LLM output.

### Validator surface (VAL-01..03, VAL-05)

- `validatePage(rawText: string, pageContent: PageContent, options?: ValidateOptions) → ValidationResult`.
- **Pure, immutable.** Never mutates `PageContent`. Never throws. Never fails the conversion.
- **`ValidationResult` shape:**
  ```ts
  type ValidationResult = {
    ok: boolean;          // all enabled checks passed (true also when skipped)
    skipped?: "empty" | "pua";   // VAL-02 — if set, ok is true, checks not run
    checks: {
      recall: { value: number; threshold: number; pass: boolean };
      lcs:    { value: number; threshold: number; pass: boolean };
      numeric:{ value: boolean; pass: boolean };           // multiset equality
      length: { ratio: number; range: [number, number]; pass: boolean };
    };
    reasons: string[];   // human-readable, e.g. "recall 0.84 < 0.90"
  };
  ```
- **Skip rules (VAL-02):** If `rawText.trim().length === 0` → `skipped: "empty"`. If `puaRatio(rawText) > 0.02` → `skipped: "pua"`. In both cases `ok: true`, `reasons: ["no validation baseline: <reason>"]`, no checks computed.
- **`ValidateOptions`:** `{ minRecall?: number; minLcs?: number; lengthRatioRange?: [number, number] }` with defaults `0.9`, `0.7`, `[0.7, 1.3]` (per plan.md and CLAUDE.md). Threshold knobs are exposed (VAL-05).

### Validator tokenization & numeric regex — DEFERRED TO RESEARCHER

The exact tokenization rules for token-recall + ordered-LCS, and the exact numeric-token regex, are **NOT locked**. The researcher must:

1. Survey what comparable PDF-faithfulness validators (e.g., Marker, Docling, Nougat eval scripts, IBM's PDF table benchmarks) use for tokenization and numeric extraction.
2. Propose: (a) word-boundary regex with Unicode property escapes, (b) case-folding rule, (c) punctuation handling, (d) whether thousand-separator commas should be normalized before numeric matching, (e) whether scientific notation / percentages / currency are part of the numeric token or separate word tokens.
3. Sample numeric patterns from the planned corpus categories (academic with arXiv equations, government with currency/percentages, scanned with OCR noise) to ground the proposal.
4. Land final regexes + normalization as constants in `src/validate/tokenize.ts` with citations in the plan.

These rules **must** be locked before 04-02 plan execution starts. Until then, defaults exist as placeholders only.

### Test strategy

- **Default unit/integration tests:** `vi.mock('@langchain/anthropic')` to stub `ChatAnthropic` so `.invoke()` returns a canned tool-call. Covers schema-bind correctness, Zod parse, AST mapping, retry-config wiring, validator behavior. No network. Runs on every PR in CI.
- **One opt-in live integration test:** gated by `if (!process.env.ANTHROPIC_API_KEY) test.skip(...)`. Sends one tiny PNG fixture (≤1 page) to Anthropic with the real prompt + tool, asserts a valid Zod parse + sensible block count. Skipped in CI by default; developers run locally with their key.
- **No nock / msw recorded fixtures** in this phase (lower fidelity than mock for our needs, higher maintenance).
- **No three-provider smoke** — that's Phase 6's territory (now two-provider).

### Plan decomposition (2 plans, 1 wave)

- **Wave 1 (parallel — no shared files):**
  - `04-01-llm-anthropic-PLAN.md` — `src/llm/`: `schema.ts` (Zod LCD), `system-prompt.ts` (3-rule constant), `provider-anthropic.ts` (factory + `convertPage` helper), `map-to-page.ts` (LlmBlock → AST). Mock-based unit tests + opt-in live integration test. Requirements: LLM-02, LLM-03, LLM-04, LLM-05, LLM-10. (LLM-11 deferred to Phase 6 normalization pass; LLM-01 superseded by ROADMAP — no interface module.)
  - `04-02-validate-PLAN.md` — `src/validate/`: `tokenize.ts` (researcher-proposed regexes), `validate-page.ts` (4 checks + skip rules + ValidationResult), `pua-ratio.ts` (or import from `src/triage/` — see code context). Pure-function unit tests across hand-built `(rawText, PageContent)` pairs covering the happy path, each individual failure, both skip cases. Requirements: VAL-01, VAL-02, VAL-03, VAL-05.
- **No Wave 2.** No internal `runLlmPage` harness this phase. Phase 5's `convert()` will wire `extract → triage → llm → validate → generate` end-to-end. The mock-based unit tests + opt-in live test in 04-01 give enough single-page confidence; full-pipeline confidence belongs to Phase 5.
- Both plans land independently; no merge ordering required.

---

## Code Context (from prior phases)

- `src/ast/schema.ts` — `Block` discriminated union, `PageContent` shape, `TextRun` (text/bold/italic/href/equation), `TableCell` recursive in AST. The LCD's `LlmCell.runs` lifts to a single-paragraph AST cell during mapping.
- `src/extract/raw-page.ts` — `RawPage` exposes `rasterize(dpi)` returning a PNG `Buffer` (per Phase 2 SC#1). This is the input the LLM call receives. Per-page rasterization is on-demand.
- `src/triage/` — already computes `puaRatio` per page (Phase 3). Validator can either re-import the same PUA-detection helper or inline the computation against `rawText`. **Prefer extracting the PUA-ratio function into a shared `src/util/pua-ratio.ts`** if it's currently inlined in triage; otherwise import. Researcher to confirm where it lives now.
- `src/extract/index.ts` — `openPdf().page(n)` → `RawPage` with `rawText` getter. Validator's `rawText` argument comes from here in Phase 5.
- `src/index.ts` — Phase 4 does **not** modify it. `src/llm/` and `src/validate/` stay internal until Phase 5.
- `src/pipeline/runDeterministic.ts` — internal Phase 3 harness; **no Phase 4 equivalent** (per plan decomposition above).
- Typed-error pattern (Phase 2) — apply if any new errors needed (e.g., `LlmSchemaParseError` if Zod parse fails after retries — but defer that error class to Phase 5's retry loop unless 04-01 needs it for happy-path confidence).
- License: MIT. **No AI co-author trailers in commits.**
- Test fixtures under `tests/fixtures/pdf/` with `MANIFEST.md` — extend, don't duplicate. Phase 4 adds at most one tiny single-page PNG fixture for the opt-in live test (PNG, not PDF — pre-rendered to keep the live test fast and not depend on `src/extract/`).

---

## Canonical References (MANDATORY reading for downstream agents)

- `.planning/ROADMAP.md` — Phase 4 boundary, requirements, success criteria; **SC#1 supersedes REQUIREMENTS LLM-01**
- `.planning/REQUIREMENTS.md` — `LLM-01..05`, `LLM-10`, `LLM-11`, `VAL-01..03`, `VAL-05` verbatim (with the LLM-01 supersession noted above)
- `.planning/PROJECT.md` — core value (faithfulness), no-agent / no-framework principle
- `plan.md` (project root) — original technical plan; **especially** the LLM section, validator threshold defaults, and tool-use forced-output discipline
- `CLAUDE.md` (project root) — LangChain.js boundary ("only as the chat-model/tool-binding layer — no agents, chains, or RAG"), `BaseChatModel` + `.bindTools()` pattern, faithfulness threshold context (`minRecall ≥ 0.9`, length ratio in `[0.7, 1.3]`), "What NOT to Use" list, Anthropic SDK version pin
- `src/ast/schema.ts` — exact `PageContent`, `Block`, `TextRun`, `TableCell` shapes (the contract LLM mapping must produce)
- `src/extract/raw-page.ts` — `RawPage.rasterize(dpi)` shape (PNG buffer input to LLM); `rawText` getter (validator's baseline)
- `src/triage/` — current location of `puaRatio` computation (validator reuses)
- `.planning/phases/03-deterministic-backbone-triage/03-CONTEXT.md` — confidence model (LLM-side fixes confidence at 0.85; deterministic-side starts 0.95 with decrements), `PageContent.source` discriminator usage

External docs the researcher should pull in:
- LangChain.js `ChatAnthropic` — vision content parts (`{ type: "image_url", image_url: { url: "data:image/png;base64,..." } }` vs typed image content); `.bindTools()` signature; `maxRetries` + retry behavior; how `BaseChatModel` typed errors surface
- LangChain.js `BaseChatModel.invoke()` return shape — where the tool call lives (`AIMessage.tool_calls[0].args`)
- Zod 4 `z.toJSONSchema(schema, { target: "draft-2020-12" })` output shape — verify `additionalProperties: false` placement for OpenAI strict mode (forward-looking for Phase 6) and Anthropic compatibility
- Anthropic Messages API forced tool-use (`tool_choice: { type: "tool", name: "submit_page" }`) — confirm LangChain exposes this through `.bindTools(..., { tool_choice: ... })` or equivalent
- Validator tokenization prior art (Marker, Docling, Nougat eval, common PDF-faithfulness eval scripts) — for the deferred tokenization decision
- Unicode PUA block ranges (already cited in 03-CONTEXT.md) — for `puaRatio` reuse

---

## Deferred Ideas (out of scope for Phase 4)

- **OpenAI + Google providers** — Phase 6 (Google now removed entirely from v1; OpenAI remains).
- **Project-owned `LlmProvider` interface** — superseded; `BaseChatModel` is the contract.
- **Provider-specific 429 error-code normalization (LLM-11)** — meaningful only when a second provider exists; defer the normalization pass to Phase 6.
- **Re-render-at-higher-DPI retry on validation failure** — Phase 5 (orchestration territory).
- **Bounded LLM concurrency via `p-limit`** — Phase 5.
- **Internal `runLlmPage` single-page harness** — explicitly NOT this phase (mock tests + opt-in live test cover Phase 4 confidence; Phase 5's `convert()` is the integration point).
- **Cost guard / `costBudgetUSD`** — Phase 5.
- **Recursive-block table cells in LLM output** — flat cells in v1; revisit when a real-corpus page demands nested-block cells inside an LLM-emitted table.
- **OMML equation rendering** — already a project-wide v1 non-goal (LaTeX-as-plain-text).
- **CLI surface** — Phase 6.

---

## Cross-Doc Updates Triggered (NOT this phase)

These follow from the "drop Gemini" decision and should land before Phase 6 starts plan-phase:

1. `/gsd-phase` to edit Phase 6 in ROADMAP.md — remove Gemini / GoogleProvider / `@langchain/google-genai`; rename to two-provider; update SC#1 / SC#4 wording.
2. `/gsd-quick` (or manual edit) on `.planning/REQUIREMENTS.md` — remove `LLM-07`; trim `LLM-08`/`LLM-09`; update `QUAL-07`; mark `LLM-01` as superseded by ROADMAP Phase 4 SC#1.
3. `/gsd-quick` on `CLAUDE.md` and `.planning/PROJECT.md` — drop `@langchain/google-genai` from stack; remove Gemini mentions in alternatives / "What NOT to Use" / Zod caveats.
4. Coverage Summary in ROADMAP.md — recompute LLM count after LLM-07 removal.

---

## Open Questions for the Researcher

1. **LangChain.js `ChatAnthropic` vision content shape.** Exact field path for an image content part in the `HumanMessage` (data-URL string vs typed object). Provide a minimal working example for a PNG buffer.
2. **`.bindTools` + forced tool-use through LangChain.** Does `.bindTools([tool])` allow `tool_choice` configuration to force the `submit_page` tool? Or do we need to pass `tool_choice` as a per-invoke option? Cite the current LangChain.js docs.
3. **`maxRetries` + 429 backoff.** Confirm LangChain's built-in exponential backoff behavior for `ChatAnthropic` (initial delay, multiplier, jitter), and whether it differentiates 429 from other error classes. If retries are not automatic for 429, propose the smallest retry wrapper that fits LLM-11's intent.
4. **Zod 4 `z.toJSONSchema` output for OpenAI strict.** What does `z.toJSONSchema(LlmTool, { target: "draft-2020-12" })` produce for our discriminated union? Does it set `additionalProperties: false` everywhere OpenAI strict requires? If not, propose a small post-processing step.
5. **AIMessage tool-call shape.** Where does the validated tool input live on `AIMessage`? `.tool_calls[0].args` (object) vs string-encoded JSON? Document the exact accessor used in `convertPage`.
6. **Validator tokenization & numeric regex (DEFERRED FROM USER).** Survey Marker / Docling / Nougat eval / IBM PDF benchmarks for tokenization rules and numeric extraction; propose final regex + normalization with citations. Sample arXiv + USGOV + scanned-OCR text to validate.
7. **PUA-ratio helper location.** Is it currently exported from `src/triage/` or inlined? Recommend whether to extract to `src/util/pua-ratio.ts` (so validator + triage share) or import from triage.
8. **Anthropic vision model id.** Confirm the current generally-available vision-capable Sonnet model id (likely `claude-sonnet-4-5` family) and the recommended default for cost/quality.
9. **LangChain.js ESM import paths.** Phase 4 needs `@langchain/anthropic` and `@langchain/core` — confirm the exact import paths (`@langchain/anthropic` for `ChatAnthropic`, `@langchain/core/messages` for `HumanMessage`, etc.) and that they install cleanly in our Node 22 + dual-publish setup.
10. **OpenAI strict-mode forward look (lightweight).** Without locking Phase 6: does OpenAI's Responses API tool schema accept the same Zod-derived JSON Schema verbatim, or does it need a flag/wrapper? A one-paragraph note is enough — used to validate the LCD shape decision.

---

## Success Criteria (verbatim from ROADMAP.md)

1. LangChain.js `BaseChatModel` is the chat-model contract callers see; there is no project-owned `LlmProvider` interface. `src/llm/` owns the system prompt and the LCD JSON Schema as single-source-of-truth constants and binds them via `.bindTools()`; the provider factory is a thin function around `new ChatAnthropic(...)` and never embeds prompts or schema. Errors propagate as LangChain's typed errors (no project-owned error-code normalization in this phase).
2. The `AnthropicProvider` factory returns a `ChatAnthropic` bound to a hand-written LCD JSON Schema (no `oneOf`/`anyOf`/recursive `$ref` — the same schema is reused for `ChatOpenAI` and `ChatGoogleGenerativeAI` in Phase 6); a single page PNG → Zod-valid `Block[]` via `model.bindTools([tool]).invoke([HumanMessage(image+text)])`. Rate-limit 429s are handled by LangChain's built-in `maxRetries` with exponential backoff (configured at construction time).
3. The system prompt enforces the three rules verbatim — exact text (no paraphrasing or typo correction), natural reading order (finish a column before moving on), skip page artifacts (page numbers, running headers/footers, watermarks) — and is captured as a single source-of-truth constant.
4. `validatePage(rawText, pageContent)` runs token recall, ordered LCS ratio, numeric-token multiset equality, and length ratio against configurable thresholds; pages with empty raw text or PUA-character ratio > 2% are skipped with "no validation baseline" noted; validation failures **flag** the page (do not fail the conversion).

**Note re SC#2's "no `oneOf`/`anyOf`/recursive `$ref`" wording:** that constraint was Gemini-driven. With Gemini dropped from v1 (see "Cross-Doc Updates"), the schema may freely use `anyOf` with a discriminator (Anthropic permissive; OpenAI strict supports it). The **substance** of SC#2 — Zod-derived schema, bound via `.bindTools()`, no recursive `$ref` (still avoided for OpenAI-strict cleanliness) — is satisfied by the locked LCD shape above. Update SC#2 wording when ROADMAP.md is touched for the Gemini removal.
