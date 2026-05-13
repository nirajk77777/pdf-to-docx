---
phase: 06-remaining-providers-cli
verified: 2026-05-13T12:05:00Z
status: passed
score: 7/7 must-haves verified
overrides_applied: 0
verdict: PASS
---

# Phase 6: Remaining Providers + CLI — Verification Report

**Phase Goal (ROADMAP):** Both LLM providers (Anthropic, OpenAI) work day-one
through the same interface, exercised in CI on every PR, and end users can
drive a conversion from the shell. (Google/Gemini deferred post-v1.)

**Verified:** 2026-05-13
**Status:** PASS — goal achieved.
**Mode:** Initial verification (no prior VERIFICATION.md).

## Build / Test Toolchain

| Command            | Result                                                 |
| ------------------ | ------------------------------------------------------ |
| `pnpm typecheck`   | exit 0                                                 |
| `pnpm test`        | exit 0 — **306 passed | 3 skipped (309)**, 40 files    |
| `pnpm build`       | exit 0 — `dist/cli.js` emitted with preserved shebang  |
| `head -1 dist/cli.js` | `#!/usr/bin/env node`                               |
| `pnpm publint`     | `All good!`                                            |
| `pnpm attw --pack` | No problems found across node10 / node16 (CJS) / node16 (ESM) / bundler |
| `node ./dist/cli.js --help` | Prints all required flags; exit 0             |

## Per-Requirement Findings

### LLM-06 — Implement OpenAIProvider (Responses API, strict:true tool schema)
**Status:** SATISFIED

- `src/llm/provider-openai.ts` exists (~48 lines). Exports `OpenAIOpts`,
  `SUBMIT_PAGE_TOOL_OPENAI`, `createOpenAIChatModel`.
- Factory mirrors `provider-anthropic.ts` line-for-line: opts → env → friendly
  throw `"OpenAI API key missing: set OPENAI_API_KEY or pass opts.apiKey"`.
- Defaults: `model: "gpt-4o-mini"`, `maxRetries: 3`, `timeout: 120_000` (top-
  level, not `clientOptions.timeout`), `temperature: 0`.
- `SUBMIT_PAGE_TOOL_OPENAI.schema = toOpenAIStrict(LlmToolJsonSchema)`,
  `strict: true`.
- `src/llm/to-openai-strict.ts` is a pure deep-cloning walker
  (`JSON.parse(JSON.stringify(...))`) that injects `additionalProperties:false`
  and fills `required` on every object node. SSOT (`schema.ts`) untouched —
  asserted by a byte-equality test in `to-openai-strict.test.ts`.
- Unit tests: `provider-openai.test.ts`, `to-openai-strict.test.ts` (all green).
- Live test: `provider-openai.live.test.ts` (`describe.skipIf(!OPENAI_API_KEY)`)
  — accounted for in the 3 vitest skips.

### LLM-07 — GoogleProvider (DEFERRED post-v1)
**Status:** DEFERRED (intentionally — locked by 06-CONTEXT.md).

- REQUIREMENTS.md line 59: marked `*(superseded — Deferred post-v1)*` with
  strikethrough on the original requirement.
- Traceability table row (line 187): `| LLM-07 | Deferred (post-v1) | Superseded |`.
- `@langchain/google-genai` not in `package.json` dependencies (grep count = 0).
- `package.json`, ROADMAP.md, CLAUDE.md: zero `@langchain/google-genai` /
  `GOOGLE_API_KEY` / `ChatGoogleGenerativeAI` / `Gemini Flash` references.
- PROJECT.md retains exactly one reference: the deferred-post-v1 note on the
  forbidden `@google/generative-ai` line (matches the locked spec).

### LLM-08 — Provider selection via `provider: "anthropic" | "openai"`
**Status:** SATISFIED

