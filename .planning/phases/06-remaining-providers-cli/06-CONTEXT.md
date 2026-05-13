# Phase 6 Context — Remaining Providers + CLI

**Phase:** 06 — Remaining Providers + CLI
**Date:** 2026-05-13
**Status:** Context captured; ready for research + planning

---

## Domain

Phase 6 finishes the LLM-provider surface and ships the user-facing CLI:

- **`src/llm/provider-openai.ts`** — symmetric thin factory `createOpenAIChatModel(opts) → ChatOpenAI` mirroring the existing `createAnthropicChatModel`. Same `BaseChatModel` contract → `convertPage()` keeps its existing signature; zero changes to `src/llm/map-to-page.ts`, `schema.ts`, or `system-prompt.ts`. Strict-mode JSON Schema shaping happens at bind time inside the OpenAI factory.
- **`src/cli.ts` (+ `bin/pdf-to-docx`)** — single-command commander v14 binary that translates positional args + flags into `ConvertOptions` and calls `convert()`. Human-readable run-report table by default; `--json` emits the existing `RunReport` shape verbatim on stdout while logs go to stderr.
- **CI** — two-provider live smoke (Anthropic Haiku + OpenAI gpt-mini-class) on every PR from the main repo (forks skip when secrets are absent).

No new orchestration. No retry logic changes. No public AST or `ConvertOptions` shape changes beyond what's required to thread `--provider` / `--model` / `--cost-budget` through the deep-merge chain that already exists.

---

## Project-Level Scope Lock — Drop Gemini for v1

**Decision:** Two providers only — **Anthropic + OpenAI**. Gemini / Google is dropped from v1.

Phase 4's CONTEXT.md proposed this; the cross-doc updates were never executed. **Phase 6 plan-phase must land them before / alongside the implementation plan.** Treat the following as locked scope, not pending discussion:

### Cross-doc updates required (planner must include these as a dedicated plan or first-wave task)

- **`.planning/ROADMAP.md` — Phase 6 entry:**
  - Goal: rephrase from "All three LLM providers" → "Both LLM providers (Anthropic, OpenAI)"
  - Requirements: drop `LLM-07`; keep `LLM-06`, `LLM-08`, `LLM-09`, `API-04`, `API-05`, `QUAL-07`
  - SC#1: replace three-way `--provider` example with two-way (`anthropic | openai`); remove `ChatGoogleGenerativeAI` / `@langchain/google-genai` / `@google/genai` mention
  - SC#4: "two-provider smoke fixture (Haiku-class, GPT-mini-class)" — drop Gemini Flash row
- **`.planning/REQUIREMENTS.md`:**
  - Strike `LLM-07` (mark superseded — "v1 ships Anthropic + OpenAI only; Google deferred")
  - `LLM-08`: change union to `"anthropic" | "openai"`
  - `LLM-09`: remove `GOOGLE_API_KEY`
  - `QUAL-07`: "Both providers exercised in CI on every PR via tiny shared smoke fixture on cheap models (Haiku-class, GPT-mini-class)"
  - Coverage table: mark LLM-07 as `Deferred (post-v1)`
- **`.planning/PROJECT.md`:**
  - Strike `@langchain/google-genai` from the LLM abstraction line
  - Active requirement bullet "Pluggable LLM client interface with Anthropic, OpenAI, and Google providers all working day 1" → "...Anthropic and OpenAI providers all working day 1"
  - Key Decisions: change "Multi-provider (Anthropic + OpenAI + Google) day 1" → "Multi-provider (Anthropic + OpenAI) day 1; Google deferred post-v1"
- **`CLAUDE.md` (project):**
  - Drop `@langchain/google-genai` from the LLM abstraction constraint
  - Drop the Zod-no-`oneOf`/`anyOf` Gemini caveat from the Technology Stack section
  - Remove `@langchain/google-genai` from the dependency table
  - "What NOT to Use" section: leave `@google/generative-ai` entry intact (it remains forbidden); no new entries
- **`package.json`:** do not install `@langchain/google-genai`. Add `@langchain/openai` to `dependencies`.

**Rationale:** Two-provider scope eliminates the Gemini-specific schema gymnastics (no need to flatten `oneOf`/`anyOf`), removes one CI dependency / secret, and matches the project's v1-minimal posture. Gemini support can land cleanly post-v1 as its own phase once the corpus + quality numbers exist to measure against.

---

## Locked Decisions

### Provider factory shape (LLM-06)

