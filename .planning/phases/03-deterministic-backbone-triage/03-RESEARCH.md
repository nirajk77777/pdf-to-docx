# Phase 3: Deterministic Backbone + Triage — Research

**Researched:** 2026-05-12
**Domain:** PDF layout analysis (text-item clustering, block grouping, classification) + pure per-page routing signal computation, in Node.js on top of pdfjs-dist v5.
**Confidence:** HIGH (the only LOW-confidence area is the pdfjs v5 packed-path internals — see Pitfalls)

---

## Summary

Phase 3 produces the first end-to-end PDF → DOCX path through the package, with zero LLM calls and only for pages triage classifies as `"deterministic"`. Two pure modules land in parallel — `src/deterministic/` (per-page block builder + `computeDocStats`) and `src/triage/` (pure `triagePage(rawPage)`) — plus an internal `src/pipeline/runDeterministic.ts` harness that composes `extract → docStats → deterministic → generate` so SC#1 is provable now without exposing a public API.

The work is well-scoped because Phase 2 already delivered the only input (`RawPage` from `src/extract/raw-page.ts`) and the only output sink (`generateDocx(DocumentAST)` from `src/generate/`). Both modules are pure functions over already-extracted data, so they unit-test cleanly and require no new pdfjs surface.

**Primary recommendation:** build `triage` and `deterministic` as two independent pure modules with local option bags (no `src/options/` yet — Phase 5 territory), wire them through an internal `runDeterministic` harness, and prove SC#1 via an integration test on a license-clean single-column synthetic PDF fixture using the same OOXML XPath assertion discipline already in `src/generate/generate.test.ts`. **One AST gap must be acknowledged:** Phase 3's CONTEXT specifies a 5-style `listStyle` mapping (`bullet/decimal/lower-alpha/lower-roman/upper-roman`) but the current `ListBlockSchema` only carries `ordered: boolean` — Phase 3 must either (a) extend the AST with an optional `listStyle?` field (additive, non-breaking — flagged in Phase 2 RESEARCH as a Phase 3 decision) or (b) collapse all ordered detections to `ordered: true` and lose the style information in the DOCX output. **Recommendation: (a) — extend `ListBlockSchema` with `listStyle?: "bullet" | "decimal" | "lowerAlpha" | "lowerRoman" | "upperRoman"` and update `referenceFor` to consume it.** This is the cheapest path to honoring CONTEXT verbatim.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Plan decomposition (3 plans, 2 waves):**
- **Wave 1 (parallel — no inter-dependency):**
  - `03-01-deterministic-PLAN.md` — `src/deterministic/`: `computeDocStats`, line/block grouping, classification, run merging, alignment, hyperlinks, confidence. Local `DeterministicOptions` bag.
  - `03-02-triage-PLAN.md` — `src/triage/`: pure `triagePage` with signal computation + overrides. Local `TriageOptions` bag.
- **Wave 2:**
  - `03-03-e2e-wiring-PLAN.md` (`depends_on: ["03-01", "03-02"]`) — `src/pipeline/runDeterministic.ts` (internal, not in `src/index.ts`), integration test against a clean single-column PDF fixture proving SC#1, OOXML XPath assertions on the produced DOCX.

**End-to-end wiring scope:**
- `runDeterministic(pdfPath, outPath, options?)` is **internal**, lives in `src/pipeline/`, and is **not exported** from `src/index.ts` in this phase.
- SC#1 is proven by integration test asserting the resulting DOCX's `word/document.xml` contains expected headings, paragraphs, ordered/unordered lists, runs, alignments, and hyperlinks via OOXML XPath / structural assertions.

**Heading-level mapping:**
- Sort `headingSizes` descending → largest = H1, …, sixth = H6. Cap at H6.
- **Strict doc-wide consistency:** `computeDocStats(pages)` runs **once per document**; every block with the same size receives the same H-level on every page.
- **Heading-size membership rule:** a size belongs to `headingSizes` when it is > 1.15× document median size **and** appears in < 15% of text items.

**Confidence model (DET-09):**
- Start at **0.95** for every deterministic-classified page.
- Decrements (coarse 3-bucket): `-0.10` if `signals.hasImages`; `-0.10` if drawing-operator density > 10 ops/page; `-0.10` if PUA character ratio is in `[1%, 2%]` (note: > 2% routes to LLM via triage).
- **Floor: 0.5.** Surfaced as a deterministic-side test assertion.
- **Observability:** confidence on `PageContent.confidence`; logged per-page via a pino child logger.

**List handling (DET-05):**
- **Markers stripped** from run text; emit `ListBlock` with `listStyle`.
- **Unordered markers:** `• ● – * -`.
- **Ordered markers:** `1.` `1)` `(1)` `a.` `a)` `(a)` `A.` `A)` `i.` `i)` `(i)` `I.` `I)` `(I)`.
- **`listStyle` mapping:** bullet → `bullet`; `1.`/`1)`/`(1)` → `decimal`; `a.`/`a)`/`(a)` → `lower-alpha`; `i.`/`i)`/`(i)` → `lower-roman`; `I.`/`I)`/`(I)` → `upper-roman`; upper-alpha (`A.` etc.) collapses to `decimal` in v1.
- **Flat lists only.** Each detected list item → its own `ListBlock` at level 0.
- **Bullet/numbered markers force their own block group** (DET-04).

**Triage signals + thresholds (TRI-01..05):**
- **`TriageDecision` shape:** `{ strategy: "deterministic" | "llm", reasons: string[], signals: { textItemCount, hasRotatedText, estimatedColumns, hasTableDrawings, hasImages, puaRatio } }`.
- **Defaults:** `textItemCount < 5` → LLM; `estimatedColumns >= 2` → LLM; `hasTableDrawings === true` → LLM (≥3 horizontal + ≥2 vertical line segments in a region); `hasImages === true` → LLM; `hasRotatedText === true` → LLM; `puaRatio > 0.02` → LLM.
- **Overrides:** `alwaysLLM: true` forces `"llm"` (reasons `["override:alwaysLLM"]`); `noLLM: true` forces `"deterministic"` (reasons include `"override:noLLM"`; emits a warning when computed signals would otherwise have routed to LLM).

**Config surface:**
- Local option bags (`TriageOptions`, `DeterministicOptions`) — plain TS types alongside their consumers. No `src/options/` module.

**PUA handling (cross-phase):**
- Triage's `puaRatio` routes >2% PUA to LLM. The *validation* layer's "skip pages with PUA > 2%" rule is Phase 4. Phase 3 only computes and surfaces the ratio.

**Test fixtures:**
- New license-clean single-column text PDF in `tests/fixtures/pdf/` exercising: headings (≥2 distinct sizes), paragraphs, ordered list, unordered list, bold/italic runs, left/right/center alignment, ≥1 hyperlink. SC#1 fixture.
- Triage-only fixtures in `tests/fixtures/pdf/triage/` with one-line manifest entries.
- Reuse Phase 2 fixtures where applicable; do not duplicate.

### Claude's Discretion

- AST extension for `listStyle?` (recommended above) — within DET-05 spirit, additive, no breakage.
- Internal module layout under `src/deterministic/` and `src/triage/`.
- Exact thresholds for column gap percent, rotation `|sin θ|`, line-clustering tolerance — defaults from `plan.md` where stated; new defaults flagged in deterministic-side tests for later recalibration in Phase 7.
- Synthetic fixture generation script under `tests/fixtures/pdf-scripts/`.
- Whether to use `pino` directly in the deterministic module or accept a pino-shaped `logger` arg (preferred — keeps modules pure).

### Deferred Ideas (OUT OF SCOPE)

- Nested / multi-level list detection — flat lists in v1.
- Upper-alpha (`A. B. C.`) numbering bank entry — collapses to decimal in v1.
- Public `runDeterministic` export — Phase 5.
- `src/options/` module with Zod-schema'd `ConvertOptions` — Phase 5.
- Deterministic table extraction — v1 non-goal; tables → LLM.
- Validation layer's PUA-skip rule — Phase 4.
- Promoting confidence decrements to a per-signal weighted model — recalibrate in Phase 7.
- RTL / bidirectional reading order — Phase 7.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| DET-01 | `computeDocStats(pages)` — document-level median font size + sorted `headingSizes` (sizes > 1.15× median AND < 15% of items) | §3.2 — Median + heading-size bucketing algorithm; §5 — `DocStats` type shape |
| DET-02 | Cluster text items into lines by y-coord (tol ≈ half line height); sort top-to-bottom, left-to-right | §3.1 — Line-clustering algorithm using `RawTextItem.y` (PDF-space, Y-up); §7 — pitfall: pdfjs Y-axis convention |
| DET-03 | Join items into line text; insert space when horizontal gap exceeds ~0.3× avg char width | §3.1 — Use `width / text.length` as per-item avg-char-width; gap = `nextItem.x − (item.x + item.width)` |
| DET-04 | Group lines into blocks (same font + size + bold + vertical gap < 1.5× line height); bullet/numbered markers force own group | §3.1 — Block grouping algorithm |
| DET-05 | Classify blocks: unordered list / ordered list / heading / paragraph; map heading level via `headingSizes` bucket | §3.3 — List marker regex; §3.4 — Heading classification (heading-size + short OR bold) |
| DET-06 | Build runs preserving bold/italic — merge consecutive items with identical formatting | §3.5 — Run merging; relies on `RawTextItem.bold/italic` already populated by Phase 2 |
| DET-07 | Alignment per block by comparing left/right margins to page bounds | §3.6 — Alignment heuristic; needs page width from pdfjs `getViewport({ scale: 1 }).width` (NEW extract surface needed — see §2 gap) |
| DET-08 | Hyperlinks — pdfjs link annotations threaded into `TextRun.href` where they overlap a run | §3.7 — `getAnnotations()` API + rect intersection; NEW extract surface needed |
| DET-09 | Per-page confidence — start at 0.95; subtract for unhandled signals | §3.8 — Confidence decay rules from CONTEXT |
| TRI-01 | `triagePage(rawPage)` pure → `TriageDecision` | §3.9 — Pure function, no I/O; §5 — `TriageDecision` shape |
| TRI-02 | Signals: text-item count, rotated text, estimated columns, table-drawing density, image presence, PUA ratio | §3.9–§3.14 — All six signal computations |
| TRI-03 | Default thresholds match plan.md; thresholds exposed as configurable options | §3.9 — `TriageOptions` bag with defaults |
| TRI-04 | `alwaysLLM: true` forces every page to LLM | §3.9 — Override branch precedes signal computation |
| TRI-05 | `noLLM: true` forces every page to deterministic; emits warning when confidence is low | §3.9 — Override branch + warning emission via `reasons[]` |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

