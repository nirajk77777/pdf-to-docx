# Pitfalls Research

**Domain:** Node.js / TypeScript PDF → DOCX hybrid pipeline using vision LLMs
**Researched:** 2026-05-12
**Confidence:** MEDIUM-HIGH (HIGH on pdfjs / docx mechanics from official issue trackers; MEDIUM on LLM provider quirks and hallucination-mode taxonomy because the field moves quarterly)

This document goes deeper than `plan.md`. The plan already names: text hallucination (mitigated by recall + length validation), quality degradation from multi-page LLM calls (one-page-per-call), and agent-framework non-determinism (no agents). Everything below is *additional* — concrete failure modes that bite OSS PDF→DOCX projects in the wild.

Severity legend:
- **EXISTENTIAL** — silently destroys the core value (faithfulness) or makes the project unshippable
- **HIGH** — produces broken output users will notice and complain about
- **MEDIUM** — degrades quality or cost in ways power users will notice
- **LOW** — annoying, fixable post-1.0

---

## Critical Pitfalls

### Pitfall 1: pdfjs `getTextContent()` returns characters that look fine but aren't the real text (CID-mapped fonts, custom encodings, homoglyph fonts)

**Severity:** EXISTENTIAL

**What goes wrong:**
A PDF can embed a custom font where glyph indices do not correspond to Unicode codepoints, or where the `ToUnicode` CMap is missing/wrong/intentionally adversarial. `getTextContent()` returns garbage characters (e.g., `\x01\x02\x03`), private-use-area codepoints, or characters that look correct in the rendered page but extract as different characters (a "1" that's actually a glyph mapped to "I", a fancy "ff" ligature that extracts as a single PUA glyph). The deterministic pipeline emits unreadable runs. The validator (which trusts pdfjs raw text as ground truth) approves whatever the LLM did, even if the LLM read it correctly from the rendered pixels — or worse, validates a corrupt deterministic output as "matching itself."

**Why it happens:**
- Many academic/legal PDFs use subsetted fonts with no `ToUnicode` table
- Ligatures (`ﬁ`, `ﬂ`, `ﬃ`, `ﬀ`) often map to a single glyph that extracts as a Private Use Area codepoint instead of the two/three component letters
- Adversarial PDFs (see Purdue's research on PDF obfuscation against LLMs/arXiv) deliberately scramble character codes so the rendered text differs from extracted text
- pdfjs has *partial* ligature normalization but it's silent and incomplete

**How to avoid:**
1. Detect PUA characters in extracted text. Treat any page where >2% of characters fall in U+E000-U+F8FF as a **forced-LLM trigger**, regardless of other triage signals.
2. Detect characters with no Unicode category (Cn). Same rule — force to LLM.
3. Normalize standard ligature codepoints (U+FB00-U+FB06) into component letters before validation.
4. For validation: when raw extraction returns garbage, treat that page as "scanned-equivalent" — no ground truth, skip recall check, flag for spot-check.
5. Document this clearly: pdfjs raw text is **not** ground truth in all cases. Name it "raw extraction" in the run report, not "ground truth."

**Warning signs:**
- Run report shows many pages with high length ratio but recall < 0.3 → not hallucination, it's pdfjs vs LLM disagreeing on what the characters are
- User reports "the PDF looks fine but the DOCX has weird boxes/question marks"
- Test corpus pages with embedded subsetted fonts (any LaTeX-produced PDF without explicit `\usepackage[T1]{fontenc}` is a candidate)

**Phase to address:** Phase: Extract / Triage (the PUA detector is a triage signal); Phase: Validation (skip-when-raw-is-garbage rule).

---

### Pitfall 2: Validator approves hallucinations because token recall is computed over a bag of words

**Severity:** EXISTENTIAL

**What goes wrong:**
The plan's validator computes token recall: fraction of raw-extraction words that appear in LLM output. This catches the "LLM dropped half the page" failure. It does **not** catch:
- **Reordering** — LLM reads multi-column text in the wrong order. Every token from raw appears in LLM output, just in mangled sequence. Recall = 1.0. Length ratio = 1.0. Page passes. DOCX is nonsense.
- **Substitution of similar tokens** — "the cat sat" → "the bat sat" hallucinates "bat" but raw has "cat". Recall = 2/3 = 0.67, only borderline.
- **Cell content shuffling in tables** — LLM swaps values between cells; bag-of-words is identical.
- **Number digit flips** — "$1,234.56" → "$1,243.56". Tokenization on whitespace makes these identical tokens.
- **Hallucinated headers/footers** — LLM adds a paraphrased header. Length ratio shifts but stays within `[0.7, 1.3]`. Recall stays ≥ 0.9.

**Why it happens:**
Bag-of-words validation is the cheapest signal that catches dropped content. It's a necessary but not sufficient defense. The plan acknowledges this implicitly (validation "flags, doesn't fail") but doesn't enumerate the modes it misses.

**How to avoid:**
Add complementary cheap checks. None replace recall; they catch what recall misses:
1. **Ordered LCS ratio** — longest common subsequence of tokens (in order) divided by raw length. Catches reordering. Below ~0.7 → flag with reason "order divergence."
2. **Number-token exact match** — extract all `[0-9.,%$€£¥-]+` tokens from raw and LLM. Compute set equality on the multiset. Any mismatch → flag with reason "numeric divergence" (severity high — numbers matter most for faithfulness).
3. **Capitalized-token recall** — proper nouns are high-value, low-frequency. Compute recall over just capitalized tokens. A drop here = likely name hallucination.
4. **Per-block sanity** — block count should be in the same order of magnitude as raw line clusters; LLM emitting 2 blocks for a page with 40 raw lines = flag.

These are still cheap (no extra LLM call). They give a multi-dimensional flag in the run report, not a single number.

**Warning signs:**
- Random sampling (the 5% diff check from plan.md) shows reordering differences that recall didn't catch
- Users report wrong numbers in tables but the conversion "passed validation"

**Phase to address:** Phase: Validation. The plan's validator is the right shape — just expand its check set.

---

### Pitfall 3: LLM-reported per-block confidence is theater and will mislead the run report

**Severity:** HIGH (corrodes user trust if discovered; misleads triage tuning)

**What goes wrong:**
The plan asks the LLM to return per-block and per-page confidence values (0..1). Empirically, these are poorly calibrated across all major providers — the model returns 0.95 for confident *and* hallucinated outputs alike, because the confidence number is generated by the same autoregressive process that generated the (possibly wrong) tokens. The run report displays these confidences. Users learn to trust them. The one time it matters, the confidence is 0.97 and the output is fabricated.

**Why it happens:**
LLMs cannot introspect their own probability distribution to produce a meaningful scalar. Their "confidence" is a guess at what a confident answer looks like, not a measurement. This is well-documented in the MLLM hallucination literature (see Hallucination of MLLMs survey, arxiv 2404.18930).

**How to avoid:**
- Do **not** display LLM self-reported confidence as a primary signal in the run report. If included, label it "model self-report — not calibrated."
- Replace it with externally computed signals:
  - Validator outcomes (recall, LCS, numeric match, length ratio)
  - Triage signal that routed the page (so the user knows *why* this page went to LLM)
  - Re-render-retry-occurred flag (a retry firing is itself a confidence signal)
- For the random 5% double-pipeline diff sample, emit a per-page **disagreement score** between deterministic and LLM outputs. This is a real, externally-verified signal.

**Warning signs:**
- User says "page X says confidence 0.96 but the output is wrong"
- All pages report confidence 0.9-1.0 with little spread (the model isn't varying it meaningfully)

**Phase to address:** Phase: LLM Pipeline (decide what we ask for) and Phase: Telemetry / Run Report (decide what we display).

---

### Pitfall 4: docx `numbering` reference defined per-list silently produces broken Word documents

**Severity:** HIGH

**What goes wrong:**
The `docx` (dolanmiu) library requires ordered/unordered list numbering to be declared on the `Document` constructor's `numbering` config (an array of abstract numbering definitions referenced by name). If a generator naively creates a new numbering definition for each list, two things go wrong:
1. Word renders only the first list correctly; subsequent lists may show no number, restart unexpectedly, or share numbering state.
2. Word Online silently fails to render any numbers at all (issue dolanmiu/docx#876 — "Lists numbers not rendered in online word").
3. Numbering levels don't apply when configured as instance methods rather than static (#389) — undocumented gotcha.

**Why it happens:**
The OOXML spec separates *abstract* numbering definitions (the format: 1./2./3. or a/b/c) from *concrete* numbering instances (which list uses which format, and where it restarts). dolanmiu/docx surfaces both concepts but the wiki examples are minimal. A first pass at AST→DOCX always gets this wrong.

**How to avoid:**
- Define a single shared bank of abstract numbering definitions at document construction time (one per list style: decimal, lower-alpha, lower-roman, bullet variants).
- The generator maintains a single concrete reference per *style* and reuses it across all lists. To restart numbering, create new concrete instances of the same abstract definition.
- AST `list` blocks carry `ordered: boolean` and `level: number` — sufficient input. The generator must NOT carry per-list state into the abstract definitions.
- Write an integration test that produces a doc with 3+ ordered lists separated by paragraphs and asserts (via re-parse) that numbering renders.
- Test in **both** desktop Word and Word Online — they diverge.

**Warning signs:**
- Issue reports like "second list starts at 1 but I want 4" or "numbers are missing in Word Online"
- Visual inspection looks fine in LibreOffice (forgiving) but broken in Word

**Phase to address:** Phase: DOCX Generator. Add to "Looks Done But Isn't" — test in real Word.

---

### Pitfall 5: pdfjs-dist worker setup in Node.js is unintuitive; v4/v5 ESM-only build trips up library consumers

**Severity:** HIGH (blocks library adoption)

**What goes wrong:**
- pdfjs-dist v4+ ships as ESM-first with a `.mjs` worker file. Library consumers using CommonJS get cryptic "Cannot use import statement outside a module" or unresolved-module errors.
- Setting `GlobalWorkerOptions.workerSrc` is **mandatory** in v4 but with paths that vary across `pdfjs-dist/build/pdf.worker.min.mjs`, `pdfjs-dist/legacy/build/pdf.worker.mjs`, etc.
- In Node, the "worker" is fake (no Web Workers) but the API still requires the config or throws.
- Bundlers (Vite, webpack, esbuild) each need different config. If we are a library, our consumers face this — they will blame us.
- Many users only have older Node versions; the non-legacy build uses features (top-level await, optional chaining in worker scope) that some bundlers can't process.

**Why it happens:**
pdfjs was designed for browsers first. The Node integration story is documented in scattered discussions (#19090, #17989, #18300), not in a single canonical guide.

**How to avoid:**
- Pin to the **legacy** build for the library: `pdfjs-dist/legacy/build/pdf.mjs`. Lose some perf, gain compatibility with Node 18+ and all common bundlers.
- Set `GlobalWorkerOptions.workerSrc` internally at module init — never make the consumer do this.
- Vendor or `require.resolve` the worker file path so it works after npm install regardless of consumer bundler.
- Ship both CJS and ESM builds of our package (dual export). Use a tool like `tsup` that handles this correctly.
- Test the published package end-to-end: install in a fresh CJS app, a fresh ESM app, and a Next.js app. Add to CI.

**Warning signs:**
- "Module not found: pdfjs-dist/build/pdf.worker..." in issues from day 1
- Different stack traces from Windows users (path separator issues compound this)

**Phase to address:** Phase: Extract (initial setup) and Phase: Distribution / Library Surface (CJS/ESM dual-build, install matrix CI).

---

### Pitfall 6: Triage false negatives — a complex page routed to deterministic produces garbled output that the validator can't catch

**Severity:** EXISTENTIAL

**What goes wrong:**
The triage signals (text count, columns, rotation, table drawings, images) cover obvious cases. They miss:
- **Sparse two-column pages** where column gap detection fails because one column is short on that page
- **Footnotes** that the line clusterer interleaves with body text (footnotes are usually a different font size — the deterministic pipeline may mis-group them)
- **Sidebars / pull quotes** — text in a frame that visually shouldn't flow inline but does in extraction
- **Mathematical inline content** — the deterministic pipeline emits subscript glyphs as separate runs without subscript flag, producing nonsense like `x i = 1n` for `xᵢ = 1ⁿ`
- **Drop caps** — first letter is a separate text item at a larger font; deterministic logic treats it as a heading

The deterministic output is *plausible* — it has the right tokens, validation recall is high — but the structure is wrong. DOCX renders broken paragraphs. Validator passes because it only checks text content, not structure.

**Why it happens:**
Validation is on **text content** (does the same text appear?). The defect is in **structure** (paragraph boundaries, run formatting, reading order across columns). The plan's validator does not catch structural errors by design.

**How to avoid:**
1. **Conservative defaults**: triage thresholds should err toward LLM. Cost is a tertiary concern (per Core Value). Default "scanned text threshold" at `< 50` items (not the suggested `< 5`); default "interior column gap" detection on any page with >100 text items.
2. **Footnote heuristic** → LLM: if a page has any cluster of items whose font size is <0.85× median *and* sits in the bottom 30% of the page, force LLM.
3. **Math heuristic** → LLM: if a page contains text items with non-integer y-coordinate offsets within a line cluster (suggesting sub/superscript), force LLM.
4. **Random sampling** as the plan describes (5% double-pipeline diff) is the right ongoing calibration — but it must compare **structure** (block count, block types, heading vs paragraph classification) not just text.
5. Publish triage threshold defaults in the run report so users can see why a page was routed where it was.

**Warning signs:**
- 5% diff sample shows the deterministic and LLM outputs disagree on block structure even when text recall is high
- Open-source bug reports describe specific page types (academic papers with footnotes, magazine layouts) producing broken DOCX

**Phase to address:** Phase: Triage (be conservative day 1) and Phase: Validation (extend the random-sample diff to compare structure).

---

### Pitfall 7: Provider API drift breaks "multi-provider day 1" in subtle ways

**Severity:** HIGH

**What goes wrong:**
The three SDKs (`@anthropic-ai/sdk`, `openai`, `@google/generative-ai`) differ in ways that the plan's single `convertPageWithLLM(pngBuffer, pageNumber)` interface paper over but the implementations under it must handle:

- **Tool-use schema dialects**: Anthropic uses `input_schema` (JSON Schema), OpenAI uses `parameters` (JSON Schema subset), Gemini uses `parameters` with a stricter Schema type that disallows several JSON Schema keywords (`oneOf`, `anyOf`, recursive refs).
- **Forced-tool semantics**: Anthropic `tool_choice: { type: "tool", name }` works *unless* extended thinking is on (returns an error — known issue). OpenAI `tool_choice: { type: "function", function: { name } }` works. Gemini has `tool_config.function_calling_config.mode = "ANY"` plus `allowed_function_names` — different shape, easy to get wrong.
- **Vision image size limits**: Anthropic ~3.75 MP / 5 MB; OpenAI ~20 MB but charges per "tile" (512×512 base; image is split); Gemini 7 MB / per-image token formula. A 200-DPI letter page is ~4 MP and 2-3 MB — fits all, but 300 DPI may exceed Anthropic.
- **Vision token billing variance**: same image costs ~4× different amounts across providers. Cost reporting per page must account for the chosen provider.
- **Rate limits**: per-minute token, per-day request — and the cascade if a doc fires 50 calls in a minute. Each provider's 429 retry-after header has different semantics.
- **Streaming / non-streaming**: Anthropic streaming with tool use is well-defined; OpenAI's tool-use streaming has historically had ordering quirks; Gemini's is unreliable for forced-function-call use cases.
- **JSON-mode reliability variance**: OpenAI's strict structured output (`response_format` with JSON Schema and `strict: true`) is most reliable. Anthropic's tool-use enforcement is good but not strict (the model can still emit invalid sub-fields). Gemini's `responseMimeType: "application/json"` is least reliable for nested schemas — required-field violations occur silently.

**Why it happens:**
Each provider built tool use independently. Convergence hasn't happened.

**How to avoid:**
- Define the AST tool schema in the **lowest common denominator**: no `oneOf` / `anyOf` (use a discriminator field `type` + a flat union the receiver narrows). No recursive refs (inline `Block` recursion limited to 3 levels — sufficient for tables-of-blocks).
- Build a thin adapter per provider that translates one canonical `{ name, description, schema }` into the provider's shape.
- Validate tool output against the schema **after** receiving it, before mapping to AST. Use `zod` or `ajv`. Bad output → retry once with the error in the next message, then fall through to deterministic for that page if even retry fails.
- Cap input image size: rasterize at 200 DPI, downscale if >2000px on the long edge. Sufficient for OCR purposes.
- Provider-specific rate-limit handling lives in the adapter. Use the SDK's built-in retry if available (Anthropic SDK has it; OpenAI SDK has it; Gemini's is weaker — supplement with `p-retry`).
- **Test all three providers in CI**, not just one. Use cheap models (Haiku, GPT-5-nano-equivalent, Gemini Flash) for the smoke test corpus.
- Don't enable extended thinking by default — it conflicts with forced tool use on Anthropic.

**Warning signs:**
- Users open "Gemini works but Claude doesn't" issues (or vice versa)
- Schema-validation failures on the AST that vary by provider
- Cost reports that don't match the user's billing console

**Phase to address:** Phase: LLM Pipeline / Provider Adapters. Worth its own sub-phase in the roadmap.

---

### Pitfall 8: Memory leaks on multi-hundred-page PDFs (pdfjs accumulates worker memory)

**Severity:** MEDIUM (annoying on CLI, breaks long-running library use cases)

**What goes wrong:**
pdfjs has a long history of memory not being released even after `page.cleanup()`, `loadingTask.destroy()`, and `_pdfDoc.cleanup()` are called (mozilla/pdf.js #9048, #10021, #10730, #11897). Symptoms:
- A 500-page conversion sits at 1.5 GB heap, never coming back down
- Two sequential conversions in the same Node process each add ~800 MB
- Long-running library users (anyone using pdf-to-docx as a library in a server) see RSS grow until OOM

**Why it happens:**
- pdfjs caches per-page resources (fonts, color spaces, operator lists) on the document object
- The worker keeps a copy of parsed structures for repeat access
- Even "destroy" doesn't fully release because GC roots are held in module-level caches

**How to avoid:**
- Call `page.cleanup()` after each page is fully processed (both pipelines done with it).
- Call `pdfDocument.cleanup()` periodically (every N pages) and `pdfDocument.destroy()` after each document.
- For the library: document a `convert(input, output, options)` function that resolves with metrics and releases everything internally. No persistent document handle returned to the consumer.
- **Process-per-document for the CLI on huge files**: an opt-in `--isolate` flag spawns a child process per document. When the process exits, all memory is reclaimed. Use for batch users.
- Test: convert the same 200-page PDF 5 times in a loop. RSS at start of run 5 should be within 20% of start of run 2. If not, leak.

**Warning signs:**
- CI memory limits exceeded on test runs that include large PDFs
- Issue reports from users converting books or large reports

**Phase to address:** Phase: Extract (cleanup discipline) and Phase: Distribution / Performance Hardening.

---

### Pitfall 9: Test corpus copyright/PII problems sink the project legally

**Severity:** EXISTENTIAL (legal/reputational)

**What goes wrong:**
"Public" PDFs are not all public-domain. arXiv papers are author-copyright, often CC-BY but sometimes "All rights reserved." US government PDFs are public domain but EU government PDFs often aren't. Random PDFs from Google retain author copyright. Real-world PDFs may contain PII (names, addresses, IDs). Shipping a corpus with copyrighted PDFs in the repo invites takedown; shipping PDFs with PII invites GDPR claims even for an OSS project. Conversely, a synthetic-only corpus fails to reflect real-world quirks and the project's quality claims become untestable.

**Why it happens:**
OSS authors default to "I'll grab PDFs from the internet" without checking licenses.

**How to avoid:**
- Build a corpus with explicit license audit per item. Categories:
  - **Public-domain government docs** (US federal: gov.gov, NASA, NIH, court filings)
  - **CC-BY-licensed arXiv papers** (check each — arXiv shows the license)
  - **CC0 / Project Gutenberg** for old documents
  - **Synthetic PDFs we generate** (LaTeX → pdftex, Word → PDF, scans of public-domain text)
- Each corpus item ships with a `LICENSE.txt` next to it citing source URL and license.
- **No PII**: scrub names/addresses/IDs from anything containing real personal data. Prefer purely synthetic PDFs for testing PII-shaped layouts (forms, invoices).
- For issue triage: when users send proprietary PDFs to reproduce a bug, **never** commit them. Ask the user to anonymize or produce a synthetic reproduction. Document this in CONTRIBUTING.md.
- Have a takedown policy in the README ("if you believe a corpus item infringes your copyright, open an issue").

**Warning signs:**
- Corpus PR adds a PDF with no LICENSE.txt
- An issue includes a real customer document attached
- The corpus contains anyone's real name/SSN

**Phase to address:** Phase: Test Corpus / Quality Measurement. Must come before public release.

---

### Pitfall 10: AST is the public contract — breaking changes cost users dearly

**Severity:** HIGH (slow-burn — doesn't bite until the project has adopters)

**What goes wrong:**
The shared AST (`Block`, `TextRun`, `PageContent`, `DocumentAST`) is documented as the "only contract between pipelines and generator," but the moment we publish, library consumers will import these types and build on them. Examples:
- A user writes a custom generator that emits HTML instead of DOCX, walking our AST
- A user post-processes the AST (renames headings, redacts content) before passing to our generator
- A user serializes the AST to JSON for downstream ML pipelines

Then we want to add `Block` variant `"codeBlock"` or rename `runs` to `children`. Suddenly every downstream consumer breaks. Or worse, the *type* changes don't fail compilation but the runtime contract shifts.

**Why it happens:**
Convenience: TypeScript types are exported by default and users find and use them. The boundary between "internal AST" and "public AST" is rarely enforced.

**How to avoid:**
- **Explicit dual export**: the public package surface is `convert()`, `Options`, and a separately-namespaced `ast` (e.g. `import { ast } from 'pdf-to-docx'`). Anything not in those is `@internal`.
- Use API Extractor or `tsup` with explicit `exports` map in `package.json`. No deep imports allowed.
- Mark AST types `@public` in TSDoc. Anything else is implicitly internal.
- **Versioning discipline (semver-ts.org rules)**: any rename, removal, or required-field addition on a `@public` type is a major version bump.
- Adding optional fields and new union variants to `Block` is a minor bump *only if* consumers use type narrowing with `switch (block.type)` — document the recommended pattern in README.
- Until v1.0.0, every release can break the AST. Communicate this in the README. **Don't go 1.0 until you're confident in the AST shape** — finalize after the test corpus has shaken out edge cases (probably after table support is stable).
- Provide a migration guide in CHANGELOG for any AST change ≥ patch level.

**Warning signs:**
- Issues like "I built X on top of the AST and v0.x.y broke it"
- Downstream tools reference deep imports (`pdf-to-docx/dist/ast/blocks`)

**Phase to address:** Phase: Library Surface / API Stability. Pin AST shape before 1.0.

---

### Pitfall 11: Concurrency × retries × validation re-renders cascades into rate-limit storms and cost surprises

**Severity:** MEDIUM (cost), HIGH (correctness when retries cascade and hit rate limits silently)

**What goes wrong:**
- `p-limit` controls in-flight LLM calls. But each call may retry on 429. Each call may re-render at higher DPI on validation failure. A 100-page PDF with 30 LLM-bound pages at concurrency 8 becomes a burst of up to 8 × (retries × validation-retries) requests. Cost balloons. Rate limits trigger mid-conversion, causing the SDK retries to back off — and now per-page latency is 30s+ silently.
- Thundering herd: on first call after a long dev pause, all 8 in-flight calls fire simultaneously. If the provider has a per-minute initial-burst quota, several fail.
- Cost telemetry is per-call. Total cost is buried until the run ends.

**Why it happens:**
Each layer (concurrency, retry, validation-retry) is reasonable on its own. The product of layers isn't.

**How to avoid:**
- Cap total retries per page across all layers (e.g., max 2 attempts total per page, including the validation re-render). Anything more and the page is flagged as "needs human review" in the report.
- Token budget: optional `costBudgetUSD` option that, when exceeded mid-run, aborts further LLM calls and finishes with deterministic-only for the rest. Better than a surprise bill.
- Track **predicted cost before run starts**: count LLM-bound pages × per-image price (from a static provider price table). Show this in the run report header. Refuse to run without `--yes` if it exceeds a default (say $5).
- Cumulative rate-limit tracking: a token bucket per provider that records actual usage against the documented limit; back off concurrency proactively if approaching 80% utilization, not waiting for 429.
- Document the **multiplicative** model in the README: "concurrency × retry × validation-retry = max bursts."

**Warning signs:**
- User issue: "ran the same PDF twice, got 3× the bill the second time" (re-render-retry caused by transient validation flakiness)
- Run report shows many pages with retries

**Phase to address:** Phase: LLM Pipeline (retry budget, cost guard); Phase: Telemetry (pre-run cost estimate).

---

### Pitfall 12: Windows + canvas + Node ESM = breakage for a chunk of OSS users

**Severity:** MEDIUM (alienates Windows users who are a large slice of OSS audience)

**What goes wrong:**
- File path handling: `pdfjs-dist` paths joined with forward slashes by some helper code work on macOS/Linux, break on Windows
- `@napi-rs/canvas` ships prebuilt binaries per platform — it works, but some users on Windows ARM or older Windows hit "Cannot find module"
- Font rendering differs slightly across Windows/Linux even when fonts are registered (node-canvas#880), which doesn't matter for OCR-via-LLM but affects rasterized output if we ever generate it
- Long paths on Windows (>260 chars) break `fs` operations that aren't using `\\?\` prefix
- CRLF line endings in test corpus files break exact text comparison in validators

**Why it happens:**
OSS authors typically dev on macOS/Linux and don't realize their tooling assumes POSIX.

**How to avoid:**
- CI matrix: ubuntu-latest, macos-latest, **windows-latest** for every PR. Run the full smoke test corpus on each. Most regressions caught for free.
- Use `path.join` / `path.resolve` consistently — never string-concat paths.
- Normalize line endings in test fixtures (`.gitattributes` with `* text=auto eol=lf`, except `*.bat` and `*.cmd`).
- Document the supported Node version range (e.g. ≥18). Pin via `engines` in package.json.
- For corpus PDF paths in tests, never embed forward slashes — always `path.join(__dirname, 'corpus', 'foo.pdf')`.

**Warning signs:**
- "Doesn't work on Windows" issues with stack traces showing path errors
- CI green on macOS, red on Windows

**Phase to address:** Phase: Distribution / CI Setup (matrix CI from day 1).

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Skip 5% double-pipeline diff sampling because it doubles cost | Cheaper runs in dev | Triage thresholds drift undetected; quality regressions ship | Never default-off; can be `validate.diffSampleRate: 0` for cost-sensitive users |
| Use one provider in CI to save cost | Faster, cheaper CI | Provider drift sneaks in between releases | Acceptable for unit tests; **never** for integration smoke tests — all three must run on main |
| Cache pdfjs document object across pages instead of per-page cleanup | Faster small PDFs | Memory leaks on large PDFs | Never — always cleanup per page |
| Ship single ESM bundle | Half the build time | Excludes CJS consumers (still ~40% of npm) | Acceptable for a v0.x; dual-build before 1.0 |
| Inline AST type definitions into generator file | One less file to maintain | Generator imports leak; consumers depth-import | Never — AST is the public contract, lives in its own file |
| Trust LLM-reported confidence as the primary quality signal | Easy to populate run report | Misleads users when it matters | Never as primary; OK as a labeled secondary |
| Hard-code DPI per provider rather than per-page need | Simpler code | Fine print / equations lost at 200 DPI on some pages | Acceptable for v0.x; add per-page DPI bump on validation failure for v1 |
| Skip ligature normalization before validation | Simpler validator | False-positive flags on every academic paper | Never — ligature normalization is one line, do it upfront |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| pdfjs-dist v4+ | Importing from `pdfjs-dist` (root) and crashing on CJS | Import from `pdfjs-dist/legacy/build/pdf.mjs`; pin to legacy build |
| pdfjs `getTextContent()` | Treating returned items as the rendered text 1:1 | Detect PUA chars, normalize ligatures, treat raw text as "may be wrong" |
| pdfjs operator list | Assuming `paint*` ops imply images on every page | Filter by image XObject reference; some paint ops are gradients/patterns |
| @napi-rs/canvas | Not registering fonts before rasterizing | Use bundled fallback fonts; pdfjs's `standardFontDataUrl` must point at packaged fonts |
| docx numbering | One numbering definition per ordered list in document | One *abstract* definition per style; many *concrete* instances reuse them |
| docx tables | Setting cell width without setting table width | Always set both; otherwise rendering varies across Word/LibreOffice |
| docx images | Passing JPEG buffer with wrong `type` | `type: "jpg" \| "png" \| "gif" \| "bmp"` matters; sniff from buffer magic, don't trust MIME |
| Anthropic tool use | Enabling extended thinking + `tool_choice: { type: "tool" }` | Disable extended thinking when forcing tool use (provider returns 400) |
| OpenAI structured output | Using `response_format: { type: "json_object" }` and parsing | Use `response_format: { type: "json_schema", strict: true, ... }` — guarantees shape |
| Gemini structured output | Using JSON Schema features it doesn't support (`oneOf`, recursive `$ref`) | Lowest-common-denominator schema; flatten unions to discriminated `type` field |
| All providers | Returning empty `tool_use` content on rate limit | Detect empty content, retry with backoff, not "fall through to parsing free-form" |
| p-limit | Wrapping the LLM call only | Wrap the **entire** LLM-attempt-including-retries, not just the API call, or burst-limit will be exceeded |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Synchronous page processing in a tight loop without `await` yielding | UI/CLI feels hung; no progress for minutes | Yield via `await Promise.resolve()` between pages, or chunk in `setImmediate` | 100+ page documents |
| Calling `getOperatorList()` on every page even when not needed | 2-3× slowdown on extract step | Only call when triage needs drawing ops (i.e., page wasn't already classified scanned/LLM by simpler signals) | 200+ pages |
| Rasterizing at 300 DPI by default | Memory spike, 4× LLM input cost | 200 DPI default; bump to 300 only on validation-fail retry | Any page-heavy doc |
| Re-rendering for validation when raw text is empty (scanned) | Wasted re-renders, doubled LLM cost | Skip validation when raw text token count < 5 | Documents with many scanned pages |
| pdfjs document not destroyed between conversions in library mode | RSS grows monotonically; OOM in long-running servers | Per-`convert()` lifecycle: open → process → destroy; never keep handle | Servers / batch jobs |
| Loading all pages into memory as PNG buffers upfront | Memory blows up before LLM calls start | Rasterize on demand inside the concurrency-limited LLM worker | 100+ LLM-bound pages |
| Building DOCX in a single `Document({...all paragraphs...})` for huge docs | `docx` lib serializes everything synchronously — 30s+ stalls | Stream-friendly alternative if it exists, or accept stall for 1000+ paragraph docs | 1000+ page documents (rare for v1) |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Sending arbitrary user PDFs to LLM providers without disclosure | Privacy/PII leak; user may not realize their PDF is going to a 3rd party | README warns prominently; `--offline-only` flag forces deterministic-only path; CLI prompts on first LLM call ("Proceeding will send pages to provider X. Continue?") |
| Logging LLM API keys / response bodies at debug level | Key exfiltration via shared logs | Scrub `Authorization`, `x-api-key`, response body summarization in any error path; never log full response |
| PDF.js parsing untrusted PDFs in main process | Crafted PDFs have triggered RCE-class bugs historically (pdfjs CVEs) | Stay on patched versions; subscribe to mozilla/pdf.js security advisories; for library users embedding in servers, document running in subprocess |
| Loading PDF from URL passed by user without validation | SSRF, file:// reads | Reject `file://`, `gopher://`; require `http(s)://` for URL inputs; or accept only filesystem paths and let the consumer fetch |
| OMML XML injection if/when we add native equation support | XXE / XML-bomb attacks if LaTeX-to-OMML uses external entities | Defer OMML (already out-of-scope for v1); when we add it, use a closed-world transformer, no XML libs that resolve entities |
| Stored API keys in run report or trace files | Accidental key exposure in user-shared logs | Run report includes provider name only, never keys |
| Embedded image binaries in run report JSON | Run reports get huge; users share them publicly | Reports include image *references* (page number, block index), not data |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Silent fallback from LLM to deterministic on error | User thinks LLM ran; output looks wrong; can't debug | Run report explicitly logs every fallback with the reason |
| Default LLM model is the cheapest (looks good in benchmarks, poor quality) | Users get bad output and blame the tool | Default to a *quality-tier* model per provider (e.g., Claude Sonnet, GPT-5 high, Gemini Pro); document cost; let users opt down to flash/haiku |
| Conversion completes but flagged pages are buried in JSON report | User opens DOCX, sees garbage on page 47, doesn't know why | At end of CLI run, print a human-readable summary: "Converted 100 pages. 8 flagged for review: pages [3, 47, 88, ...]. See run-report.json for details." |
| Progress bar based on page count, not work | Bar hits 80% in 5 seconds (deterministic pages) then stalls (LLM pages) | Two-phase progress: "Extracting [n/N]" then "LLM pages [n/M]" with separate rates |
| CLI errors with stack trace on common issues (missing API key, network) | Users think the tool is broken | Friendly error messages with suggestions: "ANTHROPIC_API_KEY not set. Set it or pass --provider=openai." |
| No way to convert a single page (for testing on a problem page) | Users debug by hand-cropping PDFs | `--pages 47` or `--pages 47-50` flag from day 1 |
| No deterministic-only / no-LLM mode | Privacy/offline users have no option | `--no-llm` falls back to best-effort deterministic for all pages |

---

## "Looks Done But Isn't" Checklist

- [ ] **Numbering in lists**: works in MS Word desktop *and* MS Word Online *and* LibreOffice — verify by re-opening generated DOCX in all three
- [ ] **Multi-provider parity**: same test PDF produces semantically-equivalent output on all three providers — verify against golden corpus
- [ ] **Windows compatibility**: full smoke test runs green on `windows-latest` in CI, not just macOS/Linux
- [ ] **Library install matrix**: package installs and `convert()` works in a fresh CJS project, a fresh ESM project, and a Next.js project — verify in nightly CI
- [ ] **Memory hygiene**: convert the same 200-page PDF 5 times in a row; RSS after run 5 is within 20% of after run 2
- [ ] **Cost transparency**: pre-run cost estimate is within ±20% of the actual cost from provider billing
- [ ] **Per-page reasons**: every LLM-routed page has a documented triage reason in the run report
- [ ] **PUA / ligature normalization**: pages with subsetted fonts validate correctly, not get false-flagged
- [ ] **Numeric fidelity**: dollar amounts and dates in extracted text exactly match source — separate metric in run report
- [ ] **Reading order in multi-column**: 2-column academic paper page has paragraphs in correct order in DOCX — verify on corpus
- [ ] **Confidence label honesty**: LLM-reported confidence is labeled "model self-report — not calibrated" in run report
- [ ] **Reproducibility of run report**: running the same PDF twice with the same model + seed (where supported) produces the same flagged-pages list (allow ≤5% variance from LLM non-determinism)
- [ ] **License audit**: every PDF in `corpus/` has a `LICENSE.txt` next to it
- [ ] **Public API surface**: `import { convert, ast } from 'pdf-to-docx'` works; deep imports are blocked by `exports` map
- [ ] **Error path coverage**: CLI errors are friendly for missing key, network down, unreadable PDF, encrypted PDF, corrupt PDF

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Validator passed but output is wrong (recall blind spot) | MEDIUM | Add the missing check (LCS, numeric, capitalized recall) — patch release; backfill on corpus; document in CHANGELOG |
| docx numbering broken in production | LOW | Patch the generator (single numbering bank); doc-fixer script for users to rerun conversion |
| pdfjs worker memory leak biting users | MEDIUM | Add `--isolate` process-per-doc flag; pin pdfjs version known to leak less; document workaround |
| Provider tool-use schema regression breaks one provider | LOW-MEDIUM | Adapter layer absorbs the change; release patch; CI test on all three providers prevents recurrence |
| AST breaking change accidentally shipped | HIGH | Major version bump *immediately*; provide migration guide; deprecate old shape over 2 minor versions next time |
| Corpus PDF turns out to be copyrighted | LOW | Remove from repo + git history; reach out to copyright holder if needed; tighten contribution review |
| User reports a PDF that crashes pdfjs (RCE-class) | HIGH | Coordinate with mozilla/pdf.js for fix; in the meantime, add try/catch around pdfjs calls; recommend pdfjs upgrade |
| Cost storm on a user's account | LOW-MEDIUM | Implement `costBudgetUSD` if not already; document `--no-llm` flag; refund discussions are between user and provider |
| Conversion silently produces empty DOCX for a class of inputs | HIGH | Validation is supposed to catch this — investigate why it didn't; add explicit "0 blocks emitted" check before generation |
| Triage threshold drift (more pages routing wrong) | MEDIUM | The 5% diff sample is the canary; if disagreement rate climbs, retune thresholds; release new defaults in next minor version |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1. PUA / CID font garbage | Phase: Extract + Phase: Triage + Phase: Validation | Corpus includes a LaTeX-without-T1 paper; routed to LLM correctly; validator skips raw-text check |
| 2. Recall-only validation blind spots | Phase: Validation | Multi-check validator (recall + LCS + numeric + caps); golden test cases for each failure mode |
| 3. LLM self-confidence theater | Phase: LLM Pipeline + Phase: Run Report | Run report does not display raw LLM confidence as primary signal; replaced with validator outcomes |
| 4. docx numbering broken | Phase: DOCX Generator | Integration test with 3+ ordered lists, verified in real MS Word |
| 5. pdfjs ESM/worker setup | Phase: Extract + Phase: Distribution | Install-matrix CI (CJS/ESM/Next.js); legacy build pinned |
| 6. Triage false negatives | Phase: Triage + Phase: Validation | Conservative defaults; 5% structural diff sampling on every run |
| 7. Multi-provider drift | Phase: LLM Pipeline / Provider Adapters | All three providers run in CI on every PR; LCD schema |
| 8. Memory leaks | Phase: Extract + Phase: Performance Hardening | 5-iteration RSS test in CI |
| 9. Corpus copyright/PII | Phase: Test Corpus | License audit per item; LICENSE.txt files; CONTRIBUTING policy |
| 10. AST breaking changes | Phase: Library Surface / API Stability | API Extractor or equivalent; semver-ts discipline; freeze AST before 1.0 |
| 11. Retry/cost cascade | Phase: LLM Pipeline + Phase: Telemetry | Per-page retry cap; pre-run cost estimate; cost budget option |
| 12. Windows breakage | Phase: Distribution / CI | windows-latest matrix from day 1 |

---

## Sources

- [pdfjs-dist npm](https://www.npmjs.com/package/pdfjs-dist)
- [mozilla/pdf.js #9048 — memory not released on destroy](https://github.com/mozilla/pdf.js/issues/9048)
- [mozilla/pdf.js #10730 — 2GB worker after large PDF](https://github.com/mozilla/pdf.js/issues/10730)
- [mozilla/pdf.js #11897 — worker accumulation](https://github.com/mozilla/pdf.js/issues/11897)
- [mozilla/pdf.js discussion #19090 — v4 worker setup](https://github.com/mozilla/pdf.js/discussions/19090)
- [mozilla/pdf.js discussion #17989 — Node.js migration to v4](https://github.com/mozilla/pdf.js/discussions/17989)
- [Exploiting PDF Obfuscation in LLMs and arXiv — Purdue](https://www.cs.purdue.edu/homes/luo401/paper/Exploiting_PDF_Obfuscation_in_LLMs__arXiv__and_More.pdf)
- [What's so Hard about PDF Text Extraction — ComPDFKit](https://www.compdf.com/blog/what-is-so-hard-about-pdf-text-extraction)
- [PDF Hell and Practical RAG Applications — Unstract](https://unstract.com/blog/pdf-hell-and-practical-rag-applications/)
- [dolanmiu/docx Numbering wiki](https://github.com/dolanmiu/docx/wiki/Numbering)
- [dolanmiu/docx #876 — list numbers missing in Word Online](https://github.com/dolanmiu/docx/issues/876)
- [dolanmiu/docx #389 — numbering levels not applied as instance methods](https://github.com/dolanmiu/docx/issues/389)
- [dolanmiu/docx #925 — numbering start broken](https://github.com/dolanmiu/docx/issues/925)
- [Marker vs Nougat vs Mathpix benchmark](https://www.applied-ai.com/briefings/pdf-parsing-benchmark/)
- [Reducing hallucinations when extracting data from PDF using LLMs](https://dev.to/parthex/reducing-hallucinations-when-extracting-data-from-pdf-using-llms-4nl5)
- [Hallucination of Multimodal Large Language Models: A Survey](https://arxiv.org/html/2404.18930v2)
- [Mitigating Object Hallucinations via Attention Calibration](https://arxiv.org/html/2502.01969v1)
- [LLM API Differences That Break Your Code — futuresearch](https://futuresearch.ai/blog/llm-provider-quirks/)
- [Structured Output Comparison across providers](https://medium.com/@rosgluk/structured-output-comparison-across-popular-llm-providers-openai-gemini-anthropic-mistral-and-1a5d42fa612a)
- [Semantic Versioning for TypeScript Types](https://www.semver-ts.org/)
- [@napi-rs/canvas npm](https://www.npmjs.com/package/@napi-rs/canvas)
- [node-canvas #880 — font rendering differs across OS](https://github.com/Automattic/node-canvas/issues/880)
- [mozilla/pdf.js #19145 — @napi-rs/canvas module not found](https://github.com/mozilla/pdf.js/issues/19145)

---
*Pitfalls research for: PDF→DOCX hybrid pipeline with vision-LLM extraction*
*Researched: 2026-05-12*
