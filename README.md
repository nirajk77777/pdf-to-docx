# pdf-to-docx

Hybrid (deterministic + vision-LLM) PDF → DOCX converter for Node.js. Clean pages are extracted by a deterministic pipeline; complex pages (multi-column, tables, scans) are routed to a vision LLM. Ships as both a **CLI** and an **importable library**.

**Core guarantee:** the converted DOCX faithfully reproduces the source PDF's content and reading order — no hallucinated text, no silently dropped pages.

## Requirements

- Node.js `>=22.12`
- An API key for at least one supported provider:
  - `ANTHROPIC_API_KEY` (default)
  - `OPENAI_API_KEY`

## Install

```bash
npm install pdf-to-docx
# or
pnpm add pdf-to-docx
```

## CLI

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npx pdf-to-docx input.pdf output.docx
```

### Flags

```
--provider <name>     anthropic | openai           (default: anthropic)
--model <id>          provider-default if omitted
--dpi <n>             render DPI for LLM pages
--concurrency <n>     max concurrent LLM calls
--always-llm          route every page through the LLM branch
--no-llm              force every page through the deterministic branch
--no-validate         disable the hallucination validator
--pages <spec>        page subset, e.g. "1-10,15,20-22"
--cost-budget <usd>   abort if cumulative LLM cost exceeds this value
--verbose             debug logs on stderr
--json                emit the RunReport as JSON on stdout
```

Logs go to **stderr**; the RunReport (or `--json` payload) goes to **stdout**, so you can pipe it:

```bash
pdf-to-docx report.pdf report.docx --json | jq '.pagesFlagged'
```

### Examples

```bash
# Default — Anthropic, auto-routing
pdf-to-docx in.pdf out.docx

# Force OpenAI on every page
OPENAI_API_KEY=sk-... pdf-to-docx in.pdf out.docx --provider openai --always-llm

# Deterministic-only (no API key needed, lower fidelity on complex pages)
pdf-to-docx in.pdf out.docx --no-llm

# Convert pages 1–10 only, cap spend at $1
pdf-to-docx in.pdf out.docx --pages 1-10 --cost-budget 1.00
```

## Library

```ts
import { convert } from "pdf-to-docx";
import { writeFile } from "node:fs/promises";

const { docx, report } = await convert({
  input: "input.pdf",
  llm: {
    provider: "anthropic",        // or "openai"
    apiKey: process.env.ANTHROPIC_API_KEY,
    // model: "claude-sonnet-4-5", // optional
  },
});

await writeFile("output.docx", docx);
console.log(`${report.pagesProcessed} pages, ${report.pagesFlagged.length} flagged`);
```

Pass a pre-constructed `BaseChatModel` (any LangChain chat model) to bypass the built-in provider factory:

```ts
import { ChatAnthropic } from "@langchain/anthropic";

const { docx } = await convert({
  input: "input.pdf",
  llm: { chatModel: new ChatAnthropic({ model: "claude-opus-4-5" }) },
});
```

## Using OpenAI

OpenAI is fully supported alongside Anthropic. The tool-bound schema is transformed to OpenAI's [strict structured-output](https://platform.openai.com/docs/guides/structured-outputs) format automatically, so the parsed response is guaranteed to match the page AST.

### CLI

```bash
export OPENAI_API_KEY=sk-...
pdf-to-docx input.pdf output.docx --provider openai
```

Pin a specific model:

```bash
pdf-to-docx input.pdf output.docx --provider openai --model gpt-4.1
```

### Library

```ts
import { convert } from "pdf-to-docx";
import { writeFile } from "node:fs/promises";

const { docx, report } = await convert({
  input: "input.pdf",
  llm: {
    provider: "openai",
    apiKey: process.env.OPENAI_API_KEY,
    // model: "gpt-4.1",            // optional — provider-default if omitted
    // openai: { baseURL: "..." },  // optional — point at a compatible endpoint
  },
});

await writeFile("output.docx", docx);
```

### Custom `ChatOpenAI` instance

For full control (custom retry policy, Azure OpenAI, proxy, etc.), pass a pre-built `ChatOpenAI`:

```ts
import { ChatOpenAI } from "@langchain/openai";

const { docx } = await convert({
  input: "input.pdf",
  llm: {
    chatModel: new ChatOpenAI({
      model: "gpt-4.1",
      apiKey: process.env.OPENAI_API_KEY,
      maxRetries: 5,
    }),
  },
});
```

> Vision is required: the LLM branch sends page images. Use a model that accepts image inputs (e.g. `gpt-4.1`, `gpt-4o`). Text-only models will fail at the first LLM-routed page.

## How routing works

Each page is triaged:
- **Clean text page** → deterministic extraction (fast, free).
- **Multi-column / table / scan / image-heavy** → vision LLM with a strict tool-bound schema, then validated against the source text (`minRecall ≥ 0.9`, length ratio in `[0.7, 1.3]`).

Pages that fail validation are retried once, then flagged in the `RunReport`. No page is silently dropped.

## Not in v1

- Equations as OMML (LaTeX renders as plain text)
- OCR for scanned PDFs (scans route to the vision LLM instead)
- Gemini provider (deferred post-v1)

## License

MIT