- **Tech stack:** Node.js + TypeScript, ESM, `module: NodeNext`, Node `>=22.12` enforced.
- **The only pdfjs-dist consumer is `src/extract/pdfjs-loader.ts`.** Phase 3 must NOT import from `pdfjs-dist` directly anywhere — if `getAnnotations()` or page-viewport metadata are needed, they must be added to the extract surface (see §2 "extract surface gap").
- **Phase 2's `RawPage`** is the only input Phase 3 deterministic + triage consume.
- **Lifecycle discipline:** Phase 2 `PdfHandle.getRawPage(n)` already wraps `page.cleanup()`. `runDeterministic` must honor `pdfDocument.destroy()` via `PdfHandle.close()` in a `try/finally`.
- **`src/index.ts` is NOT modified in this phase.** Deterministic, triage, and pipeline harness stay internal.
- **Generator is source-blind** — `PageContent.source === "deterministic"` is set by Phase 3 but never branched on downstream.
- **`pdf-parse` is forbidden;** use `pdfjs.getTextContent()` (already in Phase 2's `RawPage.items`).
- **No agent frameworks, no LangChain, no LlamaIndex.** Plain TypeScript.
- **Faithfulness threshold:** `minRecall ≥ 0.9`, length ratio in `[0.7, 1.3]` (Phase 4 concern; surfaced here so confidence model decisions are calibrated to it later).
- **License: MIT.** No AI co-author trailers in commits.
- **LSP first** for code navigation (`findReferences` before renaming any function in `src/ast/` or `src/extract/`).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|--------------|----------------|-----------|
| pdfjs parsing | `src/extract/` (Phase 2) | — | Already owned; sole pdfjs consumer. Phase 3 MUST NOT import pdfjs. |
| Page-level structured layout (`RawPage`) | `src/extract/` (Phase 2) | — | Input to Phase 3. |
| Hyperlink annotations | `src/extract/` (NEW surface) | `src/deterministic/` (consumer) | Annotations require pdfjs; extract owns the call; deterministic intersects rects with `RawTextItem` boxes. |
| Page geometry (viewport width/height) | `src/extract/` (NEW surface or extend `RawPage`) | `src/deterministic/` (consumer) | Needed for alignment + column estimation. |
| Doc-level font stats | `src/deterministic/` (`computeDocStats`) | — | Pure aggregation over `RawPage[]`. |
| Per-page block building | `src/deterministic/` (per-page) | — | Pure over `RawPage` + `DocStats`. |
| Per-page routing decision | `src/triage/` (`triagePage`) | — | Pure over `RawPage`. |
| Pipeline composition | `src/pipeline/runDeterministic.ts` (internal) | — | Internal harness; Phase 5 replaces. |
| AST → DOCX | `src/generate/` (Phase 2) | — | Source-blind; unchanged. |
| List style mapping | `src/ast/` (AST extension) + `src/generate/numbering-bank.ts` (`referenceFor` update) | `src/deterministic/` (producer) | AST gap noted; one optional field on `ListBlockSchema`. |

---

## Existing Codebase Landscape (what Phase 2 already provides)

### Modules and key exports

| Path | Exports / surface | Phase 3 usage |
|------|-------------------|---------------|
| `src/ast/schema.ts` | `BlockSchema`, `PageContentSchema`, `DocumentASTSchema`, `HeadingBlockSchema` (level 1–6), `ListBlockSchema` (`ordered: boolean`), `TextRunSchema` (with optional `href`), `AlignmentSchema` (`left/center/right/justify`), `ParagraphBlockSchema` (with optional `alignment`, `indent`). | Phase 3 produces `PageContent[]` matching these shapes verbatim. **One AST gap:** `ListBlockSchema` lacks `listStyle?` — recommended additive extension. |
| `src/ast/types.ts` | TS types via `z.infer`: `Block`, `TextRun`, `PageContent`, `DocumentAST`, `Alignment`, `assertNever`. | Phase 3 imports types only. |
| `src/extract/raw-page.ts` | `RawPage { pageNumber, items, drawingOps, hasImages }`, `RawTextItem { text, x, y, width, height, fontName, fontSize, bold, italic, rotated }`, `DrawingOp { kind: "rect", x0, y0, x1, y1 }`. | **The only input.** Note: `DrawingOp.kind` is currently only `"rect"` — line detection deferred to Phase 3 (WR-04 in 02-REVIEW.md). |
| `src/extract/pdf-handle.ts` | `PdfHandle { numPages, getRawPage(n), renderPage(n, dpi?), getRawText(n), extractDocumentMetadata(), close() }`. | `runDeterministic` opens via `openPdf`, iterates pages, calls `close()` in `finally`. |
| `src/extract/pdfjs-loader.ts` | `loadPdfDocument`, `OPS`, `PDFDocumentProxy`, `PDFPageProxy` (legacy build). | **Phase 3 does NOT import this.** Any new pdfjs surface (annotations, viewport) goes through extract. |
| `src/extract/errors.ts` | `PdfEncryptedError`, `PdfOpenError` (typed error code pattern). | Reuse pattern if Phase 3 ever surfaces new errors (unlikely — deterministic is pure). |
| `src/extract/index.ts` | Re-exports above. | — |
| `src/generate/docx-builder.ts` | `generateDocx(ast: DocumentAST) → Promise<Buffer>`; `buildDocument` (internal). Output is deterministically normalized (epoch, sorted entries, DEFLATE level 6). | `runDeterministic` constructs `DocumentAST` from `PageContent[]` and pipes to `generateDocx`, then `fs.writeFileSync(outPath, buffer)`. |
| `src/generate/render-block.ts` | `renderBlock(block, allocator)`; `HEADING_BY_LEVEL` (1–6 → `HeadingLevel.HEADING_1..6`); `ALIGN` (`left/center/right/justify` → `AlignmentType.*`). | Confirms H1–H6 + all 4 alignments already wired. No generator changes needed for headings/paragraphs/lists/alignment. |
| `src/generate/numbering-bank.ts` | `NUMBERING_REFERENCES` (5 styles: `bullet/decimal/lowerAlpha/lowerRoman/upperRoman`), `NUMBERING_BANK_CONFIG`, `NumberingInstanceAllocator`, `referenceFor(ordered: boolean) → string`. | All 5 styles already in the bank. **`referenceFor` currently only maps boolean** — needs an overload or rewrite (`referenceFor(style: ListStyle)`) once AST extension lands. |
| `src/generate/render-runs.ts`, `render-table.ts`, `render-image.ts` | Run/table/image rendering (table/image not used by Phase 3 deterministic since tables → LLM and images → LLM). | — |
| `src/index.ts` | `export * from "./ast/index.js"`, `extract`, `generate`. | **Not modified in Phase 3.** |

### Test infrastructure

| Path | Purpose | Phase 3 reuse |
|------|---------|---------------|
| `src/ast/schema.test.ts`, `types.test.ts` | Zod schema + types coverage. | Extend if `listStyle?` is added. |
| `src/extract/extract.test.ts` | Extract module coverage including encryption + RSS stress. | Add tests if extract surface is extended for annotations/viewport. |
| `src/generate/generate.test.ts` | Generator + OOXML XPath assertion infra via `jszip` + `fast-xml-parser`. **Source-blind byte-equality test lives here.** | **Reuse this OOXML XPath / structural-assertion discipline verbatim** for SC#1 integration test on `runDeterministic` output. |
| `src/smoke.test.ts` | Cross-module smoke. | Extend if needed. |
| `tests/fixtures/pdf/` | Phase 2 fixtures (`clean-single-column.pdf`, `encrypted-known-password.pdf`) + `MANIFEST.md`. | **Add SC#1 fixture here**, plus `tests/fixtures/pdf/triage/*` for triage-only signal fixtures. **Reuse `clean-single-column.pdf` if it covers the SC#1 feature set** (headings ≥2 sizes, lists, runs, alignments, hyperlinks). Phase 2's fixture is minimal — likely needs upgrading; the new fixture should be a separate file to avoid breaking Phase 2 tests. |
| `tests/fixtures/pdf-scripts/` | Synthetic PDF generators (`make-clean-single-column.ts`, `make-encrypted.ts`, `make-200-page.ts`). | **Add `make-deterministic-showcase.ts`** that emits a license-clean synthetic PDF exercising the full SC#1 feature set. |

### Extract surface gap (NEW Phase 3 work to land first)

The current `RawPage` does NOT expose:

1. **Page viewport dimensions** (`pageWidth`, `pageHeight` in PDF user-space units). Needed by deterministic alignment (DET-07) and triage column estimation (TRI-02). pdfjs provides this via `page.getViewport({ scale: 1 }).width/height` or `page.view = [x0, y0, x1, y1]` (the `MediaBox`).
2. **Link annotations** (`subtype === "Link"` with `rect` + `url`). Needed by deterministic hyperlink threading (DET-08). pdfjs provides via `page.getAnnotations()`.

**Recommendation:** extend `RawPage` with two additive fields, populated inside `extractRawPage`:
- `pageWidth: number`, `pageHeight: number` (PDF user-space units, Y-up)
- `linkAnnotations: Array<{ x0: number; y0: number; x1: number; y1: number; url: string }>` (only annotations with `subtype === "Link"` AND a resolvable URL; ignore internal-destination links in v1)

Both fields are populated in `src/extract/raw-page.ts`. **This is a Phase 3 task** because the consumer (deterministic) is the only caller that needs it; doing it in Phase 2 would have been premature. Plan `03-01-deterministic-PLAN.md` should sequence this as its first task (a small extract patch + targeted extract test), then build deterministic on top.

### Line-segment detection gap (also addressed this phase)

Phase 2's `RawPage.drawingOps` currently emits only `{ kind: "rect" }`. Phase 2 RESEARCH and 02-REVIEW.md (WR-04) explicitly defer line-segment detection to Phase 3 because triage's "table-drawing" signal (TRI-02: ≥3 horizontal + ≥2 vertical line segments) needs it. **In pdfjs v5, line draws come from `OPS.constructPath` (op code 91), NOT from raw `OPS.moveTo`/`OPS.lineTo`** — those are inner sub-ops packed in the `data` typed-array of a `constructPath` operator. See Pitfalls §7.1.

**Recommendation:** widen `DrawingOp` to a discriminated union:
```ts
export type DrawingOp =
  | { kind: "rect"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "line"; x0: number; y0: number; x1: number; y1: number };
```
Then extract `constructPath` operators with `minMax` bbox (already computed by pdfjs and passed as the 4th `args[i]` element) and decide rect-vs-line by bbox aspect ratio: a path whose bbox has `height < 1pt` (horizontal line) or `width < 1pt` (vertical line) is a line; otherwise treat as a rect (or skip). This is cheap and avoids unpacking the inner `data` buffer. **Sub-op unpacking is the fallback if bbox classification produces too many false positives** — verify with the table-drawing triage fixture.

---

## Key Technical Questions Answered

### 3.1 — Line clustering, item joining, block grouping (DET-02, DET-03, DET-04)

**Input:** `RawPage.items: RawTextItem[]` (from `page.getTextContent()` via Phase 2's extract).

**Coordinate frame** (`[VERIFIED: src/extract/raw-page.ts:88-107]`): items use pdfjs PDF-space — origin at **bottom-left**, Y-axis **up**. The transform matrix's `e` (tx) becomes `x` and `f` (ty) becomes `y`. **Lines higher on the page have LARGER `y` values.** Sort top-to-bottom = sort by `y` DESCENDING.

**Line clustering algorithm:**

```ts
// Sort items by descending y (top-to-bottom on page)
const sorted = [...items].sort((a, b) => b.y - a.y);

// Cluster: items whose y is within `tolerance` of the line's anchor y belong to that line
// tolerance = max(item.fontSize, line.fontSize) * 0.5   (half line height, per DET-02 and plan.md)
const lines: RawTextItem[][] = [];
for (const it of sorted) {
  const last = lines[lines.length - 1];
  if (last) {
    const anchor = last[0].y;
    const tol = Math.max(it.fontSize, last[0].fontSize) * 0.5;
    if (Math.abs(anchor - it.y) <= tol) {
      last.push(it);
      continue;
    }
  }
  lines.push([it]);
}
// Within each line, sort left-to-right by x ascending
for (const line of lines) line.sort((a, b) => a.x - b.x);
```

**Edge case:** a stray superscript/subscript item with a fontSize half the line height can fall outside the tolerance. Acceptable for v1 — those pages frequently route to LLM anyway. Confidence: HIGH for typical academic / business PDFs.

**Joining items into line text (DET-03):**

```ts
// Per-item avg char width — `text.length` is in JS code units, NOT codepoints, but pdfjs
// items are ASCII-dominant in practice; for non-ASCII items the heuristic still works
// because pdfjs emits one item per glyph-cluster typically.
function avgCharWidth(it: RawTextItem): number {
  return it.text.length > 0 ? it.width / it.text.length : it.fontSize * 0.5;
}

let text = "";
for (let i = 0; i < line.length; i++) {
  const it = line[i];
  if (i > 0) {
    const prev = line[i - 1];
    const gap = it.x - (prev.x + prev.width);
    const avgCw = (avgCharWidth(prev) + avgCharWidth(it)) / 2;
    if (gap > avgCw * 0.3) text += " ";
  }
  text += it.text;
}
```

**Confidence: HIGH** — plan.md prescribes the 0.3× rule; pdfjs `width` is glyph-advance sum (includes spacing) per the pdfjs `getTextContent()` contract.

**Block grouping (DET-04):**

```ts
// Two adjacent lines belong to the same block iff:
//   (a) same dominant fontName,
//   (b) same fontSize (rounded to 0.5pt to absorb pdfjs jitter),
//   (c) same dominant bold flag,
//   (d) vertical gap (prev.y - curr.y) < 1.5 * lineHeight,
//   AND
//   (e) neither line starts with a list marker (bullets/numbers force a new block — DET-04 + DET-05).

// "Dominant" = font/style of the majority of items in the line (by item count, ties broken
// by total width). This handles inline emphasis runs without breaking blocks.
```

**Confidence: HIGH** — algorithm derived verbatim from `plan.md` §3 deterministic pipeline steps 1–4.

### 3.2 — `computeDocStats` (DET-01)

Operates on `RawPage[]` after extraction but **before any page is classified**. The function must:

1. Collect every text item's `fontSize` across all pages → `sizes: number[]`.
2. Compute `medianSize = median(sizes)`.
3. For each distinct size `s` (rounded to 0.5pt), compute `frequency = count(s) / sizes.length`. Size belongs to `headingSizes` iff `s > 1.15 * medianSize` AND `frequency < 0.15`.
4. Sort `headingSizes` descending → map to H1..H6 (cap at H6 per CONTEXT).

**Type shape:**
```ts
export interface DocStats {
  medianSize: number;
  headingSizes: number[];      // sorted DESCENDING; index 0 = H1, index 1 = H2, ..., index 5+ = H6
  sizeRoundingPt: number;      // 0.5 by default — exposed for test override
}
```

**Performance:** for a 200-page doc with ~500 items/page = 100K items. Two-pass exact median over 100K numbers in Node is sub-10ms — no streaming median (P² estimator) needed. **Recommendation: simple `sizes.sort((a,b) => a-b)` + `sizes[Math.floor(sizes.length/2)]`.**

**Heading-level lookup function:**
```ts
function headingLevelFor(size: number, stats: DocStats): 1 | 2 | 3 | 4 | 5 | 6 | null {
  const rounded = Math.round(size / stats.sizeRoundingPt) * stats.sizeRoundingPt;
  const idx = stats.headingSizes.findIndex(
    (h) => Math.abs(h - rounded) < stats.sizeRoundingPt / 2,
  );
  if (idx === -1) return null;
  return Math.min(idx + 1, 6) as 1 | 2 | 3 | 4 | 5 | 6;
}
```

**Confidence: HIGH** — algorithm is verbatim from REQUIREMENTS DET-01 and plan.md.

### 3.3 — List marker detection (DET-05)

Markers are detected on **the first line of a block**. If detected, all lines in the block are list items; the marker is stripped from each line's text (CONTEXT lock).

**Regex patterns** (compile-once at module scope):

```ts
// Order matters: most specific first
const UNORDERED = /^([•●◦▪▫■□–—\-*])\s+/;
const ORDERED_DECIMAL_DOT   = /^(\d+)\.\s+/;
const ORDERED_DECIMAL_PAREN = /^(\d+)\)\s+/;
const ORDERED_DECIMAL_BOTH  = /^\((\d+)\)\s+/;
const ORDERED_LOWER_ALPHA   = /^([a-z])[\.\)]\s+/;
const ORDERED_LOWER_ALPHA_P = /^\(([a-z])\)\s+/;
const ORDERED_UPPER_ALPHA   = /^([A-Z])[\.\)]\s+/;       // collapses to decimal per CONTEXT
const ORDERED_UPPER_ALPHA_P = /^\(([A-Z])\)\s+/;
const ORDERED_LOWER_ROMAN   = /^(i{1,3}|iv|v|vi{1,3}|ix|x{1,3})[\.\)]\s+/i;  // lowercase form
const ORDERED_LOWER_ROMAN_P = /^\((i{1,3}|iv|v|vi{1,3}|ix|x{1,3})\)\s+/;
const ORDERED_UPPER_ROMAN   = /^(I{1,3}|IV|V|VI{1,3}|IX|X{1,3})[\.\)]\s+/;
const ORDERED_UPPER_ROMAN_P = /^\((I{1,3}|IV|V|VI{1,3}|IX|X{1,3})\)\s+/;
```

**Roman-numeral disambiguation pitfall:** a sentence starting with "I." or "I)" (the pronoun followed by a period) is a false positive for upper-roman. **Mitigation:** require the next line in the block to ALSO match the same marker pattern (with the next expected value), OR fall back to "if only one line and the next char is uppercase letter starting a word, treat as paragraph." For v1, the **simplest sufficient rule is: require ≥ 2 consecutive lines with matching marker style** before classifying as a list. Single-marker "lists" become paragraphs.

**`listStyle` mapping** (matches CONTEXT lock):
- Unordered markers → `bullet`
- `1.` / `1)` / `(1)` → `decimal`
- `a.` / `a)` / `(a)` → `lowerAlpha`
- `A.` / `A)` / `(A)` → `decimal` (collapse in v1)
- `i.` / `i)` / `(i)` → `lowerRoman`
- `I.` / `I)` / `(I)` → `upperRoman`

**Marker stripping:** `text.replace(matchedRegex, "")` on each line's first item's text.

**Confidence: HIGH** for ASCII markers; **MEDIUM** for Unicode bullet variants (the `[VERIFIED]` regex covers `• ● ◦ ▪ ▫ ■ □ – — - *`).

### 3.4 — Heading classification (DET-05)

A block is a heading when:
1. The block's dominant fontSize is in `stats.headingSizes` (round-and-lookup per §3.2), AND
2. The block is short (≤ 3 lines OR total text length ≤ 120 chars) OR the dominant items have `bold: true`.

The heading level is `headingLevelFor(block.dominantSize, stats)` (1–6, capped at 6).

**Important — heading level consistency:** `computeDocStats` runs **once per document** before any page is built, so every block with the same size receives the same level regardless of page. SC#2 is satisfied by construction.

**Confidence: HIGH** — direct from REQUIREMENTS DET-05 + CONTEXT consistency invariant.

### 3.5 — Run merging (DET-06)

Within a line, consecutive `RawTextItem`s with identical `(bold, italic, fontSize, fontName)` merge into one `TextRun`. The merge is text concatenation (with the §3.1 space-insertion rule between items).

```ts
function mergeRuns(line: RawTextItem[]): TextRun[] {
  const runs: TextRun[] = [];
  for (let i = 0; i < line.length; i++) {
    const it = line[i];
    const sameStyleAsPrev =
      runs.length > 0 &&
      runs[runs.length - 1]._meta.bold === it.bold &&
      runs[runs.length - 1]._meta.italic === it.italic &&
      runs[runs.length - 1]._meta.fontSize === it.fontSize &&
      runs[runs.length - 1]._meta.fontName === it.fontName;
    const spaceNeeded = i > 0 && needsSpace(line[i - 1], it);
    if (sameStyleAsPrev) {
      runs[runs.length - 1].text += (spaceNeeded ? " " : "") + it.text;
    } else {
      runs.push({
        text: (spaceNeeded && runs.length > 0 ? " " : "") + it.text,
        bold: it.bold || undefined,
        italic: it.italic || undefined,
        _meta: { bold: it.bold, italic: it.italic, fontSize: it.fontSize, fontName: it.fontName },
      });
    }
  }
  // Strip _meta before returning (kept as internal during accumulation)
  return runs.map(({ _meta, ...r }) => r);
}
```

**Note:** `bold: false` is omitted (TextRun schema treats `bold?: boolean` — only set when true). Same for `italic`. **`fontSize` and `fontFamily` on the TextRun are intentionally omitted by deterministic** — these are heading/paragraph-level concerns conveyed via heading level + DOCX's default body style. (LLM branch may emit them; deterministic shouldn't.)

**Confidence: HIGH** — Phase 2's `inferFontFlags` already populates `RawTextItem.bold/italic` from font-name suffix + `styles.fontFamily` (regex matches `bold|heavy|black` and `italic|oblique`). Deterministic just merges.

### 3.6 — Alignment detection (DET-07)

Per block, compare the block's left edge and right edge to the page's left/right margins. Inputs needed: `pageWidth` (NEW extract surface — see §2 gap).

**Heuristic** (derived from plan.md §3 step 7):

```ts
// pageWidth and pageMarginEstimate from RawPage extension
const blockLeft = Math.min(...block.lines.flatMap(l => l.map(it => it.x)));
const blockRight = Math.max(...block.lines.flatMap(l => l.map(it => it.x + it.width)));
const leftGap = blockLeft;                       // distance from page left edge
const rightGap = pageWidth - blockRight;          // distance from page right edge

// Tolerance: 2% of pageWidth (calibrate later) — items within tolerance are "balanced"
const tol = pageWidth * 0.02;

if (Math.abs(leftGap - rightGap) < tol && leftGap > pageWidth * 0.10) {
  return "center";
}
if (rightGap < leftGap - tol && rightGap < pageWidth * 0.05) {
  return "right";
}
// Default — left-aligned blocks dominate; don't emit alignment when left
return undefined;   // omit `alignment` field — equivalent to left
```

**Justify detection:** out of scope for v1 (requires per-line width variance analysis). Always emit `undefined` (= left default) or explicit `"left"` when needed.

**Confidence: MEDIUM** — alignment heuristic always has edge cases (figure captions, blockquotes); the 2% tolerance is a starting point. **Surface this as `DeterministicOptions.alignmentTolerancePctOfPageWidth`** for later recalibration.

### 3.7 — Hyperlink threading (DET-08)

**Source:** `page.getAnnotations()` returns an array of annotation objects. Link annotations have `subtype === "Link"` and either:
- `url: string` for external links, OR
- `dest` for internal-document links (out of scope v1 — ignore).

**Coordinate frame:** annotation `rect` is `[x0, y0, x1, y1]` in PDF user-space — same frame as `RawTextItem.x/y` (origin bottom-left, Y-up). pdfjs may give the rect with `y0 > y1` if the source PDF inverted it; **always normalize via `Math.min`/`Math.max`** before testing intersection.

**Intersection check** — a `RawTextItem`'s bounding box is `[it.x, it.y - it.height, it.x + it.width, it.y]` (item's `(x, y)` is the **baseline left** per pdfjs; the visible glyph box extends DOWN from the baseline by `height`). Two boxes intersect iff:

