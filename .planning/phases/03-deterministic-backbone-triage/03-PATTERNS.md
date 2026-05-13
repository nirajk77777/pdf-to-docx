# Phase 3: Deterministic Backbone + Triage — Pattern Map

**Mapped:** 2026-05-12
**Files analyzed:** ~35 new/modified (see classification table)
**Analogs found:** 30 / 35 strong (Phase 2 surface is the dominant template); 5 have no in-tree analog and lean on RESEARCH.md sketches.

---

## File Classification

### Wave 1 — `src/deterministic/` (Plan 03-01)

| New file | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/deterministic/index.ts` | module barrel | re-export | `src/extract/index.ts` | exact |
| `src/deterministic/options.ts` | config (local bag) | data-only | `src/generate/numbering-bank.ts` (constants block, lines 18–24) | role-match |
| `src/deterministic/doc-stats.ts` | utility (pure) | transform (RawPage[] → DocStats) | `src/extract/raw-page.ts` `inferFontFlags` (lines 65–79) — pure helper precedent | role-match |
| `src/deterministic/cluster-lines.ts` | utility (pure) | transform (RawTextItem[] → Line[]) | (no in-tree analog — use RESEARCH §3.1 sketch) | none |
| `src/deterministic/join-line.ts` | utility (pure) | transform (Line → TextRun[]) | (no in-tree analog) | none |
| `src/deterministic/group-blocks.ts` | utility (pure) | transform (Line[] → BlockGroup[]) | (no in-tree analog) | none |
| `src/deterministic/classify-block.ts` | utility (pure) | transform (BlockGroup + DocStats → Block) | `src/generate/render-block.ts` (discriminated dispatch, lines 82–110) | role-match (dispatch shape) |
| `src/deterministic/detect-alignment.ts` | utility (pure) | transform (BlockGroup + pageWidth → Alignment?) | (no in-tree analog) | none |
| `src/deterministic/thread-hyperlinks.ts` | utility (pure-ish; mutates runs in place) | transform (Block[] + linkAnnotations → mutated runs) | (no in-tree analog) | none |
| `src/deterministic/confidence.ts` | utility (pure) | transform (signals + opCount → number) | (no in-tree analog) | none |
| `src/deterministic/build-page.ts` | orchestrator (pure) | transform (RawPage + DocStats + TriageDecision → PageContent) | `src/generate/render-block.ts` `renderBlock` (lines 82–110) — composes sub-renderers | role-match |
| `src/deterministic/*.test.ts` | unit test | pure-function | `src/ast/schema.test.ts` (zod parse-based unit tests) | exact |

### Wave 1 — `src/triage/` (Plan 03-02)

| New file | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/triage/index.ts` | module barrel | re-export | `src/extract/index.ts` | exact |
| `src/triage/options.ts` | config (local bag) | data-only | `src/generate/numbering-bank.ts` lines 18–24 | role-match |
| `src/triage/signals.ts` | utility (pure) | transform (RawPage → signals) | `src/extract/raw-page.ts` `extractRawPage` (lines 81–137) — scans items+ops once, returns plain record | role-match (loop shape) |
| `src/triage/columns.ts` | utility (pure) | transform | (no in-tree analog) | none |
| `src/triage/pua.ts` | utility (pure) | transform (string → ratio) | (no in-tree analog) | none |
| `src/triage/table-drawings.ts` | utility (pure) | transform (DrawingOp[] → boolean) | (no in-tree analog) | none |
| `src/triage/rotation.ts` | utility (pure) | transform | `src/extract/raw-page.ts` line 106 (`rotated: b !== 0 \|\| c !== 0`) | exact (the rule already exists) |
| `src/triage/triage-page.ts` | orchestrator (pure) | transform (RawPage + opts → TriageDecision) | `src/generate/render-block.ts` `renderBlock` (lines 82–110) — flat dispatch with override-first precedence | role-match |
| `src/triage/*.test.ts` | unit test | pure-function | `src/ast/schema.test.ts` | exact |

### Wave 2 — pipeline + e2e wiring (Plan 03-03)

| New file | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/pipeline/run-deterministic.ts` | pipeline orchestrator | async file I/O + transform | `src/extract/pdf-handle.ts` `PdfHandle` lifecycle (lines 28–35, 94–99) — `try/finally` around `close()` | role-match (orchestration with lifecycle) |
| `src/pipeline/run-deterministic.test.ts` | integration test | file I/O + OOXML XPath | `src/generate/generate.test.ts` (lines 12–119) — `jszip` + `inspectDocx` raw-XML XPath assertions | exact |
| `tests/fixtures/pdf-scripts/make-deterministic-showcase.ts` | fixture generator | file I/O | `tests/fixtures/pdf-scripts/make-clean-single-column.ts` | exact |
| `tests/fixtures/pdf-scripts/triage/make-*.ts` (×6) | fixture generators | file I/O | `tests/fixtures/pdf-scripts/make-clean-single-column.ts` | exact (each varies the body) |
| `tests/fixtures/pdf/deterministic-showcase.pdf` | binary fixture | committed binary | `tests/fixtures/pdf/clean-single-column.pdf` | exact |
| `tests/fixtures/pdf/triage/*.pdf` (×6) | binary fixtures | committed binaries | `tests/fixtures/pdf/clean-single-column.pdf` | exact |
| `tests/fixtures/pdf/MANIFEST.md` | provenance docs | doc-only edit | itself — extend the existing table | n/a (edit) |

### Modified files (cross-cutting AST + generator + extract surface)

| Modified file | Role | What changes | Analog for the change |
|---|---|---|---|
| `src/ast/schema.ts` | AST schema | ADD optional `listStyle` field to `ListBlockSchema` | itself, lines 41–50 (`ListBlockSchema` and `ListItemSchema`) |
| `src/ast/types.ts` | AST types | no edit needed — `z.infer` picks up new field | itself, lines 22–37 |
| `src/ast/schema.test.ts` | AST tests | ADD parse/reject cases for `listStyle` | itself, lines 37–43 (existing ordered-list parse test) |
| `src/extract/raw-page.ts` | extract surface | ADD `pageWidth/pageHeight/linkAnnotations` to `RawPage`; widen `DrawingOp` union with `"line"` | itself, lines 27–42 |
| `src/extract/extract.test.ts` | extract tests | ADD assertions on new fields | itself, lines 30–46 |
| `src/generate/numbering-bank.ts` | generator | rewrite `referenceFor(ordered)` → `referenceFor(style: ListStyle)` | itself, lines 115–117 |
| `src/generate/render-block.ts` | generator | `renderList` consumes `block.listStyle` (with `ordered`-based fallback) | itself, lines 67–80 |

---

## Pattern Assignments

### `src/deterministic/index.ts` (barrel, re-export)

**Analog:** `src/extract/index.ts` (3 lines, exhaustive re-exports)

**Excerpt to copy verbatim (`src/extract/index.ts:1-3`):**
```ts
export { PdfEncryptedError, PdfOpenError } from "./errors.js";
export { openPdf, PdfHandle } from "./pdf-handle.js";
export type { DrawingOp, RawPage, RawTextItem } from "./raw-page.js";
```

Apply to Phase 3 as:
```ts
export { computeDocStats } from "./doc-stats.js";
export { buildPage } from "./build-page.js";
export type { DeterministicOptions } from "./options.js";
export type { DocStats } from "./doc-stats.js";
```

**Key rules from analog:**
- One re-export per line, alphabetized within a category, `.js` extension (NodeNext ESM).
- Mix `export { X }` (values) and `export type { Y }` (types-only) — Phase 2 already enforces this.
- **Internal-only:** do NOT touch `src/index.ts`. The phase-level CONTEXT decision is locked.

---

### `src/deterministic/options.ts` (local config bag)

**Analog:** `src/generate/numbering-bank.ts:18-24` (constants block — frozen literal + `as const` discipline)

**Excerpt (`src/generate/numbering-bank.ts:18-24`):**
```ts
export const NUMBERING_REFERENCES = {
  bullet: "p2d-bullet",
  decimal: "p2d-decimal",
  lowerAlpha: "p2d-lower-alpha",
  lowerRoman: "p2d-lower-roman",
  upperRoman: "p2d-upper-roman",
} as const;
```

**Pattern to apply:** plain TS `interface DeterministicOptions { ... }` for shape, paired with a `const DETERMINISTIC_DEFAULTS = { ... } as const satisfies DeterministicOptions`. Defaults from `plan.md` (heading-size factor 1.15, heading-size rarity 0.15, confidence floor 0.5, per-signal decrement 0.10).

**Anti-pattern (RESEARCH §"Anti-Patterns to Avoid"):** never read defaults from a module-scoped mutable variable. Defaults are `as const` literals; consumers spread them.

---

### `src/deterministic/doc-stats.ts` (pure transform — DET-01)

**Analog:** `src/extract/raw-page.ts:65-79` (pure helper precedent — `inferFontFlags` takes data + returns plain object, no I/O, no state)

**Excerpt (`src/extract/raw-page.ts:65-79`):**
```ts
function inferFontFlags(
  fontName: string,
  styles: Record<string, PdfStyleLike | undefined> | undefined,
): { bold: boolean; italic: boolean } {
  const family =
    typeof styles?.[fontName]?.fontFamily === "string"
      ? (styles[fontName]?.fontFamily as string).toLowerCase()
      : "";
  const lowerName = fontName.toLowerCase();
  const haystack = `${family} ${lowerName}`;
  return {
    bold: /bold|heavy|black/.test(haystack),
    italic: /italic|oblique/.test(haystack),
  };
}
```

**Patterns to copy:**
- Pure function: explicit inputs, plain-object return, no module-scope mutation.
- Compile module-scope regex/constants ONCE (not per call).
- TypeScript-strict guards on `unknown` inputs (`typeof v === "number" && Number.isFinite(v)`).

**Algorithm (from RESEARCH §3.2):** two-pass exact median (sufficient for 200-page docs per RESEARCH); bucket sizes where `size > 1.15× median AND frequency < 0.15 of items`; sort descending; cap to 6.

---

### `src/deterministic/build-page.ts` (orchestrator, pure — DET-02..09 composed)

**Analog:** `src/generate/render-block.ts:82-110` `renderBlock` — composes sub-renderers via a flat switch; receives an `allocator` argument (a per-document state object) and never reads module state.

**Excerpt (`src/generate/render-block.ts:82-110`):**
```ts
export function renderBlock(
  block: Block,
  allocator: NumberingInstanceAllocator,
): (DocxParagraph | DocxTable)[] {
  switch (block.type) {
    case "heading":
      return [renderHeading(block)];
    case "paragraph":
      return [renderParagraph(block)];
    case "list":
      return renderList(block, allocator);
    // ... exhaustive cases ...
    default:
      return assertNever(block);
  }
}
```

**Patterns to copy:**
- **Stats object passed explicitly** (mirror `allocator`): `buildPage(rawPage, stats, triage, opts) → PageContent`.
- Exhaustiveness via `assertNever` from `src/ast/index.ts` (line 38–40 in `types.ts` — `assertNever` is exported).
- Sub-functions take their inputs explicitly; no closures over module state.

**Concrete signature (RESEARCH Pattern 1):**
```ts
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
  return { pageNumber: rawPage.pageNumber, blocks, source: "deterministic", confidence };
}
```

---

### `src/deterministic/classify-block.ts` (DET-05 dispatch)

**Analog:** `src/generate/render-block.ts:82-110` (discriminated dispatch — the closest dispatch-shape precedent).

**Pattern to copy:** flat function with an early-return chain (`if (isUnorderedMarker(...)) return { type: "list", ordered: false, listStyle: "bullet", ... }`, etc.). Compile marker regexes ONCE at module scope (RESEARCH §"Anti-Patterns": "String-matching marker patterns inline" — forbidden).

**Cross-reference:** `src/ast/schema.ts:20-32` (HeadingBlock with levels 1–6) and `src/ast/schema.ts:46-50` (ListBlockSchema — about to gain `listStyle`).

---

### `src/triage/triage-page.ts` (TRI-01..05 orchestrator)

**Analog:** `src/generate/render-block.ts:82-110` for the dispatch shape; `src/extract/raw-page.ts:81-137` for the "scan items + ops once, return plain record" pattern.

**Excerpt — override precedence (RESEARCH §3.9, applied):**
```ts
export function triagePage(rawPage: RawPage, opts: TriageOptions = TRIAGE_DEFAULTS): TriageDecision {
  // Override-first: alwaysLLM and noLLM short-circuit before signal computation.
  if (opts.alwaysLLM) {
    return { strategy: "llm", reasons: ["override:alwaysLLM"], signals: computeSignals(rawPage, opts) };
  }
  const signals = computeSignals(rawPage, opts);
  if (opts.noLLM) {
    const reasons = ["override:noLLM"];
    if (wouldOtherwiseRouteToLLM(signals, opts)) reasons.push("warning:forced-deterministic-with-llm-signals");
    return { strategy: "deterministic", reasons, signals };
  }
  // ... standard signal routing ...
}
```

**Patterns to copy:**
- **Override branches before signal computation** (TRI-04/05) — except `noLLM`'s warning needs signals; compute once.
- `reasons[]` is part of return; never logged side-effect from inside `triagePage`.
- **`computeSignals`** stays in `signals.ts`; `triage-page.ts` only routes.

---

### `src/triage/signals.ts` (TRI-02 — single-pass aggregator)

**Analog:** `src/extract/raw-page.ts:81-137` `extractRawPage` — single function that scans `textContent.items`, scans `opList.fnArray/argsArray`, and returns a plain record. Phase 3 mirrors this shape for signal computation over an already-extracted `RawPage`.

**Excerpt to mirror (`src/extract/raw-page.ts:117-129`):**
```ts
const drawingOps: DrawingOp[] = [];
for (let i = 0; i < fns.length; i++) {
  if (fns[i] === OPS.rectangle) {
    const a = args[i];
    if (Array.isArray(a) && a.length >= 4) {
      // ... build DrawingOp ...
    }
  }
}
const hasImages =
  fns.includes(OPS.paintImageXObject) ||
  fns.includes(OPS.paintInlineImageXObject) ||
  fns.includes(OPS.paintImageMaskXObject);
```

**Patterns to copy:**
- Single pass over `rawPage.items`, single pass over `rawPage.drawingOps`. Aggregate into a `signals` record.
- **MUST NOT import `pdfjs-dist`** — RESEARCH §"Anti-Patterns": "Calling pdfjs from `src/deterministic/` or `src/triage/` violates the one-pdfjs-consumer rule." All input is `RawPage`.

---

### `src/triage/rotation.ts` (TRI-02 — rotation signal)

**Analog:** `src/extract/raw-page.ts:106` — the rule `rotated: b !== 0 || c !== 0` already exists on `RawTextItem.rotated`. Phase 3 only needs to aggregate `items.some(it => it.rotated)` or apply a finer `|sin θ|` threshold per RESEARCH §3.13.

**Excerpt:** the per-item flag is already populated in Phase 2.

---

### `src/pipeline/run-deterministic.ts` (lifecycle orchestrator)

**Analog A — lifecycle:** `src/extract/pdf-handle.ts:28-99` (`getRawPage` + `close()`)
**Analog B — composition:** `src/generate/index.ts` (1-line re-export — for the barrel concern)

**Excerpt (`src/extract/pdf-handle.ts:28-35, 94-99`):**
```ts
async getRawPage(n: number): Promise<RawPage> {
  const page = await this.pdfDocument.getPage(n);
  try {
    return await extractRawPage(page, n);
  } finally {
    page.cleanup();           // page-level cleanup
  }
}

async close(): Promise<void> {
  if (this.#closed) return;
  this.#closed = true;
  await this.pdfDocument.destroy();  // document-level destroy, idempotent
}
```

**Patterns to copy verbatim:**
- `runDeterministic` opens via `openPdf`, iterates pages, calls `await handle.close()` in a top-level `finally`.
- Per-page cleanup is already handled inside `getRawPage` — DO NOT call `page.cleanup()` from the pipeline.
- `handle.close()` is idempotent (the `#closed` guard) — safe to call from `finally` even if open failed.

**Concrete signature (RESEARCH Pattern 3):**
```ts
export async function runDeterministic(
  pdfPath: string,
  outPath: string,
  opts: DeterministicOptions & { triage?: TriageOptions; logger?: Logger } = {},
): Promise<void> {
  const handle = await openPdf(pdfPath);
  try {
    // ... extract → docStats → buildPage → generateDocx → writeFile ...
  } finally {
    await handle.close();
  }
}
```

**Logger pattern (CONTEXT "Claude's Discretion" — accept logger arg, do not import pino):**
```ts
interface Logger {
  info(obj: object, msg?: string): void;
  child(bindings: object): Logger;
}
```
Both `pino` and `pino-pretty` instances satisfy this shape structurally. Keeps the pipeline pure-ish and testable.

---

### `src/pipeline/run-deterministic.test.ts` (SC#1 integration test)

**Analog:** `src/generate/generate.test.ts:12-119` — full OOXML XPath assertion pattern. **Reuse `tests/helpers/docx-inspect.ts` verbatim.**

**Excerpt (`src/generate/generate.test.ts:22-30`):**
```ts
describe("GEN-02 heading blocks map to Heading1..6 pStyle", () => {
  it("emits Heading1 and Heading2 styles for goldenHeading", async () => {
    const buf = await generateDocx(goldenHeading);
    const insp = await inspectDocx(buf);
    expect(insp.raw.docXml).toMatch(/w:val="Heading1"/);
    expect(insp.raw.docXml).toMatch(/w:val="Heading2"/);
  });
});
```

**Excerpt — hyperlink assertion through rels (`generate.test.ts:108-119`):**
```ts
describe("GEN-08 hyperlinks emit w:hyperlink with resolvable r:id", () => {
  it("rels contains a hyperlink target matching the href", async () => {
    const buf = await generateDocx(goldenFull);
    const insp = await inspectDocx(buf);
    const m = insp.raw.docXml.match(/<w:hyperlink[^>]*\sr:id="([^"]+)"/);
    expect(m).not.toBeNull();
    const rid = (m as RegExpMatchArray)[1];
    const relRe = new RegExp(`Id="${rid}"[^>]*Target="https://example\\.com"`);
    expect(insp.raw.relsXml).toMatch(relRe);
  });
});
```

**Patterns to copy verbatim for the SC#1 test:**
- Read PDF fixture → call `runDeterministic(fixturePath, tmpOut)` → read the produced DOCX with `inspectDocx`.
- Substring-regex against `insp.raw.docXml` (raw XML) for: `w:val="Heading1"`, `w:val="Heading2"`, `w:val="left|center|right"`, `<w:hyperlink ... r:id=`, `<w:numId`, bold/italic runs (`<w:b/>`, `<w:i/>`).
- Match the existing GEN-* naming: `SC1-01 ...`, `SC1-02 ...` etc.

**Path setup precedent (`src/extract/extract.test.ts:1-7`):**
```ts
import path from "node:path";
import { describe, expect, it } from "vitest";
const FIXTURE_DIR = path.resolve(import.meta.dirname, "../../tests/fixtures/pdf");
const CLEAN = path.join(FIXTURE_DIR, "clean-single-column.pdf");
```

---

### `tests/fixtures/pdf-scripts/make-deterministic-showcase.ts` and triage `make-*.ts`

**Analog:** `tests/fixtures/pdf-scripts/make-clean-single-column.ts:1-40+` (verbatim header + deterministic-metadata + epoch-pinned dates).

**Excerpt (`make-clean-single-column.ts:13-30`):**
```ts
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";

async function main(): Promise<void> {
  const doc = await PDFDocument.create();
  doc.setTitle("Clean Single Column Fixture");
  // ... deterministic metadata ...
  const epoch = new Date("2026-01-01T00:00:00Z");
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);
  // ...
}
```

**Patterns to copy verbatim:**
- `pdf-lib` (already a dev dep — used by all existing fixture scripts).
- **Pinned epoch** for byte-stability — required by Phase 2's normalized-DOCX discipline; carries through.
- Run via `pnpm tsx tests/fixtures/pdf-scripts/<script>.ts`.
- Add a one-line entry per file to `tests/fixtures/pdf/MANIFEST.md` (see provenance discipline in MANIFEST.md:8 header).

**Showcase requirements (CONTEXT.md):** headings (≥2 distinct sizes), paragraphs, ordered list, unordered list, bold/italic runs, L/R/center alignment, ≥1 hyperlink. Use `pdf-lib`'s `page.drawText` with `link` annotation support (or `page.drawLink`).

---

### `tests/fixtures/pdf/MANIFEST.md` (extend table)

**Analog:** itself, MANIFEST.md:8-11 — extend the existing markdown table; do not restructure.

**Excerpt:**
```
| File | Origin | License | Tests Requirement | Provenance (one line) |
| ---- | ------ | ------- | ----------------- | --------------------- |
| clean-single-column.pdf | synthetic (...) | MIT (project-internal) | EXT-01..05 | ... |
```

Add rows for `deterministic-showcase.pdf` (SC#1), `triage/scanned-zero-text.pdf` (TRI-02), etc.

---

### `src/ast/schema.ts` (extend `ListBlockSchema`)

**Analog:** itself, `src/ast/schema.ts:41-50`.

**Excerpt (current):**
```ts
export const ListBlockSchema = z.object({
  type: z.literal("list"),
  ordered: z.boolean(),
  items: z.array(ListItemSchema),
});
```

**Pattern for change (additive, optional, preserves all Phase 2 tests):**
```ts
export const ListStyleSchema = z.enum([
  "bullet",
  "decimal",
  "lowerAlpha",
  "lowerRoman",
  "upperRoman",
]);

export const ListBlockSchema = z.object({
  type: z.literal("list"),
  ordered: z.boolean(),
  listStyle: ListStyleSchema.optional(),
  items: z.array(ListItemSchema),
});
```

**Pattern source:** mirror the `AlignmentSchema` enum on line 3 (`z.enum([...])` plus a typed export). Re-export the `ListStyle` type from `src/ast/types.ts` by adding `export type ListStyle = z.infer<typeof ListStyleSchema>;` next to existing infers (lines 21–37).

**Constraint:** `listStyle` is OPTIONAL — every Phase 2 `goldenLists` AST (`tests/fixtures/ast/golden-lists.ts:11-46`) must continue to parse. Add new test cases to `schema.test.ts` for both presence and absence.

**Naming alignment:** the values match `NUMBERING_REFERENCES` keys exactly (`bullet/decimal/lowerAlpha/lowerRoman/upperRoman`) — `referenceFor(style)` becomes a 1:1 lookup.

---

### `src/extract/raw-page.ts` (extend `RawPage` and `DrawingOp`)

**Analog:** itself, lines 27–42.

**Excerpt (current):**
```ts
export interface DrawingOp {
  kind: "rect";
  x0: number; y0: number; x1: number; y1: number;
}
export interface RawPage {
  pageNumber: number;
  items: RawTextItem[];
  drawingOps: DrawingOp[];
  hasImages: boolean;
}
```

**Pattern for change:**
```ts
export type DrawingOp =
  | { kind: "rect"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "line"; x0: number; y0: number; x1: number; y1: number };

export interface LinkAnnotation {
  x0: number; y0: number; x1: number; y1: number;
  url: string;
}

export interface RawPage {
  pageNumber: number;
  items: RawTextItem[];
  drawingOps: DrawingOp[];
  hasImages: boolean;
  pageWidth: number;
  pageHeight: number;
  linkAnnotations: LinkAnnotation[];
}
```

**Pattern source for the union widening:** none in-tree — RESEARCH §"Extract surface gap" + §"Line-segment detection gap" + Pitfall §2 (use `OPS.constructPath` with `minMax` bbox aspect ratio).

**Pattern source for viewport/annotations population:** RESEARCH §3.7 — `page.getViewport({ scale: 1 }).width/height` + `page.getAnnotations({ intent: "display" })` filtered to `subtype === "Link"` with a string `url`. Both APIs are accessed through the existing pdfjs import (`import { OPS, type PDFPageProxy } from "./pdfjs-loader.js";` — line 12) — **NO new import** beyond the type.

**Re-export:** add `LinkAnnotation` to `src/extract/index.ts` next to `DrawingOp/RawPage/RawTextItem` (line 3 pattern).

---

### `src/generate/numbering-bank.ts` (rewrite `referenceFor`)

**Analog:** itself, lines 115–117.

**Excerpt (current):**
```ts
export function referenceFor(ordered: boolean): string {
  return ordered ? NUMBERING_REFERENCES.decimal : NUMBERING_REFERENCES.bullet;
}
```

**Pattern for change:**
```ts
import type { ListStyle } from "../ast/index.js";

export function referenceFor(input: { ordered: boolean; listStyle?: ListStyle }): string {
  if (input.listStyle !== undefined) return NUMBERING_REFERENCES[input.listStyle];
  return input.ordered ? NUMBERING_REFERENCES.decimal : NUMBERING_REFERENCES.bullet;
}
```

**Backward compatibility:** all Phase 2 callers pass `block` (a `ListBlock`) which now structurally satisfies the new param. The fallback preserves Phase 2 behavior when `listStyle` is absent. Update the single call site at `render-block.ts:68`:

**Excerpt to update (`src/generate/render-block.ts:67-80`):**
```ts
function renderList(block: ListBlock, allocator: NumberingInstanceAllocator): DocxParagraph[] {
  const reference = referenceFor(block.ordered);   // <-- change to: referenceFor(block)
  // ...
}
```

---

## Shared Patterns

### Pure-function discipline (applies to ALL `src/deterministic/*` and `src/triage/*` files)

**Source:** `src/extract/raw-page.ts:56-79` (`num`, `readTransform`, `inferFontFlags` — three module-private pure helpers, each with explicit inputs and plain-data outputs).

**Rules to enforce in every Phase 3 module:**
1. No `import "pdfjs-dist"` in `src/deterministic/` or `src/triage/`. The only pdfjs consumer is `src/extract/pdfjs-loader.ts` (CLAUDE.md constraint, also RESEARCH §"Anti-Patterns").
2. No module-scope mutable state. Options are passed as function args; defaults are `as const` literals.
3. No `console.*` or direct `pino` import. Accept an optional `logger` parameter where logging is needed (only the pipeline harness needs this).
4. Compile regexes ONCE at module scope (precedent: `src/extract/raw-page.ts:76-77`).
5. Guard `unknown` inputs with `typeof v === "number" && Number.isFinite(v)` (precedent: `raw-page.ts:56-58`).

### Discriminated-union exhaustiveness

**Source:** `src/generate/render-block.ts:107-109` + `src/ast/types.ts` `assertNever` export.

**Apply to:** `classify-block.ts` (when the classifier returns a `Block` union member), any switch on `Block["type"]` or `TriageDecision["strategy"]`.

```ts
import { assertNever } from "../ast/index.js";
// ...
default:
  return assertNever(value);
```

### Test-file conventions

**Source:** `src/extract/extract.test.ts:1-7` + `src/ast/schema.test.ts:1-3` + `src/generate/generate.test.ts:1-9`.

**Rules:**
- Vitest only: `import { describe, expect, it } from "vitest";`
- Co-located: `*.test.ts` lives next to the module under test (`src/triage/triage-page.test.ts` sits beside `triage-page.ts`).
- Fixtures via `path.resolve(import.meta.dirname, "../../tests/fixtures/...")`.
- For DOCX output assertions: `import { inspectDocx } from "../../tests/helpers/docx-inspect.js";` then regex-match `insp.raw.docXml | numXml | relsXml`.
- For PDF fixture-based tests: open via `openPdf(...)` → `try { ... } finally { await pdf.close(); }`.

### Lifecycle discipline (applies to `src/pipeline/run-deterministic.ts`)

**Source:** `src/extract/pdf-handle.ts:28-35, 94-99` + `src/extract/extract.test.ts:13-20` (test-side pattern).

```ts
const pdf = await openPdf(CLEAN);
try {
  // ... work ...
} finally {
  await pdf.close();
}
```

**Cross-cutting:** every consumer of `openPdf` MUST wrap in `try/finally` with `await handle.close()`. `close()` is idempotent (`#closed` guard, line 95).

### Module barrel discipline

**Source:** `src/extract/index.ts:1-3` and `src/generate/index.ts:1`.

- Re-exports separate values from types (`export { X }` vs `export type { Y }`).
- One line per export (rounding).
- Always `.js` extension (NodeNext ESM).
- Internal-only modules (`deterministic`, `triage`, `pipeline`) do NOT get added to `src/index.ts` — Phase 5 owns that.

### Typed-error pattern (only if needed; deterministic+triage are pure)

**Source:** `src/extract/errors.ts:1-22`.

```ts
export class XError extends Error {
  readonly code = "x_code" as const;
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "XError";
  }
}
```

Phase 3 is unlikely to surface new errors (deterministic + triage are pure over already-extracted `RawPage`). Use this pattern only if extending `src/extract/raw-page.ts` for `linkAnnotations` introduces a new failure mode (it should not — `getAnnotations()` failure can be soft-treated as empty array).

---

## No Analog Found

Files / sub-algorithms with no close in-tree match — planner should reference RESEARCH.md sections:

| File | Role | Why no analog | RESEARCH reference |
|---|---|---|---|
| `src/deterministic/cluster-lines.ts` | y-band clustering of `RawTextItem[]` into lines | First text-layout algorithm in the repo | §3.1 + Pitfall 1 (Y-up) |
| `src/deterministic/join-line.ts` | space-insertion + run-merging | First run-construction algorithm | §3.1 + §3.5 |
| `src/deterministic/group-blocks.ts` | vertical-gap + style block grouping | First block-grouping algorithm | §3.1 + DET-04 |
| `src/deterministic/detect-alignment.ts` | left/right/center heuristic from margins | First alignment-detection algorithm | §3.6 + DET-07 |
| `src/deterministic/thread-hyperlinks.ts` | rect intersection of annotations vs item bboxes | First annotation-bbox-intersect | §3.7 + Pitfall 1 (Y-up) |
| `src/deterministic/confidence.ts` | bucket decrements from `0.95` floor `0.5` | First confidence algorithm | §3.8 + DET-09 |
| `src/triage/columns.ts` | x-center histogram + largest-gap rule | First column-estimation algorithm | §3.10 |
| `src/triage/pua.ts` | Unicode PUA range scan | First codepoint-range scan | §3.12 + Pitfall 7 (surrogate pairs) |
| `src/triage/table-drawings.ts` | line-segment clustering for ≥3H+≥2V rule | First line-cluster algorithm | §3.11 + Pitfall 2 |

For each of these the planner should: (a) cite RESEARCH.md §-number in the PLAN action, (b) require unit-test coverage with at least one positive and one negative fixture, (c) flag the threshold as configurable on the options bag (TRI-03).

---

## Metadata

- **Analog search scope:** `src/ast/`, `src/extract/`, `src/generate/`, `src/smoke.test.ts`, `tests/fixtures/`, `tests/helpers/`.
- **Files scanned:** 22 source files + 5 ast golden fixtures + 3 PDF-fixture-generator scripts + 1 docx-inspect helper.
- **Pattern extraction date:** 2026-05-12.

## PATTERN MAPPING COMPLETE