- **Symmetric thin factory.** `createOpenAIChatModel(opts: { apiKey?; model?; maxRetries?; timeoutMs? }) → ChatOpenAI` shaped 1:1 with `createAnthropicChatModel`.
- API key resolution: `opts.apiKey` → `process.env.OPENAI_API_KEY` → friendly throw pointing at `OPENAI_API_KEY` (mirrors LLM-09 / Anthropic factory pattern).
- Defaults: temperature `0`, `maxRetries: 3`, `timeoutMs: 120_000`. **Default `model: "gpt-4o-mini"`** (or the current cheapest vision-capable OpenAI model — researcher confirms exact id at plan time and may revise if a newer/cheaper option exists). Same default-confirmation pattern as Anthropic (`claude-sonnet-4-6`).
- **No project-owned `LlmProvider` interface and no registry.** `convertPage()` already takes a `BaseChatModel` — `src/convert.ts`'s lazy model resolution (`opts.llm.chatModel ?? createAnthropicChatModel(opts.llm.anthropic)`) extends with one more branch keyed by `opts.llm.provider`. Mirrors Phase 4's deliberate avoidance of premature abstraction.
- **Provider resolution in `convert()`** (already exists for Anthropic): widen `opts.llm` to carry `provider: "anthropic" | "openai"` (default `"anthropic"`) and `opts.llm.openai?: { apiKey?; model?; ... }`. The lazy resolver becomes:
  ```ts
  const model = needsLlm
    ? (opts.llm.chatModel
        ?? (opts.llm.provider === "openai"
              ? createOpenAIChatModel(opts.llm.openai)
              : createAnthropicChatModel(opts.llm.anthropic)))
    : undefined;
  ```
- **`opts.llm.chatModel` continues to override everything** — programmatic callers can still inject any `BaseChatModel` (their own pre-bound model, a test stub, a different provider).

### LCD JSON Schema reuse for OpenAI (LLM-03 follow-up)

- **Single Zod SSOT remains `src/llm/schema.ts`.** Generated JSON Schema is reused.
- **Strict-mode by default for OpenAI.** OpenAI Responses-API forced tool use with `strict: true` requires:
  - `additionalProperties: false` on every object schema
  - All declared properties listed in `required`
  - No `$ref`, no `oneOf` at the top level (discriminated unions are typically rendered as `anyOf` by Zod — researcher to verify exact emission)
- **Shape the schema at bind time inside `createOpenAIChatModel`** (or a small helper colocated in `provider-openai.ts`). Do NOT mutate the Zod SSOT for OpenAI's benefit. Pure transform on the JSON Schema object before passing into `.bindTools([{ name, description, schema, strict: true }], { tool_choice: "submit_page" })`.
- **Researcher must verify** at plan time:
  1. Exact shape `z.toJSONSchema(LlmToolInput, { target: "draft-2020-12" })` emits in Zod 4 today (does it use `anyOf` for discriminated union? does it add `additionalProperties`? does it mark all keys required?).
  2. OpenAI's current strict-mode constraint list (against `@langchain/openai` ^0.4 / underlying `openai` SDK v6).
  3. The minimal transform set needed — ideally just a recursive walker that injects `additionalProperties: false` and fills `required` from `properties` keys for every object node. Optional fields stay handled via the existing Zod `.optional()` (which omits from required).
- **Acceptance:** the same SSOT schema, transformed once at bind time, yields a valid `Block[]` output from both Anthropic and OpenAI on the existing single-page test fixture.

### Error normalization (LLM-11) — STILL DEFERRED

- **No project-owned error class set in this phase.** LangChain's typed errors continue to propagate. Matches Phase 4's reasoning: two providers don't yet justify an abstraction, and LangChain already gives consistent rate-limit / auth-error semantics across `@langchain/anthropic` and `@langchain/openai`.
- **Friendly auth-error messages** continue to come from the factories themselves at the API-key-resolution boundary (already implemented for Anthropic). The OpenAI factory will mirror this pattern.
- **LLM-11 is downgraded** in scope: the requirement is satisfied for v1 by (a) factory-level friendly auth-key errors and (b) LangChain's built-in retry on 429s with exponential backoff (already configured via `maxRetries: 3`). Mark LLM-11 done in Phase 6 once both providers ship factories with the friendly-throw pattern. If a real consumer asks for normalized error classes post-v1, it's its own phase.

### CLI shape (API-04, API-05)