```ts
function intersects(
  a: { x0: number; y0: number; x1: number; y1: number },
  b: { x0: number; y0: number; x1: number; y1: number },
): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}
```

**Threading rule:**
```ts
for (const ann of rawPage.linkAnnotations) {
  for (const run of runsOnPage) {
    if (intersects(run.bbox, ann)) {
      run.href = ann.url;
    }
  }
}
```

**Edge case:** an annotation that overlaps multiple visually-adjacent runs gets `href` set on all of them — the DOCX generator already wraps each href-bearing run in `ExternalHyperlink` (Phase 2 GEN-08), so the rendered output is a single contiguous hyperlink. Confidence: HIGH.

**Implementation location:** in `src/extract/raw-page.ts`, extend `extractRawPage` to call `page.getAnnotations()`, filter for `subtype === "Link"` with `typeof url === "string"`, and push normalized rects into `RawPage.linkAnnotations`. The intersection lives in deterministic.

### 3.8 — Confidence decay (DET-09)

Per CONTEXT lock:
- Start at `0.95`.
- `-0.10` if `signals.hasImages === true` (image-bearing pages that somehow still routed deterministic — rare; expect triage to catch most).
- `-0.10` if drawing-operator density > 10 ops/page.
- `-0.10` if PUA character ratio is in `[0.01, 0.02]` (borderline that slipped through; > 0.02 is routed to LLM).
- **Floor: 0.5** — surfaced as a hard assertion. If signals push below 0.5, the page should have routed to LLM and triage has a bug.