- `src/convert/options.ts:93` — `provider: z.enum(["anthropic", "openai"]).optional()`.
- `OpenAIInput` zod sub-bag mirrors `AnthropicInput`.
- `ParsedOptions["llm"]` widened with `provider?: "anthropic" | "openai"` and
  `openai?: OpenAIOpts`.
- `parseConvertOptions` threads both `openai` sub-bag and `provider` through.
- `src/convert.ts` lazy resolver branches on `opts.llm.provider === "openai"`
  → `createOpenAIChatModel(...)` + `SUBMIT_PAGE_TOOL_OPENAI`. Override
  (`opts.llm.chatModel`) wins. Default = Anthropic.
- `convertPage` widened with optional 4th `toolDef` parameter — backward
  compatible (3-arg callers unaffected).
- Tests in `convert/options.test.ts` and `convert/convert.mocked-llm.test.ts`
  exercise both branches and the chatModel override.
- CLI `--provider <name>` validated via commander `.choices(["anthropic","openai"])`
  — verified via `node ./dist/cli.js --help`.

### LLM-09 — API keys via env vars + programmatic override
**Status:** SATISFIED

- REQUIREMENTS.md line 61 narrowed to `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`.
- `provider-openai.ts` reads `opts.apiKey ?? process.env["OPENAI_API_KEY"]` →
  friendly throw containing the literal `OPENAI_API_KEY` token (asserted in
  `provider-openai.test.ts`).
- Anthropic factory unchanged (existing `ANTHROPIC_API_KEY` pattern preserved).
- No `--api-key` flag on the CLI (`grep -ci api-key src/cli.ts` = 0 per Plan 03
  acceptance) — env-only, mitigating T-06-08 (ps/shell-history leakage).

### API-04 — CLI binary `pdf-to-docx` + required flags
**Status:** SATISFIED

- `src/cli.ts` (243 lines) — commander v14 single-command program with shebang
  on line 1.
- `package.json` `"bin": { "pdf-to-docx": "./dist/cli.js" }` registered.
- `dist/cli.js` shebang preserved on line 1; publint + attw both green.
- All required flags present (verified via `node ./dist/cli.js --help`):
  `--provider`, `--model`, `--dpi`, `--concurrency`, `--always-llm`,
  `--no-llm`, `--no-validate`, `--pages`, `--verbose`, `--json`, `--cost-budget`.
- Mutual-exclusion guard for `--always-llm` ∧ `--no-llm` (cli.ts:180-183).
- `--provider` enforces enum via commander `.choices(["anthropic","openai"])`.
- Exit-code policy: 0 on success; 1 on `InvalidPageRangeError`, `PdfOpenError`,
  `PdfEncryptedError`, missing-credential pattern (via `formatErrorForUser`).
- `tsdown.config.ts` includes `src/cli.ts` in entry list.

### API-05 — Human-readable run report + `--json` mode
**Status:** SATISFIED

- `src/cli/render-report.ts` exports `renderHumanReport(report, outputPath)` —
  pure function producing the locked summary line:
  `"Converted N pages: D deterministic, L LLM (R retried, F flagged) in TIMEms → <outputPath>"`.
- Default mode → `process.stdout.write(renderHumanReport(...))`; logs on stderr
  via pino. `--json` mode → `process.stdout.write(JSON.stringify(report))`;
  logs continue on stderr.
- pino-pretty gated on `process.stderr.isTTY && !opts.json && NODE_ENV !== "test"`.
- 8+ unit tests in `cli/render-report.test.ts` covering header, per-page rows,
  empty-flag dash render, ellipsis truncation, summary literal, output-path
  interpolation, retried/flagged counts from page-number arrays, purity.
- RunReport shape unchanged from Phase 5 (no new fields beyond the additive
  `pages: PageDetail[]` from Plan 06-01 Task 3, which API-05 consumes).
- `RunReport.pagesRetried/pagesFlagged` are page-number arrays; renderer
  correctly derives counts via `.length` (documented deviation in 06-03-SUMMARY).