- **Single-command commander v14 binary.** No subcommands. File location: `src/cli.ts`, built to `dist/cli.js`, registered as `bin.pdf-to-docx` in `package.json`.
- **Positional args:** `input.pdf` `output.docx`. Both required. Missing-arg / bad-path errors get friendly messages and non-zero exit (exit code `1`).
- **Flags (API-04):**
  - `--provider <anthropic|openai>` (default `anthropic`)
  - `--model <id>` (provider default if absent — `claude-sonnet-4-6` / `gpt-4o-mini` or current cheapest vision-capable)
  - `--dpi <number>` (default from `CONVERT_DEFAULTS`)
  - `--concurrency <number>` (default 4 per Phase 5)
  - `--always-llm` / `--no-llm` (mutually exclusive — commander will allow both at parse; CLI translation rejects if both set)
  - `--no-validate`
  - `--pages <spec>` (e.g. `"1-10,15,20-22"` — fed verbatim to `parsePageRange`)
  - `--verbose` (raises pino log level to `debug` on stderr)
  - `--json` (machine-readable run report on stdout — see "Output rendering")
  - `--cost-budget <usd>` (maps to `opts.llm.costBudgetUSD` — only Phase-5 cost knob exposed in v1)
- **No config file flag in v1.** Deep-merge precedence (defaults < programmatic options < CLI flags) stays as Phase 5 defined it; CLI is the outermost layer for the binary. If real users ask for `--config` post-v1, add it then. Keeps Phase 6 minimal.
- **API key handling:** CLI does NOT accept API keys as flags (avoids shell-history / `ps` leakage). Users set `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` in env; library factories resolve from env when `opts.apiKey` is absent. Missing-key error message from the factory is the user-facing failure mode.
- **Node 22 `--env-file` is the recommended doc story** for users who want a `.env`. The library does NOT ship `dotenv` as a dependency.

### Output rendering (API-05)

- **Default (TTY stdout, no `--json`):**
  - Human-readable per-page table on stdout after conversion completes: columns `Page`, `Strategy`, `Confidence`, `Flags` (validation pass/flagged + retried marker), `Reasons` (truncated). Final summary line: `Converted N pages: D deterministic, L LLM (R retried, F flagged) in TIMEms → output.docx`.
  - Log lines (pino) go to **stderr**. In TTY mode, run through `pino-pretty` for readability; in non-TTY, raw JSON log lines on stderr (so pipes to `jq` still work for the log stream).
- **`--json` mode:**
  - Single JSON object on stdout: the existing `RunReport` shape from `src/convert.ts` (pagesTotal, pagesDeterministic, pagesLlm, pagesFlagged, pagesRetried, totalDurationMs) — verbatim. **No new fields added to RunReport in this phase.**
  - Logs continue to stderr as raw JSON (NDJSON) regardless of `--verbose`.