**Implementation:**
```ts
function computeConfidence(triageSignals: TriageDecision["signals"], drawingOpCount: number, opts: DeterministicOptions): number {
  let c = 0.95;
  if (triageSignals.hasImages) c -= opts.confidenceDecrement;        // default 0.10
  if (drawingOpCount > opts.maxDrawingOpsBeforeDecay) c -= opts.confidenceDecrement;  // default 10
  if (triageSignals.puaRatio >= 0.01 && triageSignals.puaRatio <= 0.02) c -= opts.confidenceDecrement;
  if (c < opts.confidenceFloor) {
    throw new Error(`Deterministic confidence ${c} < floor ${opts.confidenceFloor}; triage should have routed this page to LLM`);
  }
  return c;
}
```

(Throw vs warn: the CONTEXT specifies "surfaced as an assertion in deterministic-side tests" — throwing is the cleanest assertion form, and `runDeterministic` callers in this phase are only tests, not production code.)

### 3.9 — Triage `triagePage` (TRI-01..05)

**Pure function — no I/O, no async.**

```ts
export interface TriageOptions {
  maxTextItemsForScanned?: number;       // default 5    — TRI-02 "< 5 items"
  minColumnsForLLM?: number;              // default 2
  puaRatioThreshold?: number;             // default 0.02
  columnGapPctOfPageWidth?: number;       // default 0.10 (10%) — see §3.10
  rotationSinThreshold?: number;          // default 0.02 — see §3.13
  alwaysLLM?: boolean;
  noLLM?: boolean;
}

export interface TriageDecision {
  strategy: "deterministic" | "llm";
  reasons: string[];
  signals: {
    textItemCount: number;
    hasRotatedText: boolean;
    estimatedColumns: number;
    hasTableDrawings: boolean;
    hasImages: boolean;
    puaRatio: number;
  };
}

export function triagePage(rawPage: RawPage, options: TriageOptions = {}): TriageDecision {
  const signals = computeSignals(rawPage, options);
  const reasons: string[] = [];

  // Override branches FIRST — overrides bypass signal-based routing entirely
  if (options.alwaysLLM === true) {
    return { strategy: "llm", reasons: ["override:alwaysLLM"], signals };
  }
  if (options.noLLM === true) {
    const wouldHaveBeenLLM = decideFromSignals(signals, options, reasons);  // populates reasons[]
    const overrideReasons = ["override:noLLM"];
    if (wouldHaveBeenLLM) overrideReasons.push(`override:noLLM:warning:${reasons.join(",")}`);
    return { strategy: "deterministic", reasons: overrideReasons, signals };
  }

  return {
    strategy: decideFromSignals(signals, options, reasons) ? "llm" : "deterministic",
    reasons,
    signals,
  };
}
```

**Override precedence (CONTEXT lock):** `alwaysLLM` and `noLLM` cannot both be `true` — `runDeterministic` and Phase 5's `convert` should validate via Zod. Within `triagePage`, if both are accidentally set, **`alwaysLLM` wins** (matches plan.md "max quality" intent); document this in the JSDoc.

**Confidence: HIGH** — algorithm exactly matches CONTEXT + REQUIREMENTS.

### 3.10 — Column estimation (TRI-02)

**Algorithm:** project text items' x-centers onto a 1D histogram, find the largest gap, declare 2 columns if the gap exceeds `columnGapPctOfPageWidth` of `pageWidth`.

```ts
function estimateColumns(items: RawTextItem[], pageWidth: number, gapPct: number): number {
  if (items.length < 10) return 1;  // too few items — single column
  const centers = items.map(it => it.x + it.width / 2).sort((a, b) => a - b);
  // Compute gaps between consecutive centers; find max gap
  let maxGap = 0;
  for (let i = 1; i < centers.length; i++) {
    const gap = centers[i] - centers[i - 1];
    if (gap > maxGap) maxGap = gap;
  }
  return maxGap > pageWidth * gapPct ? 2 : 1;
}
```

**Threshold recommendation:** `columnGapPctOfPageWidth = 0.10` (10% of page width is ~60pt on a US Letter; comfortably catches academic 2-column layouts where the gutter is typically 0.3"–0.5" = 21.6–36pt, AND the algorithm scales with page width). plan.md says "look for sustained low-occupancy gaps wider than ~20pt" — 20pt is ~3.3% of 612pt; **the 10% recommendation is more conservative** (favors deterministic when uncertain). **Calibrate in Phase 7.**

**3-column detection:** out of scope for v1 — any page with ≥ 2 columns routes to LLM regardless.

**Confidence: MEDIUM** — the cheap histogram-of-centers approach is the standard low-cost heuristic. Plan.md mentions "project text items onto the x-axis in narrow bands, count occupancy, look for sustained low-occupancy gaps" — that's a more sophisticated version. The simpler max-gap approach is sufficient for v1 because any false negative (a 2-column page misclassified as 1-column and routed deterministic) produces a low-confidence page that the validator (Phase 4) will flag.

### 3.11 — Table-drawing detection (TRI-02)

**Signal:** ≥ 3 horizontal line segments + ≥ 2 vertical line segments in a region (REQUIREMENTS TRI-02).

**Requires:** `DrawingOp.kind === "line"` to be emitted by extract — see §2 line-segment detection gap.

**Detection:**
```ts
function hasTableDrawings(ops: DrawingOp[]): boolean {
  const lines = ops.filter(o => o.kind === "line");
  let horiz = 0, vert = 0;
  for (const l of lines) {
    const dx = Math.abs(l.x1 - l.x0);
    const dy = Math.abs(l.y1 - l.y0);
    if (dx > 5 && dy < 1) horiz++;       // > 5pt long, < 1pt tall = horizontal
    else if (dy > 5 && dx < 1) vert++;
  }
  return horiz >= 3 && vert >= 2;
}
```

**"In a region" simplification for v1:** the REQUIREMENTS specify "in a region" but defining the region (bounding box of clustered lines) is expensive. **V1 simplification:** count all qualifying lines on the page; if both thresholds are met, route to LLM. False positives (a page with random rules + separators that happens to hit 3H + 2V) are acceptable — they route to LLM, which handles them correctly. **This is the right tradeoff for v1.** Document the simplification in `TriageOptions` JSDoc for future refinement.

**Confidence: MEDIUM** for the rectangle-from-`OPS.constructPath` bbox classification; **HIGH** for the count-threshold logic.

### 3.12 — PUA ratio (TRI-02)

**Unicode Private Use Area ranges** (`[VERIFIED: Unicode 16.0 spec]`):
- BMP PUA: U+E000 to U+F8FF
- Supplementary PUA-A: U+F0000 to U+FFFFD
- Supplementary PUA-B: U+100000 to U+10FFFD

```ts
function isPua(codePoint: number): boolean {
  return (
    (codePoint >= 0xe000 && codePoint <= 0xf8ff) ||
    (codePoint >= 0xf0000 && codePoint <= 0xffffd) ||
    (codePoint >= 0x100000 && codePoint <= 0x10fffd)
  );
}

function puaRatio(items: RawTextItem[]): number {
  let total = 0, pua = 0;
  for (const it of items) {
    // Use Array.from to iterate codepoints (handles surrogate pairs correctly)
    for (const ch of it.text) {
      const cp = ch.codePointAt(0);
      if (cp === undefined) continue;
      total++;
      if (isPua(cp)) pua++;
    }
  }
  return total === 0 ? 0 : pua / total;
}
```

**Surrogate pair handling:** `Array.from(string)` / `for (const ch of string)` correctly handles surrogate pairs (each iteration yields one codepoint as a 1-or-2-code-unit string). **DO NOT use `string.charCodeAt(i)` in a numeric loop** — that returns code units, not codepoints, and will incorrectly count PUA-B characters in supplementary planes. `[VERIFIED: MDN — String.prototype[@@iterator]() returns code points]`.

**Performance:** for a 500-item page with ~5000 characters total, this is sub-millisecond.

**Confidence: HIGH**.

### 3.13 — Rotation detection (TRI-02)

`RawTextItem.rotated: boolean` is already set in Phase 2 (`raw-page.ts:106` — `rotated: b !== 0 || c !== 0`). That's an extremely loose test (any non-zero off-diagonal element). **It WILL false-positive on slightly-skewed italic glyphs** because pdfjs sometimes encodes italic slant in the transform matrix rather than the font.

