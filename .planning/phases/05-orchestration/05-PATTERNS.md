# Phase 5: Orchestration — Pattern Map

**Mapped:** 2026-05-13
**Files analyzed:** 11 (8 created/modified in `src/`, plus 3 test files)
**Analogs found:** 11 / 11

This map names the closest existing analog for each new/modified Phase 5 file, with concrete code excerpts (file path + line numbers) to copy from. The planner should reference these inline in each task's "Action" / "Pattern" section.

---

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/convert.ts` (new) | pipeline orchestrator (public entry) | request-response (async file → file) | `src/pipeline/run-deterministic.ts` | **exact** (the harness Phase 5 absorbs) |
| `src/convert/options.ts` (new) | options bag + Zod schema + defaults + merge | transform (input → validated parsed options) | `src/triage/options.ts` + `src/deterministic/options.ts` (defaults pattern); `src/llm/schema.ts` (Zod usage) | role-match |
| `src/convert/page-range.ts` (new) | utility + typed-error | transform (string → number[]) | `src/extract/errors.ts` (typed-error pattern); `src/triage/pua.ts` (small pure helper) | role-match |
| `src/convert/run-context.ts` (new) | per-call carrier interface | n/a (passive carrier) | `src/pipeline/run-deterministic.ts` (`Logger` interface, lines 31-34) | role-match |
| `src/convert/pipeline.ts` (optional helper split) | per-page LLM unit | request-response + concurrency | `src/pipeline/run-deterministic.ts` body + `src/llm/provider-anthropic.ts::convertPage` | role-match |
| `src/index.ts` (modified) | public barrel | re-export only | `src/index.ts` itself (existing barrel) — append-only edit | exact |
| `src/llm/provider-anthropic.ts` (modified — widen `convertPage` signature) | LLM call (type widening) | request-response | existing `convertPage` (lines 53-78) — same body, widened `model` param | exact (self-edit) |
| `src/deterministic/doc-stats.ts` (modified — add `computeDocStatsFromFontSizes`) | pure stats helper | transform | existing `computeDocStats` (lines 36-75) — extract its inner loop | exact (self-edit) |
| `src/pipeline/run-deterministic.ts` (delete) | n/a — removed | n/a | n/a | n/a |
| `src/convert/page-range.test.ts` (new) | unit test | n/a | `src/triage/triage-page.test.ts`, `src/validate/tokenize.test.ts` | role-match |
| `src/convert/options.test.ts` (new) | unit test | n/a | `src/llm/schema.test.ts` (Zod parse + reject) | role-match |
| `src/convert/convert.test.ts` (new) | integration test (vi.mock LLM) | n/a | `src/llm/provider-anthropic.test.ts` (vi.mock pattern, lines 1-50); `src/pipeline/run-deterministic.test.ts` (PDF fixture + tmpdir, lines 17-50) | exact |

---

## Pattern Assignments

### `src/convert.ts` (new) — pipeline orchestrator

**Analog:** `src/pipeline/run-deterministic.ts` (entire file is the template)

**Module header / doc comment pattern** (run-deterministic.ts:1-18):
```ts
// Internal end-to-end pipeline harness for Phase 3.
//
// Composes the four module surfaces — extract, triage, deterministic, generate —
// into a single function that reads a PDF and writes a DOCX. **Not exported
// from src/index.ts**: Phase 3 CONTEXT decision locks this as internal-only;
// ...
//
// Lifecycle invariants (PATTERNS.md "Lifecycle discipline"):
//   - openPdf wrapped in try/finally with handle.close() in the top-level finally.
//   - getRawPage already cleans up the underlying pdfjs PDFPageProxy.
//   - computeDocStats called ONCE per document — heading-level mapping is
//     consistent across pages (SC#2 invariant).
```
Phase 5 keeps the same docblock contract; flip "Not exported" → "Exported from src/index.ts as the public entry."

**Imports pattern** (run-deterministic.ts:20-26):
```ts
import { writeFile } from "node:fs/promises";
import type { DocumentAST, PageContent } from "../ast/index.js";
import { buildPage, computeDocStats, type DeterministicOptions } from "../deterministic/index.js";
import type { RawPage } from "../extract/index.js";
import { openPdf } from "../extract/index.js";
import { generateDocx } from "../generate/index.js";
import { type TriageOptions, triagePage } from "../triage/index.js";
```
Phase 5 adds: `import pLimit from "p-limit";`, `import { convertPage, createAnthropicChatModel } from "./llm/index.js";`, `import { validatePage } from "./validate/index.js";`, `import { parseConvertOptions } from "./convert/options.js";`, etc. Note `.js` extensions on all internal imports — repository-wide convention (NodeNext ESM).

**Top-level try/finally lifecycle pattern** (run-deterministic.ts:49-110):
```ts
export async function runDeterministic(
  pdfPath: string,
  outPath: string,
  opts: RunDeterministicOptions = {},
): Promise<void> {
  const handle = await openPdf(pdfPath);
  try {
    // ... materialize pages, compute stats, build PageContents, generate DOCX ...
    const metadata = await handle.extractDocumentMetadata();
    const ast: DocumentAST = { pages, metadata };
    const buf = await generateDocx(ast);
    await writeFile(outPath, buf);
  } finally {
    await handle.close();
  }
}
```
**Copy this exact lifecycle skeleton for `convert()`.** Wrap the entire orchestration body in `try` with `await handle.close()` in `finally`. ORCH-04 (no globals) is satisfied by `convert()` holding all state in locals + closures over `RunContext`.

**Per-page logger pattern** (run-deterministic.ts:67-90) — keep verbatim; the structural `Logger` interface is reused, no `pino` introduced:
```ts
opts.logger?.info(
  {
    page: rp.pageNumber,
    strategy: decision.strategy,
    reasons: decision.reasons,
    signals: decision.signals,
  },
  "triage",
);
// ...
opts.logger?.info({ page: rp.pageNumber, confidence: pc.confidence }, "deterministic");
```
Phase 5 adds analogous log lines for `"llm"`, `"validate"`, `"retry"`.

**doc-stats invariant comment** (run-deterministic.ts:63-65) — preserve verbatim in `convert.ts`:
```ts
// SC#2 invariant: compute doc-wide font stats ONCE so a given font size
// maps to a stable heading level across every page.
```

**Source-blind generator call** (run-deterministic.ts:104-107):
```ts
const metadata = await handle.extractDocumentMetadata();
const ast: DocumentAST = { pages, metadata };
const buf = await generateDocx(ast);
await writeFile(outPath, buf);
```
Identical in `convert.ts`. `generateDocx` iterates `ast.pages` in **array order** (RESEARCH.md Pattern 7 — verified in `src/generate/docx-builder.ts:33-46`), so sparse-array-fill with the `pages.map((_, i) => ...)` index gives correct output ordering for `--pages 5,1-3`.

---

### `src/convert/options.ts` (new) — Zod schema + defaults + merge

**Analog (defaults pattern):** `src/triage/options.ts` (entire file) + `src/deterministic/options.ts`

**Defaults-as-const pattern** (triage/options.ts:34-42):
```ts
export const TRIAGE_DEFAULTS = {
  maxTextItemsForScanned: 5,
  minColumnsForLLM: 2,
  columnGapPctOfPageWidth: 0.1,
  puaRatioThreshold: 0.02,
  rotationSinThreshold: 0.02,
  tableDrawingsMinHorizontal: 3,
  tableDrawingsMinVertical: 2,
} as const satisfies Required<Omit<TriageOptions, "alwaysLLM" | "noLLM">>;
```
And (deterministic/options.ts:19-31):
```ts
export const DETERMINISTIC_DEFAULTS = {
  headingSizeFactor: 1.15,
  // ...
} as const satisfies Required<DeterministicOptions>;
```
**Copy `as const satisfies Required<...>` pattern for `CONVERT_DEFAULTS`.** This locks defaults to the exact shape and surfaces drift at compile time. Compose by spreading: `triage: { ...TRIAGE_DEFAULTS }`, `deterministic: { ...DETERMINISTIC_DEFAULTS }` — already-exported.

**Options interface pattern** (triage/options.ts:8-32) — every field `?:` optional with single-line JSDoc:
```ts
export interface TriageOptions {
  /** Pages with strictly fewer text items than this route to LLM (scanned). Default 5. */
  maxTextItemsForScanned?: number;
  // ...
  /** Override: force every page to "llm". */
  alwaysLLM?: boolean;
}
```
**Copy this shape** for `ConvertOptions`. Field nesting (`triage`, `deterministic`, `validate`, `llm`) matches CONTEXT.md §"`ConvertOptions` shape".

**Zod schema pattern** — analog: `src/llm/schema.ts` (the project's only existing Zod usage). Use:
- `z.object({ ... }).optional()` at every level (RESEARCH Pattern 6).
- `z.custom<BaseChatModel>(...)` for the structural `chatModel` field (cannot Zod-validate a class instance; use a duck-type predicate).
- Build `JSONSchema` later via `z.toJSONSchema(...)` only if needed — NOT needed for `ConvertOptions` (no LLM-side surface).

**Validate defaults inline:** `validate-page.ts:35-39` declares `VALIDATE_DEFAULTS` **module-private** (not exported). Phase 5 must either (a) export it from `src/validate/index.ts` or (b) re-declare it in `convert/options.ts`. Recommendation: re-declare (b) to keep `src/validate/` untouched.

**The hand-rolled merge** (Pattern 6 in RESEARCH.md, ~15 lines) — no library import; spread-merge each nested bag against the typed default.

---

### `src/convert/page-range.ts` (new) — parser + typed error

**Analog (typed-error class):** `src/extract/errors.ts` (lines 8-22)

**Typed-error pattern** (extract/errors.ts:8-14):
```ts
export class PdfEncryptedError extends Error {
  readonly code = "pdf_encrypted" as const;
  constructor(message?: string, options?: { cause?: unknown }) {
    super(message ?? "PDF is password-protected", options);
    this.name = "PdfEncryptedError";
  }
}
```
**Copy this exact shape** for `InvalidPageRangeError`. Use a snake_case `code` literal (`"invalid_page_range"`) for consistency with `pdf_encrypted` / `pdf_open_failed`. Note: RESEARCH.md Pattern 5 used `"PDF_TO_DOCX_INVALID_PAGE_RANGE"` — defer to the existing project convention (`snake_case`), not the researcher's draft string.

**Pure-helper pattern:** mirror `src/triage/pua.ts` — single exported function, no side effects, no module-level mutable state.

---

### `src/convert/run-context.ts` (new) — `RunContext` interface

**Analog:** `src/pipeline/run-deterministic.ts:31-34` (`Logger` interface)

**Structural-interface pattern** (run-deterministic.ts:31-34):
```ts
export interface Logger {
  info(obj: object, msg?: string): void;
  child(bindings: object): Logger;
}
```
**Phase 5 must re-export this same `Logger` from `src/convert/run-context.ts`** (or import it from `src/pipeline/` before deleting that directory — research recommends deleting `run-deterministic.ts` but the `Logger` interface should migrate to `src/convert/run-context.ts` so the delete is clean).

**`RunContext` shape** (per RESEARCH Pattern 4):
```ts
export interface RunContext {
  readonly logger?: Logger;
  readonly signal?: AbortSignal;
  readonly options: ParsedOptions;
}
```
Plain `readonly` fields — no class. Banning module-scope mutable state is the discipline; the type is just a carrier.

---

### `src/llm/provider-anthropic.ts` (modified) — widen `convertPage`

**Self-edit; current code at lines 53-78:**

Current signature (line 53):
```ts
export async function convertPage(
  model: ChatAnthropic,
  input: { pngBuffer: Buffer; pageNumber: number },
): Promise<PageContent> {
```

Widen to:
```ts
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";

export async function convertPage(
  model: BaseChatModel,
  input: { pngBuffer: Buffer; pageNumber: number },
  config?: { signal?: AbortSignal },
): Promise<PageContent> {
  const bound = model.bindTools([SUBMIT_PAGE_TOOL], { tool_choice: "submit_page" });
  // ...
  const ai = await bound.invoke(
    [new SystemMessage(SYSTEM_PROMPT), message],
    config?.signal ? { signal: config.signal } : undefined,
  );
  // ... rest unchanged
}
```
This is a **type widening + optional `signal` plumb** only — the runtime body for the tool_calls extraction and Zod parse is preserved (lines 60-77). Phase 4's tests at `src/llm/provider-anthropic.test.ts:1-50` continue to pass (they pass an instance via the mock that already responds to `bindTools` / `invoke`).

---

### `src/deterministic/doc-stats.ts` (modified) — add `computeDocStatsFromFontSizes`

**Self-edit; current code at lines 36-75.**

**Extract pattern:** The inner loop of `computeDocStats` (lines 44-49):
```ts
const sizes: number[] = [];
for (const page of pages) {
  for (const it of page.items as ReadonlyArray<RawTextItem>) {
    if (isFiniteFontSize(it.fontSize)) sizes.push(it.fontSize);
  }
}
```
becomes a thin wrapper that calls the new sibling:
```ts
export function computeDocStatsFromFontSizes(
  perPageFontSizes: ReadonlyArray<ReadonlyArray<number>>,
  opts: DeterministicOptions = {},
): DocStats {
  const sizes: number[] = [];
  for (const page of perPageFontSizes) for (const s of page) if (isFiniteFontSize(s)) sizes.push(s);
  // ... rest of original body from line 50 onward, unchanged
}

export function computeDocStats(pages: ReadonlyArray<RawPage>, opts: DeterministicOptions = {}): DocStats {
  const perPage = pages.map((p) =>
    (p.items as ReadonlyArray<RawTextItem>).map((it) => it.fontSize),
  );
  return computeDocStatsFromFontSizes(perPage, opts);
}
```
Export the new function from `src/deterministic/index.ts`. Existing callers (`run-deterministic.ts`, deterministic tests) remain bit-compatible.

---

### `src/index.ts` (modified) — public barrel

**Current state (src/index.ts:1-9):**
```ts
export * from "./ast/index.js";
export * from "./extract/index.js";
export * from "./generate/index.js";
```

**Append-only edit per CONTEXT.md §"Public exports":**
```ts
export { convert } from "./convert.js";
export type { ConvertOptions, RunReport } from "./convert.js";
export type { TriageDecision } from "./triage/index.js";
```
**Do NOT** `export *` from `triage`, `llm`, or `validate` — those remain internal (Phase 4 lock; CONTEXT line 85 explicit).

---

### `src/convert/convert.test.ts` (new) — integration test

**Analog A (vi.mock LLM pattern):** `src/llm/provider-anthropic.test.ts:1-50`

**vi.mock + module-level fake constructor** (provider-anthropic.test.ts:1-24):
```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockInvoke = vi.fn();
const mockBindTools = vi.fn();
const ChatAnthropicCtor = vi.fn();

vi.mock("@langchain/anthropic", () => {
  class FakeChatAnthropic {
    _cfg: unknown;
    constructor(cfg: unknown) {
      this._cfg = cfg;
      ChatAnthropicCtor(cfg);
    }
    bindTools(...args: unknown[]) {
      mockBindTools(...args);
      return { invoke: mockInvoke };
    }
    invoke(...args: unknown[]) {
      return mockInvoke(...args);
    }
  }
  return { ChatAnthropic: FakeChatAnthropic };
});

import { convertPage, createAnthropicChatModel } from "./provider-anthropic.js";
```
**Copy this exact mock skeleton** for `convert.test.ts`. The `mockInvoke.mockResolvedValueOnce(...)` pattern at lines 34-42 is how the test forces specific tool-call responses per page — essential for the "retry-on-validation-failure fires exactly once" assertion (ORCH-03).

**beforeEach reset pattern** (provider-anthropic.test.ts:30-42) — copy verbatim, adjusted for `mockInvoke.mockResolvedValueOnce` per-page sequencing.

**Analog B (PDF fixture + tmpdir):** `src/pipeline/run-deterministic.test.ts:17-50`

**Fixture + tmpdir pattern** (run-deterministic.test.ts:17-46):
```ts
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// ...
const FIXTURE = path.resolve(
  import.meta.dirname,
  "../../tests/fixtures/pdf/deterministic-showcase.pdf",
);
let work: string;
let out: string;
beforeAll(() => {
  work = mkdtempSync(path.join(tmpdir(), "p2d-"));
  out = path.join(work, "out.docx");
});
afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});
```
**Copy this fixture setup verbatim.** Reuse the same `deterministic-showcase.pdf` fixture for the `noLLM: true` integration test — proves SC#1 end-to-end without an API key. No new fixture required (RESEARCH.md A5).

---

## Shared Patterns

### Lifecycle discipline (openPdf + try/finally)

**Source:** `src/pipeline/run-deterministic.ts:54-110` and `src/extract/pdf-handle.ts:28-44`

**Apply to:** `src/convert.ts`

**Excerpt** (pdf-handle.ts:28-44 — the per-page version that informs why outer try/finally is sufficient):
```ts
async getRawPage(n: number): Promise<RawPage> {
  const page = await this.pdfDocument.getPage(n);
  try {
    return await extractRawPage(page, n);
  } finally {
    page.cleanup();
  }
}
async renderPage(n: number, dpi = 200): Promise<Buffer> {
  const page = await this.pdfDocument.getPage(n);
  try {
    return await rasterizePage(this.pdfDocument, page, dpi);
  } finally {
    page.cleanup();
  }
}
```
**Key invariant:** `getRawPage`/`renderPage` already wrap pdfjs page cleanup. `convert()` only needs the outer `try { ... } finally { await handle.close(); }` per run-deterministic.ts:54-110. No additional per-page try/finally in the orchestrator body.

### Typed-error class (snake_case `code` literal)

**Source:** `src/extract/errors.ts` (the only existing typed-error file)

**Apply to:** `src/convert/page-range.ts` (`InvalidPageRangeError`)

**Excerpt** (extract/errors.ts:8-22):
```ts
export class PdfEncryptedError extends Error {
  readonly code = "pdf_encrypted" as const;
  constructor(message?: string, options?: { cause?: unknown }) {
    super(message ?? "PDF is password-protected", options);
    this.name = "PdfEncryptedError";
  }
}
export class PdfOpenError extends Error {
  readonly code = "pdf_open_failed" as const;
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PdfOpenError";
  }
}
```
Follow the same `readonly code = "..." as const` + `this.name = "..."` + `options?.cause` discriminator shape. Code string: `"invalid_page_range"`.

### Defaults-as-const + `satisfies Required<...>`

**Source:** `src/triage/options.ts:34-42`; `src/deterministic/options.ts:19-31`

**Apply to:** `src/convert/options.ts` (`CONVERT_DEFAULTS`)

Project-wide pattern — every options bag in the codebase uses `as const satisfies Required<Omit<X, "...overrideFlags...">>`. Copy literally.

### Structural `Logger` interface (no pino dep)

**Source:** `src/pipeline/run-deterministic.ts:31-34`

**Apply to:** `src/convert/run-context.ts` (re-export) and every logging site in `convert.ts`

**Excerpt:**
```ts
export interface Logger {
  info(obj: object, msg?: string): void;
  child(bindings: object): Logger;
}
```
**Migration note:** when `run-deterministic.ts` is deleted (RESEARCH §"Plan Decomposition" task 9), the `Logger` interface must move first — to `src/convert/run-context.ts` — and every existing consumer re-imports. Single source of truth; no duplication.

### Internal-barrel discipline (no public re-export of `llm`/`validate`)

**Source:** `src/llm/index.ts:1-16` (the existing "INTERNAL" docblock); `src/triage/index.ts:1-7`

**Apply to:** `src/index.ts` edit — must NOT add `export * from "./llm/index.js"` or `export * from "./validate/index.js"`. CONTEXT.md line 85 explicit.

### Internal-import file extensions (`.js`)

**Source:** every existing file (e.g., run-deterministic.ts:21-26; llm/provider-anthropic.ts:19-24)

**Apply to:** all new files. NodeNext ESM requires explicit `.js` on relative imports of TS source.

---

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| (none) | — | — | Every Phase 5 file has at least a role-match analog in existing `src/`. |

The closest "novel" surface is the `p-limit` wiring inside `convert.ts` itself — no existing project file uses bounded async concurrency. Pattern source for this is `RESEARCH.md` Pattern 2 (synthesized from p-limit README + existing `convertPage` signature). The planner should lift Pattern 2 verbatim into the relevant task; no codebase analog exists.

Similarly, `AbortSignal` plumbing (RESEARCH Pattern 8) has no existing analog — net-new for the project.

---

## Metadata

**Analog search scope:**
- `src/pipeline/` (the harness Phase 5 absorbs/replaces)
- `src/llm/` (provider, schema, system-prompt — the LLM branch Phase 5 wires in)
- `src/validate/` (validator Phase 5 calls)
- `src/triage/`, `src/deterministic/` (existing options-bag patterns)
- `src/extract/` (typed errors, lifecycle discipline)
- `src/index.ts` (public barrel)

**Files scanned:** ~20 (representative of all module surfaces Phase 5 touches)

**Pattern extraction date:** 2026-05-13

---

## PATTERN MAPPING COMPLETE

**Phase:** 05 - orchestration
**Files classified:** 11 (8 src files: 4 new, 3 modified, 1 deleted; 3 test files new)
**Analogs found:** 11 / 11

### Coverage
- Files with exact analog: 5 (`convert.ts`, `index.ts` edit, `provider-anthropic.ts` self-edit, `doc-stats.ts` self-edit, `convert.test.ts`)
- Files with role-match analog: 6
- Files with no analog: 0

### Key Patterns Identified
- All orchestration follows the `openPdf` → `try { ... } finally { handle.close() }` lifecycle from `run-deterministic.ts:54-110`; per-page pdfjs cleanup is already inside `handle.getRawPage`/`renderPage`.
- Every options bag in the repo uses `as const satisfies Required<Omit<X, ...>>` — `CONVERT_DEFAULTS` follows the same shape; nested bags spread the existing exported `TRIAGE_DEFAULTS` / `DETERMINISTIC_DEFAULTS`.
- Typed errors use `readonly code = "snake_case" as const` + overridden `this.name` + `options?.cause` (extract/errors.ts) — `InvalidPageRangeError` copies this exactly.
- Structural `Logger` interface (run-deterministic.ts:31-34) is the project's logging contract — no `pino` runtime dep is added in Phase 5.
- `vi.mock('@langchain/anthropic')` with a `FakeChatAnthropic` class exposing `bindTools` → `{ invoke: mockInvoke }` (provider-anthropic.test.ts:1-24) is the canonical LLM-test pattern; `convert.test.ts` reuses it for forced retry-on-validation-failure assertions.
- Internal barrels (`src/llm/index.ts`, `src/triage/index.ts`, `src/validate/index.ts`) stay internal — `src/index.ts` only adds `convert`, `ConvertOptions`, `RunReport`, `TriageDecision`.

### File Created
`/Users/niraj/Desktop/Projects/pdf-to-docx/.planning/phases/05-orchestration/05-PATTERNS.md`

### Ready for Planning
Pattern mapping complete. The planner can now reference analog file paths + line numbers in each task's Action/Pattern section of `05-01-PLAN.md`.