- **Exit codes:** `0` on success (even with validation flags — flag-don't-fail); `1` on `InvalidPageRangeError`, missing API key, `PdfOpenError` / `PdfEncryptedError`, generator errors, or cost-budget abort.
- **No new RunReport fields, no new public types.** API-05's "total cost estimate" wording in REQUIREMENTS is satisfied via the existing `costBudgetUSD` knob — no per-run actual-cost telemetry in v1 (matches the saved feedback memory: keep RunReport minimal until a concrete consumer asks). Planner: note this as a deliberate scope-trim and reflect in the requirement's "Verification" column.

### Two-provider CI smoke (QUAL-07)

- **Live smoke gated by repo secrets, skipped on forks.**
- **Workflow shape:**
  - New job in `.github/workflows/` (extend existing CI or add `smoke.yml`) running on `pull_request` and `push` to main.
  - Skips automatically when `secrets.ANTHROPIC_API_KEY` or `secrets.OPENAI_API_KEY` is empty (fork PRs).
  - Runs vitest against a tiny single-page PNG fixture (reuse / extend the Phase 4 opt-in live fixture path) for both providers using their cheap models — Haiku-class for Anthropic, gpt-4o-mini class for OpenAI.
  - Asserts: (a) tool call succeeds, (b) Zod-parsed `LlmToolInput.blocks` non-empty, (c) at least one block has plausible text. Mirror the existing Phase 4 live test's assertion strength.
- **Budget guard:** the smoke fixture is one tiny page per provider per PR → expected cost a few cents/PR, well under any reasonable monthly cap. No hard budget cap in CI.
- **Drift surface:** if either provider rejects the schema or breaks tool_choice behavior, the PR fails. This is the entire reason for live-in-CI vs mocks.
- **Existing Phase 4 mock-based unit tests stay** — they cover code wiring on every PR including forks. Live smoke is additive.

### Plan decomposition (preliminary — planner refines)

The phase is small enough that 2–3 plans should cover it. Suggested cuts (not locked):

- **Wave 1 (parallel — independent files):**
  - **Plan A — `src/llm/provider-openai.ts` + schema-strict shaping**: OpenAI factory, JSON-Schema strict transform helper, unit tests with `vi.mock('@langchain/openai')`, opt-in live test (gated on `OPENAI_API_KEY`), wire into `src/convert.ts` lazy resolver. Requirements: LLM-06, LLM-08 (provider union), LLM-09 (OpenAI env var).
  - **Plan B — Cross-doc Gemini drop**: surgical edits to ROADMAP.md, REQUIREMENTS.md, PROJECT.md, CLAUDE.md per the locked list above. Adds `@langchain/openai` to `package.json`. Independent of code plans; runs in Wave 1 to clear the way.
- **Wave 2 (depends on Plan A's provider-resolution wiring):**
  - **Plan C — CLI + smoke**: `src/cli.ts`, `bin/` entry, `package.json#bin`, run-report table renderer, `--json` mode, exit-code policy. Plus `.github/workflows/` smoke job (or addition to existing CI). Requirements: API-04, API-05, QUAL-07.

Planner decides final wave layout; the above is the working sketch.

---

## Code Context (from Phase 1–5)

- **`src/llm/provider-anthropic.ts`** — the reference shape for the new OpenAI factory. Same signature, same defaults, same friendly-throw pattern, same `convertPage` reuse. Diff is the SDK class and the strict-mode schema transform.
- **`src/llm/schema.ts`** — Zod SSOT + `LlmToolJsonSchema` constant already generated at module load. Reuse as-is; OpenAI factory transforms the JSON-Schema object before binding.
- **`src/llm/index.ts`** — barrel currently exports only Anthropic factory + helpers. Add `createOpenAIChatModel` export; keep `convertPage` / `LlmBlock` / `LlmToolJsonSchema` re-exports.
- **`src/convert.ts`** — lazy model resolution lives at lines `~104–106` (`const model = needsLlm ? ...`). Extend that one branch to switch on `opts.llm.provider`. **Do not touch the rest of the orchestrator** — concurrency, retry, abort, RunReport assembly all stay as-is.
- **`src/convert/options.ts`** — `ConvertOptionsSchema` is the Zod parser for `opts.llm.*`. Add `provider` + `openai` sub-bag fields. Deep-merge precedence (Phase 5: defaults < programmatic options < CLI flags) handles CLI flag overrides for free.
- **`src/convert/run-context.ts`** — `RunContext.logger` is the pino instance the orchestrator already uses. CLI wires its own pino instance into `opts.logger` (TTY → pretty on stderr; non-TTY → JSON on stderr).
- **`src/llm/provider-anthropic.live.test.ts`** — pattern + fixture for the opt-in live test. Mirror for OpenAI as `provider-openai.live.test.ts`. CI smoke job runs both.
- **Existing test fixtures under `tests/fixtures/`** — reuse the single-page PNG that Phase 4 added. No new fixture needed.
- **`package.json#bin`** — currently absent. New: `"bin": { "pdf-to-docx": "./dist/cli.js" }`. Build output must include `dist/cli.js` with a shebang — tsdown config update needed (researcher confirms exact tsdown directive for shebang preservation + executable bit).
- **`tsdown.config.ts`** — add the CLI entrypoint. Verify `publint` and `attw` still pass with the new bin entry (the install-matrix fixtures from Phase 2 should be re-run; planner adds CLI-bin verification to the matrix if cheap to do so).
- **License: MIT.** No AI co-author trailers in commits.

---

## Canonical References (MANDATORY reading for downstream agents)

- `.planning/ROADMAP.md` (Phase 6 entry, including cross-doc updates list below)
- `.planning/REQUIREMENTS.md` (LLM-06, LLM-08, LLM-09, API-04, API-05, QUAL-07; LLM-07 to be marked superseded)
- `.planning/PROJECT.md` (provider-scope section to be edited)
- `CLAUDE.md` (Technology Stack — to be edited)
- `.planning/phases/04-llm-branch-anthropic-validate-parallel/04-CONTEXT.md` (origin of the two-provider decision; locked schema / system-prompt / Anthropic-factory patterns to mirror)
- `.planning/phases/04-llm-branch-anthropic-validate-parallel/04-RESEARCH.md` (Anthropic vision API patterns; OpenAI section if present)
- `.planning/phases/05-orchestration/05-CONTEXT.md` (Phase 5 concurrency / retry model; the orchestrator is NOT to be changed in Phase 6)
- `src/llm/provider-anthropic.ts` (canonical factory template)
- `src/llm/schema.ts` (LCD SSOT — must NOT be mutated; strict-mode shaping lives in the OpenAI factory)
- `src/convert.ts` (lazy model resolver — only the resolver switch line changes)
- `plan.md` (project root — original architectural plan)

---

## Deferred Ideas (for future phases / backlog)

- **GoogleProvider / Gemini support** — explicitly deferred from v1 in this phase. Re-evaluate post-v1 once the corpus + quality numbers exist as a baseline; would land as its own small phase (Gemini factory + schema flattening + three-provider CI smoke + cross-doc revert).
- **Project-owned error normalization (LLM-11 in its original scope)** — full `LlmRateLimitError` / `LlmAuthError` / `LlmTransientError` set across providers. Deferred until a real consumer needs it; current friendly-auth-error pattern plus LangChain types is enough for v1.
- **CLI `--config <path>` config-file support** — Phase 5's deep-merge precedence chain already supports it conceptually; CLI flag wiring deferred until users ask. Node 22 `--env-file` covers the env-var case.
- **Per-run actual-cost telemetry in RunReport** — current `costBudgetUSD` is a forward guard, not a post-hoc total. A `costEstimateUSD` field on RunReport is a clear future addition; not done in v1 to keep the report minimal (per `feedback_v1_minimal.md`).
- **Subcommand CLI structure** (`pdf-to-docx convert ...`, `pdf-to-docx benchmark ...`) — Phase 7's corpus benchmark could plausibly want its own subcommand; revisit there.
- **CLI bin install-matrix verification** (verifying the `bin` shebang + executable bit works on a fresh install across CJS/ESM/Next.js fixtures) — nice to have; planner decides whether to fold into Phase 2's existing install-matrix.

---

## Cross-doc Updates (must happen during Phase 6)

These edits are LOCKED scope and must land as part of Phase 6 plans (Plan B sketch above). Capturing here so the planner sees them up front.

1. ROADMAP.md Phase 6 — two-provider rewording (Goal, Requirements, SC#1, SC#4)
2. REQUIREMENTS.md — strike LLM-07; narrow LLM-08; drop GOOGLE_API_KEY from LLM-09; rewrite QUAL-07; mark LLM-07 deferred in coverage table
3. PROJECT.md — drop `@langchain/google-genai`; update Active req bullet; update Key Decision row
4. CLAUDE.md — drop `@langchain/google-genai` from constraint + stack; drop Gemini no-`oneOf`/`anyOf` caveat
5. package.json — add `@langchain/openai`; do NOT add `@langchain/google-genai`
6. (Optional) Coverage table footnote in REQUIREMENTS.md noting Gemini is a post-v1 phase

---

## Open Items for Researcher

1. **Zod 4 → JSON Schema emission**: exact shape of `z.toJSONSchema(LlmToolInput, { target: "draft-2020-12" })` today. Does it use `anyOf` for the discriminated union? Does it add `additionalProperties: false`? Does it mark optional fields correctly?
2. **OpenAI strict-mode tool schema constraints** (current `@langchain/openai` ^0.4 + underlying `openai` v6 SDK): exact list of mutations needed (additionalProperties:false, required-key filling, no $ref, etc.). Output: a small `to-openai-strict.ts` transform spec.
3. **OpenAI default vision model**: confirm `gpt-4o-mini` is still the right cheapest-vision-capable default at plan time (or recommend the current one). Same exercise for Anthropic if Sonnet 4.6 has been superseded.
4. **commander v14 patterns** for: positional-args validation, mutually-exclusive flag detection (`--always-llm` vs `--no-llm`), `--help` output styling, exit-code conventions.
5. **tsdown shebang + bin output**: exact config to emit `dist/cli.js` with `#!/usr/bin/env node` preserved + executable bit, and to satisfy `publint` / `attw` for the `bin` field.
6. **pino + pino-pretty TTY detection** patterns (programmatic pretty-print only when stdout is a TTY).