**Recommended refinement for Phase 3 triage** (computed inside `computeSignals`, not in extract — keep extract's behavior unchanged for backwards compat):

```ts
function hasRotatedText(items: RawTextItem[], threshold: number): boolean {
  // |sin θ| = |b / fontSize| for the transform [a b c d e f].
  // We don't have b directly on RawTextItem — but `rotated: b !== 0 || c !== 0`
  // is a binary flag. For v1, count items flagged AND check ratio.
  // If > 5% of items are flagged AND fontSize varies (not uniform italic), call it rotated.
  // Simpler v1 rule: any item flagged rotated → true.
  return items.some(it => it.rotated);
}
```

**Better long-term:** add the raw transform matrix to `RawTextItem` (or just the `b` value as `_transformB`) so we can compute `|sin θ| = |b / hypot(a, b)|`. **Recommendation for Phase 3:** extend `RawTextItem` with `transformB: number` and `transformC: number` (optional, additive). Phase 3 triage uses these to filter italic-slant false positives. Items with `|transformB / fontSize| > 0.02` (i.e., > ~1.1° rotation) are truly rotated.

**Threshold:** `|sin θ| > 0.02` — captures rotations beyond italic slant (typical italic slant is ~12–15° → `sin 14° ≈ 0.24` which is much higher, BUT italic slant is encoded differently in well-formed PDFs). **Calibrate against the rotated-text fixture.**

**Confidence: MEDIUM** — the simple "any item flagged" rule is the v1 default; the refined matrix-based rule is the calibration target if false positives surface.

### 3.14 — `hasImages` (TRI-02)

Already populated by Phase 2 in `RawPage.hasImages` via `OPS.paintImageXObject | paintInlineImageXObject | paintImageMaskXObject` (`raw-page.ts:131-134`). **Triage just reads `rawPage.hasImages`.** No new code needed.

**Confidence: HIGH**.

---

## Standard Stack

### Core (already installed — Phase 1/2)

| Library | Version | Purpose | Notes |
|---------|---------|---------|-------|
| `pdfjs-dist` | `^5.7.x` | PDF parsing — Phase 3 uses ONLY `getAnnotations()` and `getViewport()` (added to extract surface). | Imported only from `src/extract/pdfjs-loader.ts`. |
| `docx` | `^9.6.1` | DOCX generation. | Already wired in Phase 2 `generate/`. No new usage in Phase 3 directly — `runDeterministic` calls `generateDocx`. |
| `zod` | `^4.4.x` | AST schema source-of-truth. | Phase 3 extends `ListBlockSchema` with optional `listStyle`. |
| `pino` | `^10.3.x` | Structured logging. | **Used in `runDeterministic` only**, via a child logger per page (`logger.child({ page: n })`). Deterministic + triage modules accept an optional `logger?: Logger` parameter — do NOT import `pino` directly inside them (keeps them pure). |

### Supporting (already installed)

| Library | Version | Purpose | Notes |
|---------|---------|---------|-------|
| `vitest` | `^4.1.x` | Test framework. | Phase 3 unit tests + integration test. `vi.useFakeTimers` not needed; deterministic + triage are pure sync, runDeterministic is async I/O. |
| `jszip` + `fast-xml-parser` | (devDep) | OOXML XPath / structural assertions in `generate.test.ts`. | **Reuse the same infrastructure** for `runDeterministic` integration test. |
| `@biomejs/biome` | `^2.4.x` | Lint + format. | Phase 3 follows established Biome config. |

### Phase 3 introduces NO new runtime dependencies

This is the right outcome — Phase 3 is pure algorithm over already-extracted data.

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-rolled line clustering | A library like `pdf-extract` or `pdf-text-extract` | All of these wrap pdfjs (or `pdf-parse`, which is forbidden); none gives us font + style + position per item with the control we need. Hand-rolled clustering is ~40 lines of TypeScript. |
| Hand-rolled column estimation | An OSS layout-analysis library (Tabula, etc.) | These target the table case (out of scope — tables → LLM); the column histogram is ~15 lines. |
| Hand-rolled PUA detection | A unicode lib like `unicode-properties` | Adds a runtime dep for 3 numeric range comparisons. Not justified. |

### Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| PDF parsing | A second pdfjs caller anywhere outside `src/extract/pdfjs-loader.ts` | The Phase 2 `RawPage` + (extended) extract surface | One pdfjs consumer is a hard architectural rule. |
| DOCX writing | XML injection inside Phase 3 | `generateDocx(ast)` from Phase 2 — source-blind | Generator already correctly emits headings/lists/runs/alignment. |
| Numbering bank | New `<w:abstractNum>` entries inline | Phase 2's `NUMBERING_BANK_CONFIG` + `referenceFor` | All 5 list styles already exist in the bank. |
| Median / sort | A streaming median (P² estimator) | Plain `array.sort` + index | 100K items × 8 bytes = 800 KB; sort is sub-10ms. |
| Logger | Inline `console.log` | A `logger?: Logger` parameter accepting a pino-shaped interface (`info(obj, msg?)`) | Keeps modules pure and testable. |

---

## Architecture Patterns

### System Architecture Diagram

```
                                     ┌────────────────────────────┐
                                     │   tests/fixtures/pdf/      │
                                     │   (license-clean SC#1 PDF) │
                                     └─────────────┬──────────────┘
                                                   │
                                                   ▼
                                     ┌──────────────────────────────┐
                                     │ src/extract/                 │
                                     │   openPdf(path) → PdfHandle  │
                                     │   PdfHandle.getRawPage(n)    │
                                     │   PdfHandle.extractMeta()    │
                                     │   PdfHandle.close()          │
                                     │   (extended: pageWidth,      │
                                     │    pageHeight,               │
                                     │    linkAnnotations, lines)   │
                                     └─────────────┬────────────────┘
                                                   │ RawPage[]
                                                   ▼
       ┌───────────────────────────┬───────────────────────────────────┐
       │                           │                                   │
       ▼ (per doc, once)           ▼ (per page, pure)                  │
┌─────────────────────┐  ┌────────────────────────────┐                │
│ deterministic/      │  │ triage/                    │                │
│   computeDocStats   │  │   triagePage(rawPage, opt) │                │
│   → DocStats        │  │   → TriageDecision         │                │
│ {medianSize,        │  │ {strategy, reasons[],      │                │
│  headingSizes[]}    │  │  signals}                  │                │
└─────────┬───────────┘  └──────────┬─────────────────┘                │
          │                         │                                  │
          ▼                         ▼                                  │
┌──────────────────────────────────────────────┐                       │
│ deterministic/                               │                       │
│   buildPage(rawPage, stats, triage, opt)     │                       │
│   • cluster lines (y-tol = ½ line height)    │                       │
│   • join items into lines (0.3× char-width)  │                       │
│   • group lines into blocks                  │                       │
│   • classify (list/heading/paragraph)        │                       │
│   • merge runs (bold/italic)                 │                       │
│   • detect alignment                         │                       │
│   • thread hyperlinks                        │                       │
│   • compute confidence (≥0.5 floor)          │                       │
│   → PageContent (source: "deterministic")    │                       │
└─────────────────────────┬────────────────────┘                       │
                          │                                            │
                          │ PageContent[]                              │
                          ▼                                            │
            ┌──────────────────────────────────┐                       │
            │ pipeline/runDeterministic.ts     │  (internal, not       │
            │   {pages, metadata} =            │   exported from       │
            │     DocumentAST                  │   src/index.ts)       │
            └─────────────────┬────────────────┘                       │
                              │                                        │
                              ▼                                        │
                  ┌──────────────────────┐                              │
                  │ src/generate/        │                              │
                  │   generateDocx(ast)  │                              │
                  │   → Buffer (DOCX)    │                              │
                  └─────────┬────────────┘                              │
                            │                                          │
                            ▼                                          │
                       outPath.docx                                    │
                                                                       │
   Triage decisions feed Phase 5 (orchestrator) — in Phase 3 they      │
   are computed but only logged + used to set deterministic            │
   confidence + to gate "this page should have been LLM" warnings. ────┘
```

### Recommended File Structure

```
src/
├── ast/                          (Phase 1 — extended this phase)
│   ├── schema.ts                 (ADD: listStyle optional field on ListBlockSchema)
│   ├── types.ts                  (no change — z.infer picks up new field automatically)
│   └── ...
├── extract/                      (Phase 2 — extended this phase)
│   ├── raw-page.ts               (EXTEND: pageWidth, pageHeight, linkAnnotations,
│   │                                       widen DrawingOp to include "line")
│   ├── pdf-handle.ts             (no change — getRawPage already returns RawPage)
│   ├── pdfjs-loader.ts           (no change)
│   └── ...
├── deterministic/                (NEW — Plan 03-01)
│   ├── index.ts                  (re-export public surface for INTERNAL use:
│   │                              computeDocStats, buildPage, DeterministicOptions,
│   │                              DocStats)
│   ├── options.ts                (DeterministicOptions interface + defaults)
│   ├── doc-stats.ts              (computeDocStats(pages: RawPage[]) → DocStats)
│   ├── cluster-lines.ts          (clusterLines(items: RawTextItem[]) → Line[])
│   ├── join-line.ts              (joinLineToRuns(line: Line) → TextRun[] with merging)
│   ├── group-blocks.ts           (groupBlocks(lines: Line[]) → BlockGroup[])
│   ├── classify-block.ts         (classifyBlock(group, stats, opts) → Block)
│   ├── detect-alignment.ts       (detectAlignment(group, pageWidth, opts) → Alignment?)
│   ├── thread-hyperlinks.ts      (threadHyperlinks(blocks, runs, anns) → mutates runs)
│   ├── confidence.ts             (computeConfidence(signals, opCount, opts) → number)
│   ├── build-page.ts             (buildPage(rawPage, stats, triage, opts) → PageContent)
│   └── *.test.ts                 (per-module unit tests)
├── triage/                       (NEW — Plan 03-02)
│   ├── index.ts                  (re-export triagePage, TriageOptions, TriageDecision)
│   ├── options.ts                (TriageOptions interface + defaults)
│   ├── signals.ts                (computeSignals(rawPage, opts) → TriageDecision["signals"])
│   ├── columns.ts                (estimateColumns(items, pageWidth, gapPct) → number)
│   ├── pua.ts                    (puaRatio(items) → number; isPua(cp) → boolean)
│   ├── table-drawings.ts         (hasTableDrawings(ops) → boolean)
│   ├── rotation.ts               (hasRotatedText(items, threshold) → boolean)
│   ├── triage-page.ts            (triagePage(rawPage, opts?) → TriageDecision)
│   └── *.test.ts
├── pipeline/                     (NEW — Plan 03-03)
│   ├── run-deterministic.ts      (runDeterministic(pdfPath, outPath, opts?) — INTERNAL)
│   └── run-deterministic.test.ts (SC#1 integration test against fixture PDF)
├── generate/                     (Phase 2 — minor edit)
│   ├── numbering-bank.ts         (UPDATE: referenceFor accepts ListStyle, not boolean)
│   └── render-block.ts           (UPDATE renderList to pass block.listStyle to referenceFor)
└── index.ts                      (UNCHANGED — deterministic/triage/pipeline stay internal)

tests/
└── fixtures/
    ├── pdf/
    │   ├── clean-single-column.pdf        (Phase 2 — keep)
    │   ├── encrypted-known-password.pdf   (Phase 2 — keep)
    │   ├── deterministic-showcase.pdf     (NEW — SC#1 fixture: headings ≥2 sizes,
    │   │                                    paragraphs, ordered+unordered lists,
    │   │                                    bold/italic runs, L/R/center alignment,
    │   │                                    ≥1 hyperlink)
    │   ├── triage/
    │   │   ├── scanned-zero-text.pdf      (NEW — 0–4 text items)
    │   │   ├── two-column.pdf             (NEW — 2-column academic layout)
    │   │   ├── table-drawing.pdf          (NEW — ≥3H + ≥2V line segments)
    │   │   ├── image-bearing.pdf          (NEW — embedded image XObject)
    │   │   ├── rotated-text.pdf           (NEW — text at 90° rotation)
    │   │   └── pua-heavy.pdf              (NEW — > 2% PUA chars)
    │   └── MANIFEST.md                    (EXTEND with all new fixtures)
    └── pdf-scripts/
        ├── make-clean-single-column.ts    (Phase 2 — keep)
        ├── make-encrypted.ts              (Phase 2 — keep)
        ├── make-200-page.ts               (Phase 2 — keep)
        ├── make-deterministic-showcase.ts (NEW)
        └── triage/
            ├── make-scanned-zero-text.ts  (NEW)
            ├── make-two-column.ts         (NEW)
            ├── make-table-drawing.ts      (NEW)
            ├── make-image-bearing.ts      (NEW)
            ├── make-rotated-text.ts       (NEW)
            └── make-pua-heavy.ts          (NEW)
```

### Pattern 1: Pure pipeline per page

```ts
// src/deterministic/build-page.ts
export function buildPage(
  rawPage: RawPage,
  stats: DocStats,
  triage: TriageDecision,
  opts: DeterministicOptions,
): PageContent {
  const lines = clusterLines(rawPage.items);
  const groups = groupBlocks(lines);
  const blocks = groups.map(g => classifyBlock(g, stats, rawPage.pageWidth, opts));
  threadHyperlinks(blocks, rawPage.linkAnnotations);
  const confidence = computeConfidence(triage.signals, rawPage.drawingOps.length, opts);
  return {
    pageNumber: rawPage.pageNumber,
    blocks,
    source: "deterministic",
    confidence,
  };
}
```

**Why pure:** every function takes its inputs explicitly, returns plain data, no side effects. Trivially testable; trivially parallelizable (Phase 5).

### Pattern 2: Pure triage with override precedence

```ts
// src/triage/triage-page.ts — sketched in §3.9 above
```

**Why pure:** identical inputs → identical outputs; `reasons[]` is part of the return, not a side-channel.

### Pattern 3: `runDeterministic` lifecycle discipline (Phase 2 carryover)

```ts
// src/pipeline/run-deterministic.ts
export async function runDeterministic(
  pdfPath: string,
  outPath: string,
  opts: DeterministicOptions & { triage?: TriageOptions; logger?: Logger } = {},
): Promise<void> {
  const handle = await openPdf(pdfPath);
  try {
    const rawPages: RawPage[] = [];
    for (let i = 1; i <= handle.numPages; i++) {
      rawPages.push(await handle.getRawPage(i));  // cleanup discipline inherited from Phase 2
    }
    const metadata = await handle.extractDocumentMetadata();
    const stats = computeDocStats(rawPages);
    const pages: PageContent[] = [];
    for (const rp of rawPages) {
      const triage = triagePage(rp, opts.triage);
      const childLogger = opts.logger?.child({ page: rp.pageNumber });
      childLogger?.info({ triage }, "page triage decision");
      // Phase 3 deterministic harness: emit deterministic page even if triage says LLM
      // (the harness has no LLM yet — Phase 5 routes properly). Phase 3 only proves SC#1
      // on a fixture where all pages route deterministic.
      const page = buildPage(rp, stats, triage, opts);
      pages.push(page);
      childLogger?.info({ confidence: page.confidence }, "page built");
    }
    const ast: DocumentAST = { pages, metadata };
    const buf = await generateDocx(ast);
    await fs.promises.writeFile(outPath, buf);
  } finally {
    await handle.close();
  }
}
```

### Anti-Patterns to Avoid

- **Calling pdfjs from `src/deterministic/` or `src/triage/`** — violates the "one pdfjs consumer" rule. Use `RawPage` only.
- **Importing `pino` directly inside deterministic/triage modules** — they become hard to test and impure. Accept a `logger?` parameter.
- **Branching on `PageContent.source` inside Phase 3** — the generator is source-blind, and Phase 3 modules should be too. Triage decisions live in `reasons[]`, not in `PageContent.source`.
- **Module-scoped state** — every option bag and stats object is passed by argument. The numbering allocator from Phase 2 is the precedent (per-document instance, never module-scoped).
- **Exporting `runDeterministic`, `buildPage`, or `triagePage` from `src/index.ts`** — locked decision; Phase 5 owns the public API. Phase 3 modules are internal.
- **Hard-coding thresholds inside algorithms** — all thresholds live on `TriageOptions` / `DeterministicOptions` with defaults from `plan.md`. Required by TRI-03; future-proofs Phase 7 recalibration.
- **String-matching marker patterns inline** — compile regexes at module scope (the `LIST_MARKERS` table) so we don't re-compile per line.

---

## Runtime State Inventory

> Phase 3 is a greenfield phase — no rename, refactor, or migration involved. Skipped per the protocol.

---

## Common Pitfalls

### Pitfall 1: pdfjs Y-axis convention (Y-up vs Y-down)

**What goes wrong:** Engineers used to image-space (`y=0` at top, Y-down) write line-clustering code that sorts ascending by `y` and gets pages upside-down.

**Why it happens:** pdfjs `getTextContent()` returns items in **PDF user-space**, origin at bottom-left, Y-up. Item `y` is the **baseline**, not the top.

**How to avoid:** sort lines by `y` DESCENDING (top-to-bottom = highest y first). Item bounding box top edge = `y`, bottom edge = `y - height` (visible glyph extends DOWN from baseline). Annotation `rect` is in the SAME frame.

**Warning sign:** the SC#1 integration test produces a DOCX whose first heading is the LAST visible line in the PDF.

### Pitfall 2: pdfjs v5 `OPS.constructPath` (packed line draws)

**What goes wrong:** Engineers look up "pdfjs operator codes" online, see `OPS.moveTo = 13` / `OPS.lineTo = 14`, scan `fnArray` for them, find zero results, and conclude line detection is broken.

**Why it happens:** pdfjs v5 packs sequential path-construction operators into a single `OPS.constructPath` (code 91) operator. The inner draws use `DrawOPS.moveTo = 0` / `DrawOPS.lineTo = 1` indices inside the operator's `data` typed-array argument. The op's args are `[op, data, minMax]` where `minMax = [minX, minY, maxX, maxY]`.

**How to avoid:**
- **Cheap path:** classify a `constructPath` operator as a line by its bbox aspect ratio (`maxY-minY < 1pt` → horizontal line; `maxX-minX < 1pt` → vertical line). This works without unpacking the inner `data` buffer.
- **Robust fallback:** if cheap classification produces false positives in the triage table-drawing fixture, unpack `data` (it's a `Uint8Array` of sub-op codes interleaved with `Float32Array` coords; the unpacking algorithm is in pdfjs's own `display/canvas.js:constructPath`).

**Warning sign:** the `table-drawing.pdf` triage fixture routes to `deterministic` instead of `llm`.

**Source:** `node_modules/pdfjs-dist/legacy/build/pdf.mjs:18025` `constructPath(opIdx, op, data, minMax)` + `:6679 DrawOPS = { moveTo: 0, lineTo: 1, ... }` + `:6673 OPS.constructPath = 91`.

### Pitfall 3: `getAnnotations()` synchronous vs async, intent param

**What goes wrong:** Caller assumes `page.getAnnotations()` is sync (it returns a Promise); or the caller passes an intent string ("display"/"print"/"any") expecting one but pdfjs returns annotations filtered for a different mode.

**How to avoid:**
```ts
const anns = await page.getAnnotations({ intent: "display" }) as Array<{
  subtype?: string;
  url?: string;
  rect?: number[];
  dest?: unknown;
}>;
const linkAnns = anns
  .filter(a => a.subtype === "Link" && typeof a.url === "string" && Array.isArray(a.rect))
  .map(a => {
    const [x0, y0, x1, y1] = a.rect!;
    return {
      x0: Math.min(x0, x1),
      y0: Math.min(y0, y1),
      x1: Math.max(x0, x1),
      y1: Math.max(y0, y1),
      url: a.url!,
    };
  });
```
Always `await`; always pass `intent: "display"`; always defensively normalize the rect.

**Warning sign:** the hyperlink in the SC#1 fixture is missing from the produced DOCX, OR all four runs in a paragraph get the same href when only one should.

### Pitfall 4: Font-name → bold/italic detection is fragile

**What goes wrong:** Phase 2 already infers bold/italic from font name (`/bold|heavy|black/`, `/italic|oblique/`) — but real PDFs sometimes embed bold weights in fonts named `MyriadPro-Semibold` (not "bold") or italics as `MyriadPro-It` (matches `italic`, fine) or in a SEPARATE font face entirely with no style suffix at all.

**Why it happens:** font-naming conventions are not standardized. Some PDF producers strip style info entirely from embedded font subsets.

**How to avoid:**
- v1: trust Phase 2's regex. Add `semibold|demi` to the bold regex if a real fixture requires it (additive, no breakage).
- v1.x consideration: pdfjs exposes a `commonObjs` font dictionary with `FontDescriptor.Flags` (bit 6 = italic, weight in `FontDescriptor.FontWeight`). Wiring that into `RawTextItem` is a Phase 7 calibration target if real corpora show systematic misses.

**Warning sign:** the SC#1 fixture's bold-text run renders as non-bold in the DOCX.

### Pitfall 5: List-marker false positives on prose

**What goes wrong:** A paragraph starting with "I." (the pronoun, period) gets classified as an upper-roman list of one item.

**How to avoid:** require **≥ 2 consecutive lines** within a block to match the same marker family before classifying as a list. Single-marker "lists" become paragraphs (with the marker still in the text — DON'T strip).

**Warning sign:** the SC#1 fixture's paragraphs starting with "I." or "A." render as one-item lists in the DOCX.

### Pitfall 6: pdfjs `width` semantics (advance vs glyph bbox)

**What goes wrong:** Engineers use `item.width` for x-extent-of-visible-glyph (for hyperlink intersection or column estimation), but pdfjs `width` is the **horizontal advance** (`text-render-matrix-advanced-width`), which can differ from the glyph bbox width for fonts with negative side bearings.

**How to avoid:** for the 0.3× char-width space-insertion rule and for run merging, `width` is correct (it's exactly the advance, which is what we want for gap detection). For hyperlink intersection, use `[item.x, item.y - item.height, item.x + item.width, item.y]` — slight over-inclusion is acceptable because annotations are sized to cover entire link targets generously.

**Warning sign:** in dense-kerning fonts, gaps between consecutive items appear larger than expected and extra spaces get inserted mid-word. If this surfaces in fixtures, tune the 0.3× constant up to 0.4–0.5 via `DeterministicOptions.spaceInsertionFactor`.

### Pitfall 7: Surrogate-pair handling in PUA ratio

**What goes wrong:** `for (let i = 0; i < text.length; i++)` + `text.charCodeAt(i)` counts code units, not codepoints. A character in Supplementary PUA-A (U+F0000–U+FFFFD) is encoded as two UTF-16 code units; the loop double-counts AND misclassifies because `charCodeAt` of a high-surrogate returns the surrogate value (D800–DBFF, NOT in any PUA range).

**How to avoid:** `for (const ch of text)` or `Array.from(text)` — both iterate codepoints correctly. Use `ch.codePointAt(0)` to extract the numeric codepoint.

**Warning sign:** the `pua-heavy.pdf` triage fixture has PUA-B content but gets `puaRatio === 0` and routes to `deterministic`.

### Pitfall 8: Stats computed per-page vs. once-per-document

**What goes wrong:** `computeDocStats` is called inside the per-page builder, producing different `medianSize` and `headingSizes` for each page. "Section X" on page 2 is H1 because page 2 only has one heading size; "Section Y" on page 50 is H2 because page 50 has two. SC#2 fails.

**How to avoid:** `runDeterministic` calls `computeDocStats(rawPages)` **once, after all pages are extracted, before any page is built**. `buildPage` receives the same `stats` for every page.

**Warning sign:** SC#2 fails — heading levels are inconsistent across pages of the SC#1 fixture.

---

## Code Examples

### Example 1: Median + heading-size bucket

```ts
// src/deterministic/doc-stats.ts
import type { RawPage } from "../extract/index.js";

export interface DocStats {
  medianSize: number;
  headingSizes: number[];     // DESC sorted, length capped at 6
  sizeRoundingPt: number;
}

const DEFAULT_HEADING_FACTOR = 1.15;
const DEFAULT_HEADING_MAX_FREQ = 0.15;
const DEFAULT_ROUNDING_PT = 0.5;

export function computeDocStats(
  pages: RawPage[],
  opts: { headingSizeFactor?: number; headingSizeMaxFreq?: number; sizeRoundingPt?: number } = {},
): DocStats {
  const factor = opts.headingSizeFactor ?? DEFAULT_HEADING_FACTOR;
  const maxFreq = opts.headingSizeMaxFreq ?? DEFAULT_HEADING_MAX_FREQ;
  const rounding = opts.sizeRoundingPt ?? DEFAULT_ROUNDING_PT;

  const sizes: number[] = [];
  for (const page of pages) {
    for (const it of page.items) {
      if (it.fontSize > 0) {
        sizes.push(Math.round(it.fontSize / rounding) * rounding);
      }
    }
  }
  if (sizes.length === 0) {
    return { medianSize: 12, headingSizes: [], sizeRoundingPt: rounding };
  }
  sizes.sort((a, b) => a - b);
  const medianSize = sizes[Math.floor(sizes.length / 2)];

  const counts = new Map<number, number>();
  for (const s of sizes) counts.set(s, (counts.get(s) ?? 0) + 1);

  const total = sizes.length;
  const headingSizes = [...counts.entries()]
    .filter(([s, c]) => s > factor * medianSize && c / total < maxFreq)
    .map(([s]) => s)
    .sort((a, b) => b - a);  // DESC

  return { medianSize, headingSizes, sizeRoundingPt: rounding };
}
```

### Example 2: triagePage with overrides

```ts
// src/triage/triage-page.ts
import type { RawPage } from "../extract/index.js";

export interface TriageOptions {
  maxTextItemsForScanned?: number;          // default 5
  minColumnsForLLM?: number;                 // default 2
  puaRatioThreshold?: number;                // default 0.02
  columnGapPctOfPageWidth?: number;          // default 0.10
  rotationSinThreshold?: number;             // default 0.02
  alwaysLLM?: boolean;
  noLLM?: boolean;
}

export interface TriageDecision {
  strategy: "deterministic" | "llm";
  reasons: string[];
  signals: {
    textItemCount: number;
    hasRotatedText: boolean;
    estimatedColumns: number;
    hasTableDrawings: boolean;
    hasImages: boolean;
    puaRatio: number;
  };
}

export function triagePage(rawPage: RawPage, options: TriageOptions = {}): TriageDecision {
  const signals = computeSignals(rawPage, options);

  if (options.alwaysLLM === true) {
    return { strategy: "llm", reasons: ["override:alwaysLLM"], signals };
  }

  const llmReasons: string[] = [];
  if (signals.textItemCount < (options.maxTextItemsForScanned ?? 5)) {
    llmReasons.push(`scanned: ${signals.textItemCount} text items`);
  }
  if (signals.estimatedColumns >= (options.minColumnsForLLM ?? 2)) {
    llmReasons.push(`multi-column: ${signals.estimatedColumns} columns`);
  }
  if (signals.hasTableDrawings) llmReasons.push("table-drawings detected");
  if (signals.hasImages) llmReasons.push("images present");
  if (signals.hasRotatedText) llmReasons.push("rotated text");
  if (signals.puaRatio > (options.puaRatioThreshold ?? 0.02)) {
    llmReasons.push(`pua-garbage: ${(signals.puaRatio * 100).toFixed(1)}%`);
  }

  if (options.noLLM === true) {
    const reasons = ["override:noLLM"];
    if (llmReasons.length > 0) reasons.push(`override:noLLM:warning:${llmReasons.join("; ")}`);
    return { strategy: "deterministic", reasons, signals };
  }

  return {
    strategy: llmReasons.length > 0 ? "llm" : "deterministic",
    reasons: llmReasons,
    signals,
  };
}
```

### Example 3: SC#1 OOXML XPath assertion (reuse Phase 2 pattern)

```ts
// src/pipeline/run-deterministic.test.ts
import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import { runDeterministic } from "./run-deterministic.js";

describe("runDeterministic (SC#1)", () => {
  it("converts clean single-column PDF without LLM, producing expected OOXML structure", async () => {
    const outPath = `${process.cwd()}/.tmp/sc1-out.docx`;
    await fs.mkdir(`${process.cwd()}/.tmp`, { recursive: true });
    await runDeterministic("tests/fixtures/pdf/deterministic-showcase.pdf", outPath);

    const buf = await fs.readFile(outPath);
    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file("word/document.xml")!.async("string");
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
    });
    const tree = parser.parse(docXml);

    // SC#1 structural assertions (mirror Phase 2's discipline):
    // - ≥ 2 distinct heading styles (Heading1 + Heading2)
    // - ≥ 1 ordered list paragraph (w:numPr with the decimal/lowerAlpha/etc. reference)
    // - ≥ 1 unordered list paragraph (w:numPr with the bullet reference)
    // - ≥ 1 paragraph with w:r/w:rPr/w:b (bold run)
    // - ≥ 1 paragraph with w:r/w:rPr/w:i (italic run)
    // - ≥ 1 paragraph with w:pPr/w:jc[@w:val='center'] (center alignment)
    // - ≥ 1 hyperlink (w:hyperlink with r:id pointing to a relationship)
    // Each via XPath-style traversal of the parsed tree.
    expect(/* … */).toBe(true);
  });
});
```

(Full assertion implementation deferred to plan 03-03; the pattern is established in `src/generate/generate.test.ts`.)

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `pdf-parse` for text extraction | `pdfjs.getTextContent()` directly | Years ago — `pdf-parse` unmaintained | We're already on the current approach (Phase 2). |
| Tesseract OCR for scanned pages | Vision LLM (route via triage) | 2024 — vision models matured | Locked decision; v1 non-goal for OCR. |
| Hand-rolled line clustering | Hand-rolled (this is still the SOTA for small layouts) | — | No library SOTA exists for "give me a semantic AST from pdfjs text items"; everyone hand-rolls. |
| pdfjs `OPS.moveTo`/`lineTo` as top-level ops | pdfjs v5 packs into `OPS.constructPath` | pdfjs v5 (2024) | Affects line-segment detection — see Pitfall §7.2. |
| `@google/generative-ai` SDK | `@google/genai` v2 | Google deprecated 2025-11-30 | Irrelevant for Phase 3 (no LLM); listed for global awareness. |

**Deprecated/outdated:**
- pdfjs `getOperatorList()` returning raw `moveTo`/`lineTo` ops at top level — superseded by `constructPath`.
- Engineers searching online for "pdfjs line detection" will find pre-v5 examples that won't work; the Pitfall §7.2 entry exists exactly to prevent this trap.

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `RawTextItem.width` is the horizontal advance (sum of glyph advances) in PDF user-space units. | §3.1, §3.6 | If `width` is something else (e.g., italic-corrected box width), the 0.3× space-insertion and run-merging heuristics degrade gracefully — extra/missing spaces in output. Mitigation: surface as `DeterministicOptions.spaceInsertionFactor`. |
| A2 | `page.getAnnotations({ intent: "display" })` returns Link-subtype annotations with `rect` in the same PDF user-space frame as `TextItem.transform[4,5]`. | §3.7 | If frames differ, hyperlinks land on wrong runs or none. Verify with a fixture that has one easy-to-locate hyperlink. |
| A3 | `RawTextItem.y` is the **baseline** of the visible glyph (not the top), so visible bbox = `[x, y - height, x + width, y]`. | §3.7 | If `y` is the top, hyperlink intersection over-shoots by one line. Verify against the SC#1 fixture's known-location hyperlink. |
| A4 | pdfjs v5 `OPS.constructPath` args index `[3]` (or the corresponding pdfjs-version-specific slot) is the `minMax` bbox `[minX, minY, maxX, maxY]`. | §3.11, Pitfall §7.2 | If the slot differs, line-vs-rect classification fails. Mitigation: verify against `node_modules/pdfjs-dist/legacy/build/pdf.mjs:18025` and pin a small `inspect-pdfjs-ops` spike at plan-execution time. |
| A5 | Italic glyph slant in pdfjs is encoded via the **font** (separate italic font face) NOT via a sheared transform matrix in well-formed PDFs. | §3.13 | If many real PDFs encode italic via matrix shear, the "any item.rotated === true" rule produces false positives. Mitigation: switch to `|sin θ| > 0.02` via extended `RawTextItem.transformB`. |
| A6 | The DOCX numbering bank's 5 abstract numbering definitions render correctly in MS Word desktop AND Word Online with restart-at-1 per list-block when `numbering.instance` differs per block. | Phase 2 carryover, used by §3.3 | Phase 2 already verified this for `decimal` and `bullet` via human UAT (`02-HUMAN-UAT.md`). `lowerAlpha`/`lowerRoman`/`upperRoman` were defined but not human-tested in Word — **flag for Phase 3 UAT**. |
| A7 | A 200-page document with ~500 items/page (100K total items) sorts in < 50ms in Node 22 V8. | §3.2 | Sort is O(N log N) — proven. Falsifiable via a quick microbenchmark; if it ever blows up, switch to bucket-bin counting (counts are bounded by `1/sizeRoundingPt` ≈ 144 buckets for fontSizes in [4, 72]). |

---

## Open Questions (RESOLVED)

1. **AST extension or AST collapse for `listStyle`?**
   - What we know: CONTEXT specifies 5 list styles; current AST has only `ordered: boolean`; Phase 2 RESEARCH explicitly defers to Phase 3 with the recommended extension being an optional `listStyle?` field on `ListBlockSchema`.
   - What's unclear: do we want the LLM branch (Phase 4) to be ABLE to emit `listStyle`? If yes, the field needs to be in the AST. If no, deterministic can collapse to `ordered`.
   - Recommendation: **extend the AST.** Additive, non-breaking, future-proof. Cost: ~5 lines of schema + ~5 lines of `referenceFor` + 1 generator test. Phase 3 should do this.
   - **RESOLVED:** Extend `ListBlockSchema` with optional `listStyle?: 'bullet' | 'decimal' | 'lowerAlpha' | 'lowerRoman' | 'upperRoman'` and rewrite `referenceFor` to consume it (implemented in plan 03-01 Task 1).

2. **Should `runDeterministic` route triage-flagged "llm" pages somewhere?**
   - What we know: CONTEXT locks `runDeterministic` to "compose extract → deterministic → generate end-to-end so SC#1 is provable now". Phase 5 owns full routing.
   - What's unclear: for a page that triage marks `"llm"` but we have no LLM branch yet, does `runDeterministic` (a) build a deterministic page anyway (and let confidence float low), (b) skip the page entirely, or (c) emit an empty `PageContent` with a note?
   - Recommendation: **(a) — build deterministic anyway.** This matches the harness's stated purpose (prove SC#1 on a single-column fixture where no page triages to "llm" in the first place) and gives the deterministic-side confidence floor assertion a real surface to fire against. Test fixtures choose what to send; the SC#1 fixture has zero LLM-routed pages. If a test sends a multi-column page through `runDeterministic`, the confidence floor will throw — which is the right signal.
   - **RESOLVED:** In `runDeterministic`, llm-routed pages emit a placeholder `PageContent { blocks: [], source: 'deterministic', confidence: 0.5, notes: ['llm-routed (deferred to Phase 4)'] }` rather than calling `buildPage`. This keeps the pipeline running so SC#1 (which has zero llm-routed pages) passes end-to-end; Phase 4 replaces the placeholder with real LLM extraction. (Refines recommendation (a) — `buildPage` is not invoked on llm-routed pages, sidestepping the confidence-floor assertion firing on pages we deliberately deferred. Implemented in plan 03-03 Task 2.)

3. **Should the SC#1 fixture be ONE PDF or multiple smaller PDFs?**
   - What we know: one fixture must cover headings (≥2 sizes), paragraphs, ordered list, unordered list, bold/italic runs, L/R/center alignment, and ≥1 hyperlink.
   - What's unclear: a single PDF is simpler but the failure mode of "test fails — which feature broke?" is opaque. Multiple smaller PDFs give better error attribution.
   - Recommendation: **one fixture for the SC#1 OOXML integration test** (proves end-to-end), **PLUS smaller per-feature unit-test fixtures driven directly against deterministic module functions** (e.g., a fixture with only a 2-level heading hierarchy tests `classifyBlock` + `headingLevelFor`, no full pipeline needed). Coverage attribution lives in unit tests; the integration test is one of "does the whole rig work."
   - **RESOLVED:** One SC#1 fixture (`tests/fixtures/pdf/deterministic-showcase.pdf`, multi-page per the SC#2 cross-page consistency fix) drives the integration test in plan 03-03 Task 1; per-feature attribution is covered by the synthetic in-memory `RawPage` unit tests under `src/deterministic/*.test.ts` (plan 03-01 Tasks 2–3). Triage signals are covered by 6 additional `tests/fixtures/pdf/triage/*.pdf` fixtures (plan 03-03 Task 3).

4. **Validation against Phase 2's "byte-equality" source-blindness test.**
   - The Phase 2 generator test asserts identical AST → identical DOCX bytes regardless of `source`. Does Phase 3's `runDeterministic` integration test need to re-prove byte-equality?
   - Recommendation: **no.** Phase 2 already proved it. Phase 3's test just asserts structural correctness of the produced DOCX. The byte-equality property is invariant of who produced the AST.
   - **RESOLVED:** Phase 3 integration test (plan 03-03 Task 2) asserts only structural OOXML XPath properties (`w:val="Heading1"`, `<w:b/>`, `<w:numId`, hyperlink rels, etc.) and does NOT re-prove byte-equality. Phase 2's source-blindness invariant is treated as a standing guarantee.

5. **Logger interface — is Phase 3 the right place to define it?**
   - Phase 5 will own a `RunContext` with a logger field (ORCH-04). Phase 3 only needs to log per-page in `runDeterministic` (an internal harness).
   - Recommendation: **define a minimal `Logger` interface in `src/pipeline/run-deterministic.ts`** with `info(obj, msg?): void` and `child(bindings): Logger` — both satisfied by pino's runtime type. Phase 5 either reuses this interface or replaces it with a richer one. Keep the surface small.
   - **RESOLVED:** Define the minimal `Logger` interface inline in `src/pipeline/run-deterministic.ts` (NOT a shared module). Optional `logger?: Logger` param; pino instances satisfy it structurally; no `pino` import in the pipeline harness. Phase 5 owns promotion to a shared `RunContext.logger`. Implemented in plan 03-03 Task 2.

---

## Environment Availability

> Phase 3 introduces zero new external dependencies (no new tools, no new services, no new runtimes). All required tooling (`vitest`, `tsdown`, `biome`, `pnpm`, `node >= 22.12`) is already installed and verified by Phase 1 + 2. Skipped per the protocol.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | `vitest` ^4.1.x (already installed, Phase 1) |
| Config file | `vitest.config.ts` (project root) |
| Quick run command | `pnpm test -- --run src/deterministic/<file>.test.ts` |
| Full suite command | `pnpm test -- --run` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| DET-01 | `computeDocStats` returns correct median + heading bucket on synthetic `RawPage[]` | unit | `pnpm test -- --run src/deterministic/doc-stats.test.ts` | ❌ Wave 0 |
| DET-02 | Line clustering groups items by y within ½ line height; sorts top-to-bottom, left-to-right | unit | `pnpm test -- --run src/deterministic/cluster-lines.test.ts` | ❌ Wave 0 |
| DET-03 | Space insertion at 0.3× avg char width gap | unit | `pnpm test -- --run src/deterministic/join-line.test.ts` | ❌ Wave 0 |
| DET-04 | Block grouping by font/size/bold + 1.5× line-height threshold; markers force new block | unit | `pnpm test -- --run src/deterministic/group-blocks.test.ts` | ❌ Wave 0 |
| DET-05 | List/heading/paragraph classification + listStyle mapping | unit | `pnpm test -- --run src/deterministic/classify-block.test.ts` | ❌ Wave 0 |
| DET-06 | Run merging preserves bold/italic; consecutive identical formatting merges | unit | `pnpm test -- --run src/deterministic/join-line.test.ts` (shared) | ❌ Wave 0 |
| DET-07 | Alignment detection from margins | unit | `pnpm test -- --run src/deterministic/detect-alignment.test.ts` | ❌ Wave 0 |
| DET-08 | Hyperlink threading via rect intersection | unit | `pnpm test -- --run src/deterministic/thread-hyperlinks.test.ts` | ❌ Wave 0 |
| DET-09 | Confidence starts at 0.95; decrements; throws below floor 0.5 | unit | `pnpm test -- --run src/deterministic/confidence.test.ts` | ❌ Wave 0 |
| TRI-01 | `triagePage` purity — identical input → identical output, no I/O, no side effects | unit (property) | `pnpm test -- --run src/triage/triage-page.test.ts` | ❌ Wave 0 |
| TRI-02 | Each signal computed correctly on synthetic `RawPage` inputs | unit | `pnpm test -- --run src/triage/signals.test.ts` + per-signal files | ❌ Wave 0 |
| TRI-03 | Default thresholds match plan.md; overrides via `TriageOptions` change behavior | unit | `pnpm test -- --run src/triage/triage-page.test.ts` | ❌ Wave 0 |
| TRI-04 | `alwaysLLM: true` forces `strategy === "llm"` even on clean single-column input | unit | `pnpm test -- --run src/triage/triage-page.test.ts` | ❌ Wave 0 |
| TRI-05 | `noLLM: true` forces `"deterministic"`; reasons include `override:noLLM` and warning when signals would have routed to LLM | unit | `pnpm test -- --run src/triage/triage-page.test.ts` | ❌ Wave 0 |
| SC#1 | End-to-end: deterministic-showcase.pdf → DOCX with correct OOXML structure (≥2 heading levels, lists, runs, alignment, hyperlink) | integration | `pnpm test -- --run src/pipeline/run-deterministic.test.ts` | ❌ Wave 0 |
| SC#2 | Doc-wide consistency: heading level for size X is identical on every page of multi-page fixture | integration | (same test as SC#1, on a 2+-page version of the showcase PDF, OR a separate `cross-page-headings.pdf`) | ❌ Wave 0 |
| Triage signal fixtures | Each triage fixture PDF triages to `"llm"` with the expected reason | integration | `pnpm test -- --run src/triage/triage-fixtures.test.ts` | ❌ Wave 0 |

### Sampling Rate

- **Per task commit:** `pnpm test -- --run src/deterministic/` (deterministic plan) OR `pnpm test -- --run src/triage/` (triage plan) — ~ 1–3 seconds.
- **Per wave merge:** `pnpm test -- --run` (full suite, includes Phase 2 tests + new Phase 3 tests + integration).
- **Phase gate:** Full suite green + Biome lint + `pnpm build` (tsdown) green before `/gsd-verify-work`.

### Wave 0 Gaps

- [ ] `tests/fixtures/pdf/deterministic-showcase.pdf` — SC#1 fixture (license-clean synthetic). Generator script: `tests/fixtures/pdf-scripts/make-deterministic-showcase.ts`.
- [ ] `tests/fixtures/pdf/triage/*.pdf` (6 files) — one per triage signal. Generator scripts under `tests/fixtures/pdf-scripts/triage/`.
- [ ] `tests/fixtures/pdf/MANIFEST.md` — extend with entries for all 7 new fixtures (1 SC#1 + 6 triage).
- [ ] All unit + integration test files listed above (~14 new test files).
- [ ] Shared test helper: a `makeRawPage(items: Partial<RawTextItem>[], opts?): RawPage` builder under `src/deterministic/_test-helpers.ts` so unit tests don't need real PDFs.
- [ ] No new framework installs needed — `vitest` + `jszip` + `fast-xml-parser` already present.

### Golden-document discipline

For the SC#1 fixture's expected DOCX content, **do not commit a golden DOCX file** — the byte-equality test already lives in Phase 2 for *generator* determinism. Phase 3's test asserts **structural properties** (XPath-style queries against `word/document.xml`), which:
- Survives docx@9 minor-version updates without churn.
- Documents intent (e.g., "Heading1 with text 'Introduction'").
- Mirrors the precedent set by `src/generate/generate.test.ts`.

---

## Security Domain

> Phase 3 is purely algorithmic over already-extracted in-memory data. No new I/O surface, no new network calls, no auth, no secrets. The only file I/O is `runDeterministic` opening a PDF (path supplied by test) and writing a DOCX (path supplied by test) — both surfaces are already in Phase 2's threat model and Phase 2's typed errors (`PdfEncryptedError`, `PdfOpenError`) cover them.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | no | — |
| V3 Session Management | no | — |
| V4 Access Control | no | — |
| V5 Input Validation | yes (low risk) | Phase 1's Zod schema validates AST emitted by deterministic before it reaches `generateDocx`; Phase 3 modules trust `RawPage` (produced by trusted Phase 2 extract) without re-validation. |
| V6 Cryptography | no | — |

### Known Threat Patterns for the Phase 3 surface

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Malicious PDF with billions of text items causing OOM / DoS | Denial of Service | Out of scope for Phase 3 — Phase 2's extract surface is the boundary that should rate-limit. Phase 3 just iterates `RawPage.items`; if there are 100M items, sort takes long. Memory pressure surfaces as Node OOM. **Not a v1 hardening target** (consumer programs are expected to bound input size at the I/O layer). Document in code comments. |
| Malicious PDF whose annotation `url` field contains `javascript:` or `data:` URLs | Spoofing (link to malicious destination) | `TextRunSchema.href` is `z.url({ protocol: /^https?$/ })` — Zod refuses non-http/https URLs at AST validation time. Phase 3 deterministic must therefore filter `linkAnnotations` to only push HTTPS/HTTP-scheme URLs OR rely on Zod to reject at generator boundary. **Recommendation: filter in extract** (only push annotations where the URL's protocol parses as `https:` or `http:`); fail closed otherwise. |
| Hyperlink rect spanning the entire page → every run gets the same href (privacy / phishing UX) | Spoofing | Acceptable — DOCX rendering shows the link target on hover, so the user can verify. No specific Phase 3 mitigation needed; document as a known behavior. |
| Embedded JavaScript in PDFs | Code Injection | Phase 2 verified pdfjs does NOT execute JS by default (`enableScripting` not passed — see `src/extract/pdfjs-loader.ts:14-16` JSDoc). Phase 3 inherits this. |

**No new attack surface introduced by Phase 3.** Phase 4's LLM branch will be where security review (prompt injection, output validation) actually matters.

---

## Sources

### Primary (HIGH confidence)
- `src/ast/schema.ts` (verbatim — current AST shapes the Phase 3 output must match)
- `src/extract/raw-page.ts` (verbatim — current `RawPage` shape; the only Phase 3 input)
- `src/extract/pdf-handle.ts` (verbatim — lifecycle discipline)
- `src/extract/pdfjs-loader.ts` (verbatim — the one and only pdfjs consumer)
- `src/generate/numbering-bank.ts` (verbatim — confirms all 5 list styles already exist)
- `src/generate/render-block.ts` (verbatim — confirms H1–H6 + 4 alignments already wired)
- `src/generate/docx-builder.ts` (verbatim — confirms `generateDocx(ast)` is the single sink)
- `node_modules/pdfjs-dist/legacy/build/pdf.mjs:18025` — `constructPath(opIdx, op, data, minMax)` packed-path semantics (verified by reading source)
- `node_modules/pdfjs-dist/legacy/build/pdf.mjs:6673,6679` — `OPS.constructPath = 91`, `DrawOPS = { moveTo: 0, lineTo: 1 }`
- `node_modules/pdfjs-dist/legacy/build/pdf.mjs:21909` — `getAnnotations({ intent })` signature
- `plan.md` (project root) — algorithm prescriptions for line clustering, space insertion, heading bucketing, triage thresholds
- `.planning/REQUIREMENTS.md` — DET-01..09, TRI-01..05 verbatim
- `.planning/ROADMAP.md` — Phase 3 success criteria
- `.planning/phases/03-deterministic-backbone-triage/03-CONTEXT.md` — all locked decisions
- `.planning/phases/02-extract-generate-parallel/02-RESEARCH.md` — numbering bank rationale, listStyle deferred to Phase 3
- `.planning/phases/02-extract-generate-parallel/02-REVIEW.md` (WR-04) — line-segment detection deferred to Phase 3
- Unicode 16.0 PUA range definitions: U+E000–U+F8FF, U+F0000–U+FFFFD, U+100000–U+10FFFD

### Secondary (MEDIUM confidence)
- MDN — String iteration / `String.prototype[@@iterator]()` returns codepoints (well-established JS behavior, used in PUA detection)
- pdfjs `getTextContent()` contract — items in PDF user-space, Y-up, baseline-anchored (established via Phase 2 RESEARCH cross-reference + reading `raw-page.ts:88-107`)

### Tertiary (LOW confidence — flagged for validation at execution time)
- The exact bbox slot in `OPS.constructPath` args array (verified at source level; verify again with a runtime spike at plan execution if line-segment detection misbehaves on the table-drawing fixture)
- Italic-encoding convention in real PDFs (font face vs sheared matrix) — calibrate against rotated-text fixture

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new deps; everything reused from Phase 1 + 2.
- Architecture: HIGH — module decomposition follows CONTEXT lock; pure-function discipline is precedented in Phase 2.
- Algorithms (DET-01..09): HIGH — all prescribed verbatim by `plan.md`; only "alignment tolerance %" and "column gap %" are new defaults flagged for Phase 7 recalibration.
- Triage algorithms (TRI-01..05): HIGH — all prescribed verbatim by CONTEXT and `plan.md`.
- pdfjs v5 line-segment detection: MEDIUM — `constructPath` semantics verified in source; bbox slot location is verified but should be smoke-tested at execution time.
- Italic vs rotated-text disambiguation: MEDIUM — v1 default is "any item.rotated → true"; calibrate if false positives surface.
- AST `listStyle` extension recommendation: HIGH — Phase 2 RESEARCH explicitly defers this decision to Phase 3; CONTEXT requires the 5-style mapping; extension is the only non-lossy path.

**Research date:** 2026-05-12
**Valid until:** ~2026-06-12 (30 days — stable surface; pdfjs minor releases unlikely to change v5 operator codes)

---

## RESEARCH COMPLETE
