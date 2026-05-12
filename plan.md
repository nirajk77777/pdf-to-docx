# PDF → DOCX Hybrid Pipeline — Plan

A Node.js / TypeScript utility that converts PDF documents to DOCX using a hybrid of
deterministic rule-based extraction and vision-LLM extraction, routed per page for
the best quality-to-cost ratio.

## High-level shape

A single pipeline with **per-page routing**. Both the deterministic and LLM paths
emit the same intermediate representation (a document AST). One generator turns
that AST into a DOCX. This means pipelines can mix-and-match per page, LLM
providers can be swapped, and quality validation runs uniformly across both paths.

```
PDF → extract (pdfjs-dist) → triage (per page)
                                ├── deterministic path ─┐
                                └── LLM path ───────────┤
                                                        ▼
                                                 DocumentAST
                                                        │
                                                  validate
                                                        │
                                                  generate → DOCX
```

## The 6 components

### 1. Extract (pdfjs-dist + @napi-rs/canvas)

Open the PDF once. Per page, expose two things:

- **Structured layout**: text items with `{ text, x, y, width, height, fontName, fontSize, bold, italic, rotated }`, plus drawing operators (rects + line segments from the operator list — needed for table detection), plus a `hasImages` flag from paint operators.
- **On-demand rasterization** to PNG at configurable DPI (200 is a good default for LLM input).

Also pull document metadata (title, author, keywords) from the PDF info dict.

### 2. Triage (the router)

For each page, compute signals and decide deterministic vs LLM:

| Signal | Threshold → LLM |
|---|---|
| Text item count | < ~5 (scanned) |
| Rotated text | any |
| Estimated columns | ≥ 2 |
| Tabular drawings (≥3 horizontal + ≥2 vertical lines in a region) | yes |
| Has image XObjects | yes |
| Otherwise | deterministic |

**Column estimation**: project text items onto the x-axis in narrow bands, count occupancy, look for sustained low-occupancy gaps wider than ~20pt — each interior gap is a column separator.

Add an `alwaysLLM: true` override for "I don't care about cost, maximum quality."

### 3. Deterministic pipeline

For pages that pass triage:

1. **Cluster items into lines** by y-coordinate (tolerance ≈ half the line height). Sort lines top-to-bottom, items left-to-right within a line.
2. **Join items into line text** — insert a space when the horizontal gap exceeds ~0.3× avg char width.
3. **Compute doc-level stats once** across all deterministic-routed pages: median font size, and a set of "heading sizes" (font sizes that are >1.15× median AND appear in <15% of items). This makes heading levels consistent across pages.
4. **Group lines into blocks** — same font + same size + same bold + vertical gap < 1.5× line height → same block. Lines starting with bullet/numbered markers are forced into their own group.
5. **Classify each block**:
   - All lines start with `•/●/–/*` → unordered list. All start with `1./a)/i)` → ordered list.
   - First line uses a heading size AND is short or bold → heading; map to H1/H2/H3 by which bucket of `headingSizes` the size belongs to.
   - Otherwise → paragraph.
6. **Build runs preserving bold/italic** — each pdfjs item already corresponds to a font/style run; merge consecutive runs with identical formatting.
7. **Detect alignment** — compare avg left and right margins per block. Balanced + non-trivial left margin → center; right-heavy → right; else left.
8. **Confidence**: start at 0.95, subtract for unhandled signals (many drawings, images).

### 4. LLM pipeline

For pages routed to LLM:

1. Rasterize the page to PNG at ~200 DPI.
2. Call the model with vision (one page per call — multi-page degrades quality and confuses error attribution).
3. **Force structured output via tool use** — define a tool whose input schema mirrors the `Block[]` AST. The model can only "submit" a page by calling the tool with valid JSON. Far more reliable than parsing free-form output.
4. The system prompt is the critical artifact. Three things it must say in different ways:
   - **Reproduce exact text. Do not paraphrase, normalize, or correct typos.** ("teh" stays "teh".) The anti-hallucination lever.
   - **Emit blocks in natural reading order.** For multi-column layouts, finish one column before starting the next.
   - **Skip page artifacts** — page numbers, running headers/footers, watermarks.
5. Ask the model to return **per-block confidence and overall page confidence**. Below-threshold pages get flagged in the run report.
6. Map the tool's input directly to `PageContent` — no parsing logic in the happy path.

Callers consume LangChain's `BaseChatModel` directly: `ChatAnthropic` (Phase 4), `ChatOpenAI` (Phase 6), `ChatGoogleGenerativeAI` (Phase 6) are all swap-in replacements. The page-conversion call is `model.bindTools([toolDef]).invoke(messages, { signal })`. No project-owned `LlmProvider` interface — LangChain's `BaseChatModel` IS the interface.

### 5. Validate (the hallucination defense)

For every LLM-converted page (and optionally deterministic pages too):

1. Run `pdfjs.getTextContent()` to get raw text from the page (free, deterministic, faithful).
2. Concatenate all runs from the LLM `PageContent` into a plain string.
3. Compute similarity. Two cheap checks together work well:
   - **Token recall**: what fraction of words in the raw extraction appear in the LLM output? Below ~0.9 ⇒ flag.
   - **Length ratio**: LLM output length / raw length. Outside `[0.7, 1.3]` ⇒ flag.