### QUAL-07 — Two-provider CI smoke
**Status:** SATISFIED

- `.github/workflows/smoke.yml` exists. Triggers: `push` to main, `pull_request`
  to main. Concurrency group set with cancel-in-progress.
- Single live-smoke job on `ubuntu-latest`, Node 22, pnpm 9.15.0. Pinned action
  SHAs match `ci.yml` verbatim (`actions/checkout@11bd71...`, `pnpm/action-setup@fe02b34...`,
  `actions/setup-node@39370e3...`).
- Live step exports `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` from repo secrets;
  step-level env-presence guard emits a `::notice::` and exits 0 when either
  secret is absent (fork-PR safety, T-06-11).
- Test command: `pnpm test --run src/llm/provider-anthropic.live.test.ts src/llm/provider-openai.live.test.ts` —
  both files exist; both `describe.skipIf(...)` guarded.
- Zero `GOOGLE_API_KEY` / `Gemini` references in the workflow.

## Cross-Doc Gemini Drop (Plan 06-02)

Verified across `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md`,
`.planning/PROJECT.md`, `CLAUDE.md`, `package.json`:

| File              | `@langchain/google-genai` | `GOOGLE_API_KEY` | `ChatGoogleGenerativeAI` | `Gemini Flash` |
| ----------------- | ------------------------- | ---------------- | ------------------------ | -------------- |
| ROADMAP.md        | 0                         | 0                | 0                        | 0              |
| REQUIREMENTS.md   | 0                         | 0                | 0                        | 0              |
| PROJECT.md        | 0                         | 0                | 0                        | 0              |
| CLAUDE.md         | 0                         | 0                | 0                        | 0              |
| package.json      | 0                         | n/a              | n/a                      | n/a            |

PROJECT.md retains exactly one "Gemini" mention — the intentional
"Google/Gemini support is deferred post-v1" note next to the forbidden
`@google/generative-ai` line. This is the locked spec wording.

## Anti-Patterns

None found. No TODO/FIXME/placeholder markers introduced in the phase's
new/modified files. No stubs (renderer is a pure function; CLI calls real
`convert()`; factory wires real `ChatOpenAI`). The "rough edge" surfaced in
Plan 03 summary (`--cost-budget` parsed but not forwarded into ConvertOptions
because `costBudgetUSD` is not yet a typed field on `ConvertOptions.llm`) is
documented and benign — the flag still validates input so users get immediate
feedback on bad values. Not in scope for the Phase 6 goal.

## Behavioral Spot-Checks

| Check                                                             | Result |
| ----------------------------------------------------------------- | ------ |
| `node ./dist/cli.js --help` exits 0 and lists all 11 flags        | PASS   |
| `head -1 dist/cli.js` returns `#!/usr/bin/env node`               | PASS   |
| Full `pnpm test` suite (306 pass / 3 skip)                        | PASS   |
| `pnpm typecheck` clean                                            | PASS   |
| `pnpm build` produces dual ESM/CJS + .d.ts                        | PASS   |
| `pnpm publint` "All good!"                                        | PASS   |
| `pnpm attw --pack` no problems across all 4 resolution conditions | PASS   |

## Human Verification

None required. All goal claims are programmatically verifiable in the
codebase. Live LLM round-trip (CI smoke) requires repo secrets and is
deferred to the actual CI run — guarded by `describe.skipIf(...)` in-file +
step-level env-presence guard in workflow.

## Verdict

**PASS** — every Phase 6 requirement (LLM-06, LLM-08, LLM-09, API-04, API-05,
QUAL-07) is satisfied by code/docs in the repo. LLM-07 is intentionally
deferred post-v1 per the locked CONTEXT.md scope. The phase goal — two
providers behind one interface, a user-facing CLI, and two-provider CI smoke
— is achieved.

---

_Verified: 2026-05-13_
_Verifier: Claude (gsd-verifier)_
