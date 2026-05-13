# Feature Research

**Domain:** PDF → DOCX conversion (Node.js OSS library + CLI, hybrid deterministic/vision-LLM)
**Researched:** 2026-05-12
**Confidence:** MEDIUM-HIGH (Context7 not consulted for library-specific feature lists; competitor landscape verified via multiple web sources)

## Executive Framing

The OSS landscape for PDF → DOCX is bifurcated:

- **Layout-preserving converters** (pdf2docx, LibreOffice, commercial APIs like Adobe/Aspose/CloudConvert) — optimize for visual fidelity (boxes, frames, exact positioning). They fail on multi-column, scanned, and table-heavy PDFs.
- **AI-native document parsers** (Marker, Docling, LlamaParse, Unstructured.io, vision-parse) — optimize for **semantic** extraction to Markdown/JSON for RAG pipelines. They rarely emit DOCX, and when they do (Marker via export, etc.) the formatting is lossy.

This project sits in a **gap**: a Node.js library producing high-quality DOCX (not Markdown) that uses vision LLMs only where they help, and ships with multi-provider day-1. No competitor we found covers this triangle (Node + DOCX-first + hybrid routing + multi-provider).

The Core Value from PROJECT.md — **faithful reproduction with no hallucinated text and no silently dropped pages** — is itself a differentiator. Every commercial and AI-native tool surveyed silently degrades or hallucinates on hard pages without telling the user.

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist in any 2026 PDF→DOCX tool. Missing these = product feels incomplete or broken.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| File-path input (`pdf-to-docx input.pdf output.docx`) | Universal CLI norm | S | Already in PROJECT.md Active. |
| Library API returning a Promise (`convert(input, output, options)`) | Standard Node ergonomics | S | Already in PROJECT.md Active. |
| TypeScript types shipped with the package | OSS Node libraries are judged by `.d.ts` quality | S | `tsconfig declaration: true`; ship AST types per plan.md §"Shared AST". |
| Text + paragraphs + headings preserved | Bare minimum of "conversion" | M | Deterministic pipeline handles via doc-level font stats (plan.md §3). |
| Bold/italic preserved | Universal | S | Deterministic pipeline merges pdfjs runs by formatting (plan.md §3). |
| Hyperlinks preserved | Common in PDFs from web/Word origins | M | pdfjs exposes link annotations; `docx` library has `ExternalHyperlink`. Worth flagging as required for v1. |
| Ordered + unordered lists | Standard document feature | M | Deterministic pipeline detects via bullet/number markers (plan.md §3). |
| Tables (with merged cells) | Most-requested PDF→DOCX feature; pdf2docx, Adobe, CloudConvert all promote it | L | v1 routes all table pages to LLM (PROJECT.md Out of Scope: no deterministic table extractor). |
| Images embedded inline | Diagrams, screenshots, figures | M | pdfjs `hasImages` flag; extract via image XObjects; `docx.ImageRun`. |
| Multi-column layout handling | Academic papers, magazines | L | Triage routes multi-column to LLM (plan.md §2). |
| Scanned PDF support (image-only PDFs) | Users expect "any PDF" to work | L | Triage detects (text count < ~5) and routes to vision LLM (plan.md §2). |
| Page-range subset (`--pages 1-10,15`) | Industry-standard CLI affordance; pdf2docx, all commercial APIs support it | S | Simple slice over `pages` array before triage. |
| Output to file path | Standard | S | Already in PROJECT.md. |
| Progress indication during conversion | Conversions can be slow (esp. LLM pages); silence feels broken | S | Use `cli-progress` or simple stderr ticks; report per-page progress. |
| Run report / summary (per-page strategy, validation flags) | This is in PROJECT.md as core, but other tools (CloudConvert, Adobe) silently succeed/fail — users expect at least basic status output | S | Already in PROJECT.md Active. |
| Verbose / quiet flags (`--verbose`, `--quiet`) | Standard CLI hygiene | S | Implement via log level. |
| API keys via env vars (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_API_KEY`) | OSS norm; never write keys to disk | S | Provider clients auto-pick up env vars. |
| Provider selection (`--provider anthropic|openai|google`) | Day-1 promise per PROJECT.md | S | Already in PROJECT.md Active. |
| Model selection (`--model claude-...` etc.) | Power-user knob, expected when multi-provider | S | Already in plan.md §"Key knobs". |
| Bounded concurrency (`--concurrency N`) | Reasonable default + override | S | Already in PROJECT.md (default 4–8, `p-limit`). |
| MIT/Apache OSS license | OSS users won't install otherwise | S | Decision deferred to Phase 1 per PROJECT.md Constraints. |
| README with quickstart + example | OSS adoption gate | S | Distribution requirement. |
| Graceful error on missing API keys when LLM needed | UX hygiene | S | Triage decides, then orchestrator checks creds before page processing starts. |

### Differentiators (Competitive Advantage)

Features that set this product apart. Aligned with PROJECT.md Core Value: **faithfulness as the product**.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Hybrid per-page routing (deterministic vs. LLM)** | *The* differentiator. No competitor combines rule-based and vision-LLM per page. Marker added `--use_llm` recently but applies it globally as a postprocessor; pdf2docx is rule-only; LlamaParse/Docling are LLM/model-only. This gives quality of LLM-only on hard pages at cost of pdf2docx on easy pages. | L | Plan.md §2 Triage. |
| **Anti-hallucination validation (token recall + length ratio) baked in** | Vision-LLM PDF tools silently hallucinate. No OSS competitor surveyed exposes a per-page faithfulness score. PROJECT.md Core Value depends on this. | M | Plan.md §5 Validate; ship per-page recall + length ratio in run report. |
| **Multi-provider (Anthropic + OpenAI + Google) day 1** | Vision-parse is the closest analog but is Python and Markdown-only. LlamaParse is single-vendor SaaS. Users who already pay one vendor want to reuse that quota. | M | Pluggable LLM interface (plan.md §4). |
| **Node-native (not Python)** | The entire AI-document-parsing market (Marker, Docling, LlamaParse, Unstructured, vision-parse) is Python. Node.js teams currently shell out to Python or pay for SaaS. | — | Inherent to the tech-stack choice (PROJECT.md Constraints). |
| **Per-page strategy override in run report** | After a conversion, a user can rerun with `--force-llm-pages 3,7,12` based on flagged pages. Closes the loop on a flagged page without re-running the whole doc. | S | Read run report; pass override into triage. |
| **`--always-llm` "maximum quality" mode** | Lets users opt into Marker-`--use_llm`-equivalent quality when cost is no concern (e.g., one-off legal doc). | S | Already in plan.md §2 (`triage.alwaysLLM`). |
| **Cost estimate before run (`--estimate-cost`)** | Reads triage decisions without invoking the LLM; multiplies LLM-routed page count by per-provider page-cost estimate (~700–1,300 tokens per A4 200-DPI page). No OSS tool does this. | S–M | Use published per-image token formulas from Anthropic/OpenAI/Google; show user "≈ $X.YZ on Anthropic, $A.BC on OpenAI." |
| **Token usage + actual cost reported after run** | Run report includes total prompt/completion tokens by provider, computed cost. | S | Provider SDKs return usage in responses; accumulate. |
| **Dry-run mode (`--dry-run`)** | Prints triage decisions without converting. Users can vet routing before paying. | S | Already implied by PROJECT.md "telemetry over intelligence". |
| **Re-render at higher DPI on validation failure (single retry)** | The "one feedback loop" from plan.md §"Architectural principles" — the one form of automatic remediation. | S | Plan.md already calls this out. |
| **Public reproducible test corpus + published quality numbers** | No OSS competitor ships benchmark numbers in their README. Builds OSS trust. | M | Already in PROJECT.md Active. |
| **AST exports (Block/TextRun/PageContent/DocumentAST types) on the public API** | Lets downstream Node tools build on top — render to HTML, feed to RAG, etc. — without re-parsing. None of the Python-native AI parsers expose a typed AST as a *library* contract. | S | Already in PROJECT.md Active; just commit to making the types part of the public surface. |
| **Stream/Buffer input + output (in addition to file paths)** | Server-side use: convert PDF from S3 stream → DOCX buffer → upload, no temp files. Node ecosystem expects this. | M | pdfjs accepts `Uint8Array`; `docx` produces a Buffer/Blob; expose `convert({ input: Buffer|Stream, output: 'buffer'|path })`. |
| **Headless / serverless friendliness (`@napi-rs/canvas`, no native PDF binary)** | Marker needs torch + CUDA; Docling needs heavy ML deps; LibreOffice needs a shell-out. This package can run on Lambda/Vercel. | S | Already implicit via stack choices. |

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems. Each cites a specific rationale.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **Hosted/SaaS conversion endpoint** | Easier onboarding for non-Node users | "Commercial / SaaS offering" is explicitly Out of Scope per PROJECT.md. Adds auth, billing, abuse, hosting cost. Distracts from the library. | OSS lib + CLI only; downstream users host their own. |
| **Built-in OCR fallback (Tesseract)** | Scanned PDFs are a real need | Vision LLM handles scanned pages already. Adding Tesseract = two scanned-page paths to maintain, fight over quality, divide test surface. Out of scope per PROJECT.md. | Vision LLM is the scanned-page path. Tesseract added later only if vision-LLM cost becomes a real problem. |
| **Native OMML equation rendering** | Word's "Equation" object is the "proper" output for math | `docx` library has no first-class OMML; would require raw XML injection. Out of scope per PROJECT.md. LaTeX-as-plain-text round-trips through Pandoc / Word's built-in LaTeX support fine. | Equation runs carry `equation: true` flag and LaTeX text; user converts in Word if they want OMML. |
| **Deterministic table extractor (rule-based)** | Tables are the highest-value content; faster than LLM | Table layout in PDF is famously hard; pdf2docx and Camelot both fail on merged cells, borderless tables, nested tables. Out of scope per PROJECT.md ("all table-bearing pages route to LLM in v1"). | All table pages go to LLM. Revisit only if cost data justifies it. |
| **Agent/orchestration framework (LangChain, LlamaIndex)** | "AI-native" feels sophisticated | The pipeline is a deterministic DAG with one LLM call in one branch — adding agents adds latency, cost, non-determinism, debugging surface. Out of scope per PROJECT.md and plan.md §"Architectural principles". | Plain TypeScript orchestrator + provider SDK directly + `p-limit`. |
| **Multi-page LLM calls** | "Cheaper" — fewer requests | Degrades quality (model confuses page boundaries), confuses error attribution, harder retry logic. Out of scope per PROJECT.md. | One page per call. |
| **Complex retry / feedback loops (model self-critique, multi-pass)** | Higher quality | YAGNI per plan.md §"One feedback loop only". Each extra loop multiplies cost + non-determinism. | Single retry: rate-limit backoff + one re-render at higher DPI on validation failure. |
| **Failing the conversion on validation flags** | "Faithfulness as the product" sounds like flags should be fatal | Would block legitimate edge cases (legal docs with tons of citations skew token recall; scanned pages with no ground truth, etc.). Key decision in PROJECT.md. | Flag the page in the run report; user decides whether to re-run with `--always-llm` or accept. |
| **Password-protected PDF support (encrypted PDFs)** | Common ask | pdfjs-dist supports it (`password` option), but adds CLI surface, prompts, key handling, owner-vs-user password semantics. Defer until requested. | Document that encrypted PDFs are not v1 supported; add later via `--password` flag if demand. |
| **Headers/footers preservation as native Word header/footer** | Pixel-faithful conversion | pdf2docx explicitly doesn't do this. Triage already skips page artifacts (page numbers, running headers) per plan.md §4. Mapping to Word headers/footers requires detecting *which* repeated text is a header vs. legitimate body content — error-prone. | Skip artifacts; if users want headers/footers, they re-add in Word. Document the behavior. |
| **HTTP service / daemon mode** | Easier integration for non-Node teams | Out of scope per PROJECT.md ("CLI + library only for v1"). Hosting concerns belong downstream. | Library API consumed by user's own service code. |
| **Auto-translate / language detection / content rewriting** | "While you're at it…" | Violates Core Value: **no hallucinated text**. Translation is paraphrasing. | Out of scope; users compose downstream. |
| **`--resume` from prior partial run** | Long runs can fail mid-way | Adds state files, hash-of-PDF tracking, fragile invalidation logic. v1 docs are O(seconds-to-minutes); not worth the complexity until proven. | Document that users should split large PDFs via `--pages` for failure recovery. |
| **Batch input (multi-PDF in one CLI invocation)** | Many commercial tools advertise it | Solved trivially by shell loops (`for f in *.pdf; do pdf-to-docx ...`). Adding it adds CLI surface, output-path interpolation, parallelism semantics, partial-failure handling. | Document shell-loop pattern in README. Reconsider if real users ask. |
| **URL input (`pdf-to-docx https://...pdf`)** | Convenience | Adds HTTP error handling, redirect handling, auth tokens, content-type validation, retry policy. Cheap to compose externally (`curl ... | pdf-to-docx -`). | Accept stdin/Buffer input; users pipe `curl` themselves. |
| **GUI / desktop app** | Approachable for non-CLI users | Out of scope; entirely different product. | CLI + library. |
| **Plugin / hook system for custom block types** | "Power users will want this" | Premature abstraction — no real users have asked. Locks down internals before we know the right extension points. | The AST is the extension point; users walk it and emit their own DOCX if needed. Revisit if a real plugin need emerges. |

## Feature Dependencies

```
File-path input ──┐
Stream/Buffer I/O ┤
URL input (deferred) ──┘
                      └──> convert() entry point
                                │
                                ▼
                        Extract (pdfjs)
                                │
                                ▼
                            Triage ◄── --always-llm
                                │      --pages range
                                │      --force-llm-pages
                                ├──> Deterministic ──┐
                                └──> LLM pipeline ───┤
                                          │         │
                                       (uses)        │
                                          ▼          │
                                   Provider clients  │
                                   (Anthropic/       │
                                    OpenAI/Google)   │
                                          │          │
                                          ▼          │
                                  Token usage ──> Cost report
                                          ▼          │
                                       AST ◄────────┘
                                          │
                                  ┌───────┴───────┐
                                  ▼               ▼
                              Validate         AST exports
                                  │            (public API)
                                  ▼
                              Run report ──> --dry-run mode (skip exec)
                                  │
                                  ▼
                              DOCX generator
                                  │
                                  ▼
                              Output (file/buffer/stream)

Cost estimate ──depends on──> Triage (no LLM calls)
Progress bar ──depends on──> Orchestration loop emitting events
Hallucination validation ──depends on──> pdfjs.getTextContent (raw) + AST (LLM output)
Re-render-at-higher-DPI retry ──depends on──> Validate + Extract.rasterize(dpi)
```

### Dependency Notes

- **Cost estimate requires Triage decisions but no LLM calls** — implementable as a flag that runs Extract + Triage, prints summary, exits. Cheap.
- **Run report requires Validate** for flag data; Validate requires both raw pdfjs text and the AST output from whichever pipeline ran the page.
- **`--force-llm-pages` requires the run report** semantically (it's the user reacting to flags), but technically just needs the triage override hook.
- **Stream/Buffer I/O depends on `docx` library producing a Buffer** — `docx` does (via `Packer.toBuffer`), so this is mechanical.
- **Multi-provider support has no dependency** other than the LLM client interface — should be designed correctly from day 1 (no abstraction framework, just one function-shaped contract per plan.md §4).
- **Hyperlink preservation** is a small but cross-cutting feature: pdfjs link annotations need to be threaded through `TextRun` into the deterministic pipeline, and the LLM tool schema needs an optional `href` on `TextRun`. Worth scoping explicitly.

## MVP Definition

### Launch With (v1)

This list is the intersection of (a) PROJECT.md Active requirements, (b) Table Stakes, and (c) the highest-leverage Differentiators. Anything not here is deferred.

- [ ] File-path input + file-path output (CLI + library)
- [ ] TypeScript types + AST exports on public API
- [ ] Deterministic pipeline: text, headings, paragraphs, lists, bold/italic, alignment
- [ ] LLM pipeline: vision call with structured tool-use output
- [ ] Per-page triage router (the differentiator)
- [ ] Anthropic + OpenAI + Google providers (the multi-provider promise)
- [ ] Tables (LLM-routed) with col/row span
- [ ] Images extracted and embedded
- [ ] Multi-column → LLM
- [ ] Scanned PDFs → LLM (no separate OCR path)
- [ ] Equations as LaTeX plain text (no OMML)
- [ ] Hallucination validation (token recall + length ratio) with per-page flags
- [ ] Run report (per-page strategy, confidence, validation flags, reasons)
- [ ] Page-range subset (`--pages 1-10,15`)
- [ ] `--always-llm` override
- [ ] Bounded LLM concurrency (default 4–8)
- [ ] Model + DPI knobs (`--model`, `--dpi`)
- [ ] API keys via env vars
- [ ] Verbose / quiet flags
- [ ] Progress indication during long runs
- [ ] Single retry on LLM (rate-limit backoff + re-render at higher DPI on validation failure)
- [ ] Public test corpus + published quality numbers in README
- [ ] OSS license (MIT or Apache-2.0)
- [ ] npm publish + README + contribution guide
- [ ] Hyperlink preservation

### Add After Validation (v1.x)

Features to add once core is shipped and users start asking. Each has a clear trigger.

- [ ] **`--dry-run` mode** — trigger: first user asks "what's it going to do?" (likely the same week as launch)
- [ ] **`--estimate-cost`** — trigger: first user asks about cost up-front
- [ ] **Token usage + cost in run report** — trigger: deferred only because providers' usage-tracking nuances vary; ship as soon as one is stable
- [ ] **Stream/Buffer input/output on library API** — trigger: first server-side user with no temp-file tolerance
- [ ] **`--force-llm-pages 3,7,12`** — trigger: users report rerunning whole doc after seeing flags
- [ ] **Password-protected PDF support (`--password`)** — trigger: requested in issue tracker
- [ ] **stdin/stdout I/O for piping** — trigger: shell composition use case

### Future Consideration (v2+)

Features to defer until product-market fit is clear. Each may end up cut.

- [ ] **Deterministic table extractor** — only if LLM table cost becomes a real bottleneck (per PROJECT.md Out of Scope rationale)
- [ ] **Native OMML equation rendering** — only if a real LaTeX-fails-round-trip use case appears (per PROJECT.md Out of Scope rationale)
- [ ] **URL input** — only if shell-pipe composition proves insufficient
- [ ] **Tesseract OCR fallback** — only if vision-LLM cost on scanned docs becomes a real problem (per PROJECT.md Out of Scope rationale)
- [ ] **Plugin / hook system** — only after real users hit AST limits
- [ ] **Per-document custom system-prompt override** — only after real users request domain-specific extraction tweaks

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Hybrid per-page routing | HIGH | HIGH | P1 |
| Hallucination validation | HIGH | MEDIUM | P1 |
| Multi-provider (Anthropic/OpenAI/Google) | HIGH | MEDIUM | P1 |
| Run report with flagged pages | HIGH | LOW | P1 |
| Deterministic text/headings/lists/bold/italic | HIGH | MEDIUM | P1 |
| LLM table extraction (col/row span) | HIGH | HIGH | P1 |
| Images embedded | HIGH | MEDIUM | P1 |
| Multi-column → LLM | HIGH | MEDIUM | P1 |
| Scanned → LLM | HIGH | LOW (router work; LLM does heavy lifting) | P1 |
| Hyperlinks preserved | MEDIUM | MEDIUM | P1 |
| Page-range subset | MEDIUM | LOW | P1 |
| `--always-llm` | MEDIUM | LOW | P1 |
| TypeScript types + AST exports | HIGH (for library users) | LOW | P1 |
| Bounded concurrency | MEDIUM | LOW | P1 |
| Progress indication | MEDIUM | LOW | P1 |
| Public test corpus + numbers | HIGH (for OSS trust) | MEDIUM | P1 |
| `--dry-run` | MEDIUM | LOW | P2 |
| `--estimate-cost` | HIGH | LOW–MEDIUM | P2 |
| Token usage + actual cost in report | MEDIUM | LOW | P2 |
| Stream/Buffer I/O | MEDIUM | MEDIUM | P2 |
| `--force-llm-pages` rerun loop | MEDIUM | LOW | P2 |
| Password-protected PDFs | LOW | LOW | P2 |
| stdin/stdout piping | LOW | LOW | P2 |
| URL input | LOW | MEDIUM | P3 |
| Deterministic table extractor | MEDIUM | HIGH | P3 (cost-data-gated) |
| Native OMML equations | LOW | HIGH | P3 |
| Tesseract OCR fallback | LOW | MEDIUM | P3 |
| Plugin system | LOW | HIGH | P3 |
| HTTP service mode | LOW | HIGH | Anti-feature |
| Hosted SaaS | LOW | HIGH | Anti-feature |
| Agent / LangChain integration | LOW | HIGH | Anti-feature |

**Priority key:**
- P1: Must have for v1 launch (matches PROJECT.md Active)
- P2: Should ship in v1.x once core is validated
- P3: Defer indefinitely; ship only on user pull

## Competitor Feature Analysis

| Feature | pdf2docx | LibreOffice | Marker | LlamaParse | Docling | Adobe/CloudConvert | Our Approach |
|---------|----------|-------------|--------|------------|---------|--------------------|--------------|
| **Output: DOCX** | Yes (primary) | No (PDF→DOCX not supported in modern versions) | Markdown/JSON only | Markdown/JSON/structured | Markdown/JSON | Yes | **Yes (primary)** |
| **Language** | Python | C++ (CLI) | Python | Python SaaS | Python | Cloud API | **Node/TS** |
| **Vision-LLM extraction** | No | No | Optional via `--use_llm` (global) | Yes (cloud only) | No (uses DocLayNet/TableFormer models) | No | **Yes, per-page routed** |
| **Multi-provider LLM** | N/A | N/A | OpenAI-only `--use_llm` | Single vendor | N/A | N/A | **Anthropic + OpenAI + Google day 1** |
| **Hybrid deterministic + LLM** | No (rule-only) | No | Partial (LLM as global postproc) | No (LLM-only) | No (model-only) | No | **Yes, the differentiator** |
| **Hallucination validation** | N/A (no LLM) | N/A | No exposed validation | No | No | No | **Yes (token recall + length ratio)** |
| **Tables** | Rule-based (fragile on merged) | N/A | Good with `--use_llm` | Good | 97.9% benchmark on complex | Good (commercial) | **LLM-routed (col/row span)** |
| **Scanned/OCR** | External Tesseract required | N/A | Has `--force_ocr` (surya) | Yes | Yes | Yes | **Vision LLM (no separate OCR path)** |
| **Multi-column** | Poor | N/A | Good | Good | Good | Good | **LLM-routed** |
| **Page-range subset** | Yes (`start`/`end`) | N/A | Yes (`--page_range`) | Yes | Yes | Yes | **Yes (`--pages`)** |
| **Batch mode** | Multiprocessing | N/A | Yes (multiprocessing) | Yes | Yes | Yes (API) | **Shell loop (anti-feature)** |
| **Cost estimate up-front** | N/A | N/A | No | No | N/A | No | **Yes (`--estimate-cost`)** |
| **Per-page strategy reporting** | No | No | Limited | No | No | No | **Yes (run report)** |
| **TypeScript / Node native** | No (Python) | No | No (Python) | No (Python) | No (Python) | HTTP API only | **Yes** |
| **Serverless-friendly** | Heavy (PyMuPDF) | No (full LibreOffice) | Heavy (torch, surya) | SaaS only | Heavy ML models | SaaS only | **Yes (`@napi-rs/canvas`, no native build)** |
| **OSS license** | MIT | MPL-2.0 | GPL-3.0 (commercial via Datalab) | No (SaaS) | MIT | No | **MIT / Apache-2.0 (TBD)** |
| **Headers/footers as native Word** | No | N/A | N/A (markdown output) | N/A | N/A | Partial (commercial) | **No (skipped as artifacts; documented)** |
| **Equations** | Poor | N/A | Inline math via `--use_llm` | LaTeX | LaTeX | Limited | **LaTeX plain text** |
| **Maintenance status** | Unmaintained (Artifex stopped; MIT-relicensed for community) | Active | Active (now `datalab-to/marker`) | Active (commercial) | Active (IBM) | Active | **Active (this project)** |

**Key competitive insights:**

1. **No competitor occupies the Node + DOCX-first + hybrid + multi-provider quadrant.** Every AI-native tool emits Markdown for RAG; every DOCX-producing tool is rule-only (pdf2docx, commercial APIs) or shells out (LibreOffice).
2. **pdf2docx, the closest OSS direct analog, is unmaintained.** This is a real opening.
3. **Marker is the strongest open-source competitor in terms of quality**, but its `--use_llm` is a global postprocessor, not a per-page router — and its output is Markdown, requiring a second hop for DOCX.
4. **No tool surveyed exposes anti-hallucination validation as a user-visible feature.** Even commercial APIs silently degrade.
5. **No tool surveyed offers up-front cost estimation for LLM-based conversions.** This is a small feature with outsized value for OSS users worried about API spend.

## Sources

- [pdf2docx · PyPI](https://pypi.org/project/pdf2docx/)
- [ArtifexSoftware/pdf2docx (GitHub)](https://github.com/ArtifexSoftware/pdf2docx)
- [A Conversation With the Creator of pdf2docx, Yun Jian — Artifex](https://artifex.com/blog/a-conversation-with-the-creator-of-pdf2docx-yun-jian)
- [datalab-to/marker (GitHub)](https://github.com/datalab-to/marker)
- [marker-pdf · PyPI](https://pypi.org/project/marker-pdf/)
- [Marker DeepWiki](https://deepwiki.com/VikParuchuri/marker)
- [PDF Data Extraction Benchmark 2025 — Procycons](https://procycons.com/en/blogs/pdf-data-extraction-benchmark/)
- [PDF Table Extraction Showdown: Docling vs. LlamaParse vs. Unstructured](https://boringbot.substack.com/p/pdf-table-extraction-showdown-docling)
- [PDF Table Extraction: Docling vs Marker vs LlamaParse Compared — CodeCut](https://codecut.ai/docling-vs-marker-vs-llamaparse/)
- [Fix RAG Hallucinations at the Source: Top PDF Parsers Ranked 2025 — Medium](https://infinityai.medium.com/3-proven-techniques-to-accurately-parse-your-pdfs-2c01c5badb84)
- [Unstructured benchmarks blog](https://unstructured.io/blog/unstructured-leads-in-document-parsing-quality-benchmarks-tell-the-full-story)
- [Adobe PDF Services — Convert PDF](https://developer.adobe.com/document-services/apis/pdf-services/convert-pdf/)
- [Aspose PDF Conversion API](https://products.aspose.com/pdf/conversion/)
- [ConvertAPI](https://www.convertapi.com/)
- [CloudConvert PDF to Office API](https://cloudconvert.com/apis/pdf-to-office)
- [LibreOffice PDF→DOCX limitation (bug 46026)](https://bugs.documentfoundation.org/show_bug.cgi?id=46026)
- [How to convert doc to pdf using LO commandline (Ask LibreOffice)](https://ask.libreoffice.org/t/how-to-convert-doc-to-pdf-using-lo-commandline/35995)
- [vision-parse (GitHub)](https://github.com/iamarunbrahma/vision-parse)
- [Best Vision-enabled LLMs for Data Extraction: Cost-Performance Benchmark — Medium](https://medium.com/legal-design-and-innovation/best-vision-enabled-llms-for-data-extraction-cost-performance-benchmark-b62fe7bc5430)
- [Online LLM Token Counter — Unstract](https://unstract.com/tools/llm-token-counter/)
- [LLM Pricing Calculator — Artificial Analysis](https://artificialanalysis.ai/tools/llm-price-calculator)
- [cli-progress (npm)](https://www.npmjs.com/package/cli-progress)
- [Nutrient blog: PDF-to-Word conversion complete guide](https://www.nutrient.io/blog/convert-pdf-to-word/)
- PROJECT.md (`/Users/niraj/Desktop/Projects/pdf-to-docx/.planning/PROJECT.md`) — authoritative Out of Scope rationale
- plan.md (`/Users/niraj/Desktop/Projects/pdf-to-docx/plan.md`) — authoritative architectural principles

---
*Feature research for: PDF→DOCX hybrid Node.js OSS utility*
*Researched: 2026-05-12*
