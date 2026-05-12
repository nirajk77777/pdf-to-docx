<!-- GSD:project-start source:PROJECT.md -->
## Project

**pdf-to-docx**

An open-source Node.js / TypeScript utility that converts PDF documents to DOCX using a hybrid pipeline: deterministic rule-based extraction for clean text pages and vision-LLM extraction for complex pages (multi-column, tables, scanned, images), routed per-page for the best quality-to-cost ratio. Ships as both a CLI and an importable library, published to npm.

**Core Value:** **A converted DOCX faithfully reproduces the source PDF's content and reading order — no hallucinated text, no silently dropped pages.** Quality of the conversion is the product. Cost optimization (per-page routing) and speed are secondary; faithfulness is non-negotiable.

### Constraints

- **Tech stack**: Node.js + TypeScript — required (matches plan.md and target distribution)
- **PDF parsing**: `pdfjs-dist` — chosen for structured-layout access and rendering
- **Canvas**: `@napi-rs/canvas` — no native build pain, works on serverless
- **DOCX generation**: `docx` (dolanmiu) — no first-class equation support (informs OMML out-of-scope decision)
- **LLM abstraction**: `@langchain/core` + `@langchain/anthropic`, `@langchain/openai`, `@langchain/google-genai` — `BaseChatModel` is the public contract; `.bindTools()` forces structured output. LangChain.js is used **only** as the chat-model/tool-binding layer — no agents, chains, or RAG. (LangChain depends on `@google/genai` under the hood; the deprecated `@google/generative-ai` remains forbidden.)
- **Node version**: `>=22.12` — Node 20 reached EOL on 2026-04-30
- **pdfjs-dist v5 in Node**: import from legacy build path (`pdfjs-dist/legacy/build/pdf.mjs`) with a custom `CanvasFactory` backed by `@napi-rs/canvas`
- **Concurrency**: `p-limit` — bounded LLM concurrency
- **Distribution**: npm registry — public package, semver releases
- **License**: must be OSS-compatible (decision deferred to Phase 1)
- **Faithfulness threshold**: validation default `minRecall ≥ 0.9`, length ratio in `[0.7, 1.3]` (per plan.md)
<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->
## Technology Stack