4. For scanned pages where raw extraction returns nothing, skip the check (no ground truth — note in the report).
5. Flagged pages don't fail the conversion; they get listed in the run report so the user can spot-check.

For maximum paranoia, run both pipelines on a random 5% sample of pages and diff — gives ongoing calibration of whether triage rules are well-tuned.

### 6. Generate (AST → DOCX)

Walk `DocumentAST.pages[].blocks[]` and emit `docx` library primitives:

- `heading` → `Paragraph({ heading: HeadingLevel.HEADING_N, children: [...TextRun] })`
- `paragraph` → `Paragraph({ children: [...TextRun], alignment })`
- `list` → `Paragraph({ bullet: { level } })` for unordered, or `numbering: { reference, level }` for ordered (define one numbering config at document level and reference it).
- `table` → `Table({ rows: TableRow[].map(row => new TableRow({ children: row.cells.map(cell => new TableCell({ children: [...blocks] })) })) })`. Pass `columnSpan`/`rowSpan` where present.
- `image` → `ImageRun` inside a `Paragraph`.
- `pageBreak` → `PageBreak`.
- Equation runs → for LLM-emitted LaTeX, either embed as plain text (simplest) or build OMML (proper but more work — `docx` doesn't have first-class equation support, requires injecting XML).

Set document metadata from `DocumentMetadata` (title, creator, etc).

## Shared AST (the contract)

```ts
type Block =
  | { type: "heading"; level: 1..6; runs: TextRun[]; alignment? }
  | { type: "paragraph"; runs: TextRun[]; alignment?; indent? }
  | { type: "list"; ordered: boolean; items: { runs: TextRun[]; level: number }[] }
  | { type: "table"; rows: { cells: { blocks: Block[]; colSpan?; rowSpan?; header? }[] }[]; caption? }
  | { type: "image"; data: Buffer; mimeType: string; widthPt?; heightPt?; caption? }
  | { type: "pageBreak" } | { type: "horizontalRule" };

type TextRun = {
  text: string;
  bold?; italic?; underline?; strike?; superscript?; subscript?;
  fontSize?; fontFamily?; color?; equation?: boolean;
};

type PageContent = {
  pageNumber: number;
  blocks: Block[];
  source: "deterministic" | "llm";
  confidence: number;  // 0..1
  notes?: string[];
};
```

Keeping this purely semantic (no x/y coordinates) is the discipline that lets both pipelines plug into the same generator.

## Orchestration

```
1. openPdf(input)
2. pages = [getRawPage(i) for i in 1..numPages]
3. stats = computeDocStats(pages)          // for consistent heading levels
4. for each page:
     triage = triagePage(page)
     content = triage.strategy === "deterministic"
       ? deterministicPage(page, stats)
       : await convertPageWithLLM(await renderPage(page), page.pageNumber)
     if validate.enabled: flag if validate(page, content) below threshold
5. ast = { pages: contents, metadata }
6. generateDocx(ast, output)
7. emit runReport
```

Run pages through the LLM with bounded concurrency (e.g. 4–8 in-flight) so a 100-page doc with 20 LLM pages doesn't take forever. Deterministic pages are sync and fast — no concurrency needed.

## Key knobs to expose

- `triage.alwaysLLM` — force everything through the LLM for max quality
- `triage.scannedTextThreshold` — items below this ⇒ assume scanned
- `llm.model` — `gpt-5.4` for max quality
- `llm.dpi` — 200 default; 300 for documents with fine print or small math
- `llm.concurrency` — how many LLM calls in flight at once
- `validate.enabled` and `validate.minRecall` — faithfulness threshold

## Architectural principles to preserve

- **No agents, no chains, no RAG.** This is a deterministic DAG with one LLM call in the middle of one branch. LangChain.js is used **only** as the chat-model + tool-binding abstraction (`BaseChatModel`, `.bindTools()`) — never `AgentExecutor`, `RunnableSequence` orchestration, retrievers, or memory. Plain TypeScript for orchestration, `p-limit` for concurrency.
- **LLM as a pure function.** Image in, structured JSON out. No memory, no chains, no tool routing at the LLM level. All decisions are made by the orchestrator in code.
- **Shared AST as the only contract.** The two pipelines never reference each other's internals. New pipelines (e.g. a Tesseract-based one for cheap OCR) can be added by emitting the same shape.
- **One feedback loop only.** A single retry around the LLM call (rate-limit backoff + one re-render-at-higher-DPI retry on validation failure). Anything more elaborate is YAGNI until a real failure mode demands it.
- **Telemetry over intelligence.** A good run report (per-page strategy, confidence, flags, reasons) is more valuable than making the system "smart" about routing.

## Dependencies

- `pdfjs-dist` — PDF parsing + rendering
- `@napi-rs/canvas` — Node canvas for rasterization (no native build pain, works on serverless)
- `docx` (dolanmiu) — DOCX generation
- `@langchain/core` + `@langchain/anthropic` (Phase 4) / `@langchain/openai`, `@langchain/google-genai` (Phase 6) — vision LLM clients via `BaseChatModel`. (The deprecated `@google/generative-ai` is not used; `@langchain/google-genai` wraps the current `@google/genai` v2.)
- `p-limit` — bounded concurrency for LLM calls
- `tsx` or `ts-node` for dev runs