## Recommended Stack
### Core Technologies
| Technology | Version | Purpose | Why Recommended |
|---|---|---|---|
| **Node.js** | `>=22.12.0` (LTS) | Runtime | Node 20 reaches EOL **2026-04-30** (already past). Node 22 is the current Active LTS, supported through April 2027. New OSS packages shipping in mid-2026 should not target an EOL runtime. Node 22 also has stable built-in `fetch`, `WebStream`, and `node:test` — useful as a fallback if a dep breaks. |
| **TypeScript** | `^5.7.x` | Language | Standard. Use `"module": "NodeNext"` so ESM/CJS dual-publish works correctly. |
| **pdfjs-dist** | `^5.7.284` | PDF parsing + rasterization primitive | Mozilla's reference PDF stack, ~2M weekly downloads, actively maintained (last release ~2 weeks ago). Gives the structured `getTextContent()` items (with `transform`, font, width) **and** drawing operator list **and** `render()` to a canvas — the three things the plan needs. v5 is ESM-only; import the **legacy build** for Node: `pdfjs-dist/legacy/build/pdf.mjs`. |
| **@napi-rs/canvas** | `^1.0.0` | Canvas backend for pdfjs `render()` | Prebuilt N-API binaries for macOS/Linux/Windows (incl. linux-musl, arm64) — no `node-gyp` / `node-canvas` build pain, works on serverless / Alpine. v1.0 shipped May 2026 (stable API). Pair with pdfjs by constructing a `NodeCanvasFactory` that returns `@napi-rs/canvas` `Canvas` instances. |
| **docx** (dolanmiu) | `^9.6.1` | DOCX generation | Actively maintained (multiple 2026 releases). Declarative AST-style API that maps cleanly onto our shared `Block`/`TextRun` types. Only material gap: no first-class equations (OMML) — already acknowledged in the plan as out-of-scope for v1. |
| **@langchain/core** | `^0.3.x` | Chat-model + tool-binding abstraction | `BaseChatModel` is the single contract callers see; `.bindTools()` standardizes forced structured output across the three providers. Used **only** as the chat-model layer — no agents/chains/RAG. |
| **@langchain/anthropic** | `^0.3.x` | LangChain Anthropic provider | `ChatAnthropic` — vision via image content parts; tool-bound for structured `Block[]` output. Primary provider for v1 (Phase 4). |
| **@langchain/openai** | `^0.4.x` | LangChain OpenAI provider | `ChatOpenAI` — Responses-API-backed; tool-bound for structured output. Added in Phase 6. |
| **@langchain/google-genai** | `^0.2.x` | LangChain Gemini provider | `ChatGoogleGenerativeAI` — wraps `@google/genai` v2; LCD schema must avoid `oneOf`/`anyOf` (Gemini constraint still applies through the wrapper). Added in Phase 6. |
| **p-limit** | `^7.3.0` | Bounded concurrency for LLM calls | Sindre Sorhus, pure ESM, 6 lines of code, billions of installs. Exactly the primitive needed for "4–8 concurrent LLM calls." No reason to roll our own. Note: v6+ is ESM-only — fine because we ship ESM-first. |
### Supporting Libraries
| Library | Version | Purpose | When to Use |
|---|---|---|---|
| **zod** | `^4.4.x` | Schema validation for LLM tool-use output and config | The LLM SDKs accept tool input schemas (Anthropic `input_schema`, OpenAI `parameters`, Gemini `responseSchema`) as plain JSON Schema. We define the AST schema **once in Zod**, generate JSON Schema for each provider (Zod 4 has built-in `z.toJSONSchema()`), and parse the tool response back through the same Zod schema before mapping to AST. This is the canonical pattern that Vercel AI SDK and most LLM tooling settled on. Valibot is ~10× smaller but the bundle size doesn't matter for a Node library, and Zod's method chaining is more ergonomic for recursive ASTs (the `Block` type is recursive via tables). |
| **commander** | `^14.0.x` | CLI argument parsing | ~35M weekly downloads, zero deps, first-class TS generics since v13. The CLI surface is small (`pdf-to-docx in.pdf out.docx --provider --model --dpi --concurrency --always-llm --no-validate`) — commander handles this in ~30 lines. Citty is lighter (3 kB gzip) but young, and we don't ship the CLI to the browser, so the size argument doesn't apply. Yargs is more powerful but verbose and ~10× the size. |
| **pino** | `^10.3.x` | Structured logging | Used in two modes: (1) JSON log lines when stdout isn't a TTY (CI, programmatic consumers piping to `jq`), (2) pretty-printed via `pino-pretty` in dev. Run reports use pino's child loggers (`logger.child({ page: 12 })`) for free per-page context. Consola is nicer for pure CLI UX but worse for programmatic consumers; the library half of this project will be embedded in other tools, so structured logs win. |
| **tsdown** | `^0.22.x` | Build / bundler (ESM + CJS + .d.ts) | Successor to tsup, by the Vue/Vite team, built on Rolldown (Rust). ESM-first (tsup is CJS-first and leaks `.js` extension bugs), generates correct dual-package `exports` map, and emits `.d.ts` + `.d.cts` correctly. Migration from tsup is a one-line config change, so we keep an exit if it stops working. `tsc` alone is viable but does not bundle workers, does not handle dual ESM/CJS conditional exports without scaffolding, and is slow for `.d.ts`. |
| **tsx** | `^4.21.x` | Dev runner (`npx tsx src/cli.ts`) | Plan-prescribed. Just works. Use in `package.json` scripts (`"dev": "tsx src/cli.ts"`) — do not use as a runtime dep. |
| **@biomejs/biome** | `^2.4.x` | Lint + format | Single binary, Rust, ~10–25× faster than ESLint+Prettier, and Biome 2 has type-aware rules that close most of the `@typescript-eslint` gap. For a single-package OSS library with no plugin requirements, Biome eliminates 5+ devDeps and a config rats-nest. Sole reason to fall back to ESLint would be needing a plugin Biome doesn't have — for this project there is none. |
| **vitest** | `^4.1.x` | Test framework | Native TS / ESM, parallel by default, watch mode is excellent, `vi.mock` is the cleanest way to stub the LLM clients for unit tests, and snapshot tests fit per-page AST output naturally. Node's built-in `node:test` is technically sufficient but lacks ergonomic mocking and snapshots; Jest has worse ESM + TS support and slower cold starts. |
| **publint** + **@arethetypeswrong/cli** | latest | Pre-publish validation | Run in `prepublishOnly`. Catches the 90% of dual-package landmines (wrong `exports` order, missing `.d.cts`, etc.) that otherwise reach npm. Standard practice for 2026 dual-publish. |
### Development Tools
| Tool | Purpose | Notes |
|---|---|---|
| **GitHub Actions** | CI | Matrix: `os: [ubuntu-latest, macos-latest, windows-latest]` × `node: [22, 24]`. Cache `~/.npm` keyed on `package-lock.json`. Cache `~/.cache/ms-playwright` is **not** needed (no Playwright). Run `pnpm install --frozen-lockfile && pnpm build && pnpm test && pnpm publint && pnpm attw --pack`. |
| **changesets** | Release management | Standard for OSS TS libraries. Generates changelog, bumps semver, opens release PR. Lower friction than semantic-release for a small maintainer team. |
| **pnpm** | Package manager | Faster, strict (catches phantom deps), and the `@napi-rs/canvas` install story is cleaner with pnpm's symlinked node_modules. `npm` is acceptable; `bun` is not recommended yet for libraries that ship to Node because Bun's resolver still diverges in edge cases. |
| **License: MIT** | OSS license | Permissive, maximally compatible with downstream commercial use, ~zero friction for contributors. Apache-2.0 has the patent grant advantage but adds notice-file obligations that deter casual contributors to a small utility. None of our deps are GPL/copyleft, so MIT is safe. The `docx`, `pdfjs-dist`, and `p-limit` ecosystems are all MIT/Apache-2.0, so license compatibility is fine in either direction. |
## Installation
# Initialize as ESM, Node >=22
# (edit package.json: "type": "module", "engines": { "node": ">=22.12" })
# Core runtime
# Dev / build / test
### `package.json` essentials (dual publish)
## Alternatives Considered
| Recommended | Alternative | When to Use Alternative |
|---|---|---|
| `pdfjs-dist` | `unpdf` | If you only need text and want a lighter footprint. We need rendering + drawing operators + structured items together, so pdfjs is mandatory. unpdf wraps pdfjs anyway. |
| `pdfjs-dist` (`getTextContent` for validation) | `pdf-parse` | **Never** — `pdf-parse` is unmaintained (last meaningful update years ago, community has moved on). Using pdfjs's own `getTextContent` for the validation step is correct because it's the same parser, just at a coarser granularity — and it's free since the page is already open. |
| `@google/genai` | `@google/generative-ai` | **Never for new code.** Officially deprecated 2025-11-30 by Google. Listed only because the plan still names the old package. |
| `@napi-rs/canvas` | `canvas` (Automattic) | If you specifically need an exotic feature `@napi-rs/canvas` doesn't have. `canvas` requires native build (Cairo) — kills serverless and Alpine. Not worth it. |
| `@napi-rs/canvas` | `skia-canvas` | Higher fidelity for text/SVG, but heavier and we don't render the PDF for display — only to feed pixels to a vision model. Overkill. |
| `docx` | `officegen` / `docxtemplater` | officegen is unmaintained. docxtemplater is for filling templates, not generating from scratch. `docx` is the right primitive. |
| `commander` | `citty` | If you also want a nested-command UX (`pdf-to-docx convert ...`, `pdf-to-docx benchmark ...`). Our CLI is a single command, so commander wins on maturity. Revisit if we add subcommands. |
| `commander` | `node:util parseArgs` | If you want zero deps. Works fine for our flag set, but loses auto-generated `--help`, type coercion, and validation that commander gives for free. The 50 KB cost is not material. |
| `zod` | `valibot` | If targeting browsers / edge — Valibot is ~90% smaller. Irrelevant here (Node library). |
| `zod` | Provider SDK native types only | Tempting because Anthropic/OpenAI/Gemini SDKs each generate types from their tool schemas. But (a) we have **three** providers; we'd duplicate the AST schema three ways, and (b) we need to **runtime-validate** the parsed tool response before trusting it (the plan calls this out). One Zod schema → JSON Schema for each provider → one runtime parse is strictly less code. |
| `tsdown` | `tsup` | If you want maximum boring stability today. tsup still works and has the bigger community. tsdown is the explicit successor and the migration path is one config line, so we lead with tsdown. |
| `tsdown` | `unbuild` | Use if you're in the UnJS/Nuxt ecosystem and want auto-detection magic. We're not. |
| `tsdown` | `tsc` only | Works but doesn't produce CJS without scaffolding, doesn't bundle, slow `.d.ts`. Acceptable if we drop CJS — see "stack patterns" below. |
| `pino` | `consola` | Use if the project were CLI-only. The library half needs structured logs for programmatic consumers. |
| `pino` | `console.log` | Fine for a 20-line script; loses log levels, JSON output, and child contexts that the run report needs. |
| `vitest` | `node:test` | Use if you have a strong "zero test deps" stance. Works but ergonomics on mocking the three LLM clients are noticeably worse. |
| `vitest` | `jest` | ESM + TS support in Jest is still rough in 2026; vitest is strictly better for new TS projects. |
| `biome` | `eslint` + `prettier` | Use if you need a specific ESLint plugin (e.g., `eslint-plugin-import` rules Biome doesn't cover, custom org rules). We don't. |
| MIT | Apache-2.0 | Use if you want an explicit patent grant or your contributors' employers require it. Trade-off: NOTICE file maintenance and slightly higher contribution friction. Both are fine for OSS; MIT has the lowest friction. |
| MIT | MPL-2.0 / GPL | Don't — would force downstream consumers (which include commercial Node apps embedding the library) to comply with copyleft. The Core Value is "broad adoption of a quality converter"; copyleft works against that. |
## What NOT to Use
| Avoid | Why | Use Instead |
|---|---|---|
| **LangChain agents / chains / RAG / LlamaIndex** | The pipeline is a deterministic DAG with one LLM call. Agent/chain/RAG layers add latency, cost, non-determinism, and debugging surface for zero benefit. LangChain.js `BaseChatModel` + `.bindTools()` is in-scope as the chat-model abstraction; everything above it (`AgentExecutor`, `RunnableSequence` for orchestration, retrievers, memory) is not. | `BaseChatModel` directly, `p-limit` for concurrency, plain TypeScript for orchestration. |
| **`pdf-lib`** for parsing | `pdf-lib` is a **writer/editor** (modify existing PDFs, fill forms). It doesn't expose structured text-item layout or drawing operators — useless for triage and the deterministic pipeline. | `pdfjs-dist`. |
| **Puppeteer / Playwright** for rasterization | Spins up Chromium per page — orders of magnitude slower and heavier than `pdfjs.render()` to `@napi-rs/canvas`. Also a brittle dep in CI. | `pdfjs-dist` + `@napi-rs/canvas`. |
| **`pdf-parse`** | Unmaintained (years stale), wraps an old pdfjs version. | Call `pdfjs.getTextContent()` directly on the page object you already have open. |
| **`@google/generative-ai`** | Officially deprecated 2025-11-30; no new features (Veo, Live API, latest Gemini revisions). | `@google/genai`. |
| **Tesseract / `tesseract.js`** | Explicit non-goal in plan/PROJECT.md. Scanned pages route to the vision LLM. | (Nothing — scanned routes to LLM.) |
| **OMML XML injection** for equations in v1 | The plan and PROJECT.md both defer this. LaTeX-as-plain-text inside a `TextRun` is sufficient for v1. | Plain-text LaTeX runs. |
| **`canvas`** (Automattic node-canvas) | Native Cairo build dies on serverless, Alpine, and Apple Silicon without dance. | `@napi-rs/canvas`. |
| **`node-fetch`** | Node 22 has built-in stable `fetch`. | Built-in. |
| **`dotenv` as a runtime dep of the library** | The library should accept API keys via the public API (`{ apiKey }`). Reading from `process.env.ANTHROPIC_API_KEY` is fine as a *default* but `dotenv` belongs to the **CLI** layer, not the library, and Node 22's `--env-file` flag covers it for the CLI. | Built-in `node --env-file=.env`. |
| **`jest`** | Worse ESM/TS story than vitest in 2026; slower. | `vitest`. |
| **`ts-node`** | Effectively superseded by `tsx` for dev runs. | `tsx`. |
| **`semver` pinning with exact versions in dependencies** | OSS library — be permissive (`^`) so consumers can dedupe. Pin in `pnpm-lock.yaml`, not in `package.json` ranges. | `^x.y.z`. |
| **AGPL / GPL / SSPL** | Copyleft scares away the npm-embedding audience that is the whole point. | MIT. |
## Stack Patterns by Variant
- Use `tsc` alone — no bundler needed. Set `"type": "module"`, single `exports` entry.
- Saves ~30 lines of `tsdown.config.ts` and `publint` headaches.
- Risk: ~10–15% of Node consumers in 2026 still ship CJS and would have to use dynamic `import()`. For a quality-focused OSS converter, that exclusion is acceptable. **Default plan: ship both. Re-evaluate at 1.0.**
- pdfjs already runs in browsers; `@napi-rs/canvas` would be replaced by the native `<canvas>`.
- Build matrix grows: `tsdown` already supports browser targets. Zod and Valibot both work; might reconsider Valibot for bundle size.
- Not a v1 concern.
- Switch to `pnpm` workspaces (already the recommended pm) + `changesets` (already recommended).
- `tsdown` works per-package.
- No churn to the runtime stack.
## Version Compatibility
| Package A | Compatible With | Notes |
|---|---|---|
| `pdfjs-dist@^5` | Node 18+, ESM only | Use `pdfjs-dist/legacy/build/pdf.mjs` in Node. The main entry assumes a browser DOM. Set `GlobalWorkerOptions.workerSrc = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')` or run with `disableWorker: true` for a small synchronous-ish path (fine for CLI). |
| `pdfjs-dist@^5` + `@napi-rs/canvas@^1` | Compatible | Provide a `CanvasFactory` to `getDocument({ ..., canvasFactory })` that returns `@napi-rs/canvas` `Canvas` + `CanvasRenderingContext2D`. Standard pattern; documented in pdfjs README. |
| `docx@^9` | Node 16+ | Works in Node and browser. Output is a `Buffer` (Node) or `Blob` (browser). |
| `@anthropic-ai/sdk@^0.95` | Node 18+ | Vision via `messages.create({ content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data } }, { type: 'text', text }] })`. Force tool use with `tool_choice: { type: 'tool', name: 'submit_page' }`. |
| `openai@^6` | Node 18+ | Use the **Responses API** (`client.responses.create`) for current best structured-output story; `tool_choice: { type: 'function', name: 'submit_page' }` or `response_format: { type: 'json_schema' }`. |
| `@google/genai@^2` | Node 18+ | `client.models.generateContent({ model: 'gemini-2.5-pro', contents: [...], config: { tools: [{ functionDeclarations: [...] }], toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['submit_page'] } } } })`. Gemini "tool" terminology = "function declaration." |
| `zod@^4` → JSON Schema | All three SDKs | `z.toJSONSchema(schema, { target: 'draft-2020-12' })`. Anthropic accepts JSON Schema as `input_schema`; OpenAI uses `parameters`; Gemini uses a subset (no `oneOf`/`$ref` — keep AST schema flat and use discriminated unions carefully). |
| `p-limit@^7` | Node 18+, ESM only | If we ever need CJS internally, downgrade to `p-limit@^4` (last CJS). Not a concern for our ESM-first publish. |
| `commander@^14` | Node 20+ | ESM + CJS both supported. |
| `vitest@^4` | Node 20.18+ / 22+ | Aligns with our `engines.node >=22.12`. |
| `tsdown@^0.22` | Node 18+ | Pre-1.0 but stable enough; pin minor and watch for breaking changes. Worst case, swap to tsup — config is near-identical. |
| `@biomejs/biome@^2.4` | Node 18+ | Single binary, no Node ABI compatibility issues. |
## Sources
- npm registry (verified 2026-05-12) — version pins for every package above
- [pdfjs-dist on npm](https://www.npmjs.com/package/pdfjs-dist) — 5.7.284, ESM/legacy build, active maintenance — **HIGH**
- [pdf.js GitHub discussions on legacy build for Node](https://github.com/mozilla/pdf.js/discussions/18300) — Node integration pattern — **HIGH**
- [Google Gemini API migration guide](https://ai.google.dev/gemini-api/docs/migrate) — `@google/generative-ai` deprecated 2025-11-30, replaced by `@google/genai` — **HIGH**
- [google-gemini/deprecated-generative-ai-js](https://github.com/google-gemini/deprecated-generative-ai-js) — explicit deprecation notice — **HIGH**
- [Node.js release schedule](https://nodejs.org/en/about/previous-releases) — Node 20 EOL 2026-04-30, Node 22 Active LTS until April 2027 — **HIGH**
- [dolanmiu/docx releases](https://github.com/dolanmiu/docx/releases) — 9.6.1, active 2026 cadence — **HIGH**
- [tsdown vs tsup vs unbuild (PkgPulse, 2026)](https://www.pkgpulse.com/guides/tsup-vs-tsdown-vs-unbuild-typescript-library-bundling-2026) — tsdown ESM-first, Rolldown-based, drop-in for tsup — **MEDIUM** (corroborated by Evan You public statements)
- [Zod v4 vs Valibot 2026 benchmarks (PkgPulse)](https://www.pkgpulse.com/guides/valibot-vs-zod-v4-typescript-validator-2026) — runtime parity in v4, bundle size still favors Valibot, Zod has deepest LLM ecosystem integration — **MEDIUM**
- [unpdf vs pdf-parse vs pdfjs-dist (PkgPulse, 2026)](https://www.pkgpulse.com/blog/unpdf-vs-pdf-parse-vs-pdfjs-dist-pdf-parsing-extraction-nodejs-2026) — pdf-parse unmaintained; pdfjs is the active substrate — **MEDIUM**
- [Biome 2 migration guide (DEV, 2026)](https://dev.to/pockit_tools/biome-the-eslint-and-prettier-killer-complete-migration-guide-for-2026-27m) — Biome 2.4, type-aware rules, 10–25× faster — **MEDIUM**
- [Commander vs Yargs vs Citty (PkgPulse / npm-compare)](https://www.pkgpulse.com/blog/how-to-build-cli-nodejs-commander-yargs-oclif) — commander v14, zero-dep, TS generics — **MEDIUM**
- Plan-of-record: `/Users/niraj/Desktop/Projects/pdf-to-docx/plan.md` — prescribed core deps that this document verifies
- Project context: `/Users/niraj/Desktop/Projects/pdf-to-docx/.planning/PROJECT.md`
- Core PDF/canvas/docx pins: **HIGH** (verified npm + active repos + plan-aligned)
- LLM SDK pins: **HIGH** (Anthropic/OpenAI/Google all verified; Gemini SDK migration is the one non-obvious correction to the plan)
- Build/test/lint gap decisions: **HIGH** (multiple corroborating sources, all are mainstream picks)
- License / Node floor: **HIGH** (objective: Node 20 EOL is dated fact; MIT chosen for lowest friction)
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
