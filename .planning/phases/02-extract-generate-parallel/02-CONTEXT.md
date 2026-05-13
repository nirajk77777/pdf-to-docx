# Phase 2 Context — Extract + Generate (parallel)

**Phase:** 02 — Extract + Generate (parallel)
**Date:** 2026-05-12
**Status:** Context captured; ready for research + planning

---

## Domain

Phase 2 delivers two independent, parallelizable modules and the publish scaffold that proves both reach consumers cleanly:

- **`extract/`** — the *only* pdfjs-dist consumer in the codebase. Opens a PDF (legacy build path, custom `@napi-rs/canvas` `CanvasFactory`), exposes per-page structured layout (`RawPage` text items + drawing operators + `hasImages`), on-demand 200 DPI PNG rasterization, raw text for validation, document metadata, and resource-lifecycle discipline (`page.cleanup()` / `pdfDocument.destroy()`).
- **`generate/`** — a source-blind AST → DOCX renderer. Walks `DocumentAST.pages[].blocks[]` and emits `docx` library primitives. Never branches on `PageContent.source`. Honors a single shared abstract numbering bank for all ordered/unordered list styles.
- **publish-scaffold** — dual ESM+CJS via tsdown, `exports` map correct under `publint` + `@arethetypeswrong/cli`, install-matrix proves the tarball works in CJS, ESM, and Next.js consumer projects.

This phase establishes API contracts that Phase 3 (deterministic backbone) and Phase 4 (LLM branch) both build on top of, and ships the first public-API surface of the package.

---

## Locked Decisions

### Plan decomposition

- **Three plans** under `.planning/phases/02-extract-generate-parallel/`:
  - `02-01-extract-PLAN.md` — `src/extract/` (pdfjs-dist v5 legacy + @napi-rs/canvas + raw text + metadata + lifecycle + typed errors)
  - `02-02-generate-PLAN.md` — `src/generate/` (AST walk + shared numbering bank + DOCX OOXML output)
  - `02-03-publish-scaffold-PLAN.md` — install-matrix fixtures + CI workflow + the single `src/index.ts` rewrite that re-exports both extract and generate barrels
- `02-01` and `02-02` are **logically independent** (no source-file overlap in `src/extract/` vs `src/generate/`) and were originally specified as "truly in parallel."

**Wave sequencing addendum (revision 1):**
Although `src/extract/` and `src/generate/` do not share source files, both Wave-1 plans add runtime dependencies to `package.json` and update `pnpm-lock.yaml`. To eliminate any lockfile race and to keep `src/index.ts` mutations single-writer, the operational sequencing is:

- **Wave 1:** `02-01` (no deps) — installs `pdfjs-dist`, `@napi-rs/canvas`, devDep `pdf-lib`; does NOT touch `src/index.ts`.
- **Wave 2:** `02-02` (`depends_on: ["02-01"]`) — installs `docx`, devDeps `fast-xml-parser`, `jszip`; does NOT touch `src/index.ts`.
- **Wave 3:** `02-03` (`depends_on: ["02-01", "02-02"]`) — owns the sole `src/index.ts` rewrite, appending both `export * from "./extract/index.js";` and `export * from "./generate/index.js";` after the existing AST barrel in a single commit. Then builds the install-matrix and CI workflow.

This preserves the spirit of the locked decision (no logical dependency between extract and generate) while removing the operational hazards. Phase still ships in three waves with deterministic ordering.

### `extract/` design

- **pdfjs-dist v5 import path:** `pdfjs-dist/legacy/build/pdf.mjs` (the only Node-safe entry; the main entry assumes a browser DOM).
- **Worker mode:** **disabled** (`disableWorker: true` on `getDocument(...)`). Synchronous-ish path. Avoids worker-bundling complexity in the dual ESM+CJS publish and the Next.js install-matrix fixture. Perf hit on huge PDFs is acceptable for v1 because LLM round-trips dominate runtime anyway; worker can be revisited later if it becomes measurable.
- **CanvasFactory:** custom `NodeCanvasFactory` backed by `@napi-rs/canvas` — `create(width, height) → { canvas, context }`, `reset(canvas, w, h)`, `destroy(canvas)`. Passed to `getDocument({ canvasFactory })`.
- **Image data scope:** Phase 2 exposes only the `hasImages: boolean` flag on `RawPage`. **No `getPageImages(n)` API in Phase 2.** Image-byte extraction is deferred — deterministic backbone (Phase 3) and LLM branch (Phase 4) own whether/how to fetch image bytes when they interpret page content. Keeps Phase 2 extract surface minimal and the dependency graph clean.
- **Public API surface:** `openPdf` is exported from `src/index.ts` (via the 02-03 single-writer rewrite) as part of the public package API starting Phase 2 (same time as `generateDocx`).

### `generate/` design

- **Shared abstract numbering bank — list styles shipped in v1:**
  1. **Bullet** (unordered)
  2. **Decimal** (1, 2, 3) — ordered default
  3. **Lower-alpha** (a, b, c)
  4. **Lower-roman** (i, ii, iii)
  5. **Upper-roman** (I, II, III)

  All five are defined **once** as abstract numbering definitions at `Document` construction. Each list style has exactly **one** concrete numbering instance reused by every list of that style in the document — the discipline that prevents the "Word renumbers everything" bug that plagues naive `docx` generators. Verified in MS Word desktop **and** Word Online (manual check on release tags; CI verification via OOXML XPath assertions — see below).

- **Equations:** `TextRun.equation === true` rendered as plain-text LaTeX inside a monospace `TextRun` (font: `Consolas`, fallback `Courier New`). No OMML. (Confirms plan.md and PROJECT.md non-goal.)

- **Source-blindness:** the generator never branches on `PageContent.source`. Enforced by a unit test that runs the same hand-built AST through `generateDocx` twice with `source` mutated between `"deterministic"` and `"llm"` and asserts the output byte-streams are identical.

### DOCX verification strategy

- **CI verification:** unzip the DOCX (it's a zip), parse `word/document.xml` + `word/numbering.xml` + `word/_rels/document.xml.rels`, and run XPath/structural assertions. Targets: heading styles correctly applied, list items reference the right `numId`/`ilvl`, table grid + col/row span attributes correct, hyperlink `r:id` resolves through `.rels`, page breaks emitted as `<w:br w:type="page"/>`, document properties (`docProps/core.xml`) populated.
- **Manual verification:** "opens in Word desktop AND Word Online" is exercised by hand on every release tag (release checklist item), **not** in CI. CI does **not** run LibreOffice, MS Office, or any Office engine.
- **Round-trip tools (mammoth, etc.) not used** — coverage gaps (e.g., mammoth ignores numbering nuances) make them unsuitable as the primary check.

### Typed errors from `extract/`

- **Pattern:** custom `Error` subclasses with a discriminating `.code` literal field. Throw, not return.
  ```ts
  export class PdfEncryptedError extends Error {
    readonly code = "pdf_encrypted" as const;
    constructor(message?: string) { super(message ?? "PDF is password-protected"); this.name = "PdfEncryptedError"; }
  }
  ```
- **Initial classes in Phase 2:**
  - `PdfEncryptedError` (code `pdf_encrypted`) — EXT-07
  - `PdfOpenError` (code `pdf_open_failed`) — generic open/parse failure (wraps pdfjs error)
- Same pattern will scale to LLM provider errors in Phase 4 (`rate_limit`/`auth`/`timeout`/`invalid_tool_input`).

### Test fixtures (PDFs)

- **License-clean real samples committed now**, not synthetic-only. Sources permitted in `tests/fixtures/pdf/`:
  - US-government public-domain PDFs (e.g., NIST, GAO, CDC)
  - arXiv papers under CC-BY (license recorded per-file)
  - Project Gutenberg (CC0)
  - Synthetic-generated PDFs (committed if useful for deterministic edge cases — e.g., encrypted, rotated, multi-column)
- **`tests/fixtures/pdf/MANIFEST.md`** mandatory: each PDF lists origin URL, license, what it tests, and a one-line provenance. Phase 7's full corpus is the *expansion* of this discipline; Phase 2 starts it now to avoid retrofitting later.
- Encrypted PDF fixture: synthetic (generated with a known password) so EXT-07 has a deterministic test input.
- Memory stress fixture: a programmatically-generated 200-page PDF (script committed; PDF gitignored or LFS) — see memory stress section.

### Test fixtures (DOCX / hand-built ASTs)

- Hand-built `DocumentAST` fixtures live in `tests/fixtures/ast/*.ts` as plain TypeScript modules (re-using the Zod-derived types from `src/ast/`).
- Image fixtures for generate: one tiny committed PNG in `tests/fixtures/img/` referenced by image-block fixtures (inline bytes via `fs.readFileSync` in the fixture builder).

### Install matrix (DIST-04)

- **Approach:** `pnpm pack` produces a tarball, then three fixture apps under `tests/install-matrix/` consume it:
  - `tests/install-matrix/cjs/` — `package.json` `"type": "commonjs"`, smoke script `require('pdf-to-docx')` and calls `generateDocx` on a minimal AST.
  - `tests/install-matrix/esm/` — `"type": "module"`, smoke script `import { generateDocx, openPdf } from 'pdf-to-docx'`; ALSO contains an `index.ts` consumer-side TypeScript file exercised by `tsc --noEmit` to prove published `.d.ts` resolves under bundler/NodeNext.
  - `tests/install-matrix/nextjs/` — minimal Next.js app importing `generateDocx` from a route handler; `next build` must succeed.
- Wired into CI as a separate job that depends on the build step. Tarball produced once, installed into each fixture app via `npm install <tarball>` (use `npm`, not `pnpm`, in the fixtures to mirror what most consumers do).
- `publint` and `@arethetypeswrong/cli` are kept as **additional** belt-and-suspenders checks in `prepublishOnly`, not a replacement for the fixture apps.

### Memory stress test (SC#2)

- **Phase 2 scope:** ship the stress test as a runnable script — `pnpm test:mem` — that:
  1. Generates (or reads from a gitignored cache) a 200-page synthetic PDF.
  2. Runs the full `openPdf → iterate pages → page.cleanup() → pdfDocument.destroy()` cycle 5 times, recording `process.memoryUsage().rss` between iterations.
  3. **Asserts** the spread (max − min) is within **20%** of the median (`expect(spreadPct).toBeLessThanOrEqual(20)`). The harness itself MUST be capable of failing.
- **CI behavior in Phase 2:** the workflow step that runs `pnpm test:mem` is wrapped in `continue-on-error: true` so a single flaky RSS run does not block a PR while the discipline beds in. Logs and numbers are uploaded as an artifact regardless.
- Phase 7 removes the `continue-on-error` wrapper and promotes the same script to a **release-blocker** (matches the QUAL plan).
- Rationale: keep the local harness binding (so developers see failures immediately) while letting CI stay green during the calibration window.

---

## Code Context (from Phase 1)

- `src/ast/` — frozen. `Block`, `TextRun`, `PageContent`, `DocumentAST` exported. Zod schema is single source of truth; types derived via `z.infer`. `assertNever` exhaustiveness check is in place — adding a new block variant **must** continue to fire a compile-time exhaustiveness error.
- `src/index.ts` — currently exports AST types only. Phase 2 adds `openPdf`, `generateDocx`, and the public error classes via a single rewrite in `02-03` (single-writer to avoid Wave-1 merge conflicts).
- `package.json` — already has `"type": "module"`, `engines.node >=22.12`, dual `exports` map with `import`/`require` conditions pointing at `dist/index.js` / `dist/index.cjs`. `tsdown` is the build tool (config already in place from Phase 1). The dual-publish *config* exists; the dual-publish *consumer-verified proof* is Phase 2's job.
- `tsconfig.test.json` — exists for type-checking tests (added during Phase 1 review fixes). Use it for fixtures.
- Biome + vitest + CI matrix (ubuntu/macos/windows × Node 22/24) all green from Phase 1. New tests must keep this green.
- License: MIT. No AI co-author trailers in commits (project-wide rule from CLAUDE.md).

---

## Canonical References (MANDATORY reading for downstream agents)

- `.planning/ROADMAP.md` — phase boundaries, requirements per phase, success criteria
- `.planning/REQUIREMENTS.md` — `EXT-01..07`, `GEN-01..11`, `API-06`, `DIST-04` (the requirements this phase delivers against)
- `.planning/PROJECT.md` — core value (faithfulness), constraints, non-goals
- `plan.md` (project root) — original technical plan; especially the pdfjs-dist legacy-build pattern, the `NodeCanvasFactory` sketch, and the shared-numbering-bank discipline
- `CLAUDE.md` (project root) — full technology stack with versions and rationale (pdfjs-dist `^5.7.284`, `@napi-rs/canvas` `^1.0.0`, `docx` `^9.6.1`, etc.) and the **"What NOT to Use"** list
- `src/ast/` (current state) — the contract that `extract/` produces something compatible with (`RawPage` → eventually `PageContent`) and `generate/` consumes (`DocumentAST`)
- `.planning/phases/01-foundations-ast-options-context-ci/01-VERIFICATION.md` — confirmation that Phase 1 must-haves are met (16/16)

External docs the researcher should pull in:
- pdfjs-dist v5 README + the `mozilla/pdf.js` discussion on the Node legacy build (`https://github.com/mozilla/pdf.js/discussions/18300`) — verified in CLAUDE.md
- `@napi-rs/canvas` README — `CanvasFactory` integration pattern
- `docx` (dolanmiu) — `Document`, `Paragraph`, `Table`, `ImageRun`, `ExternalHyperlink`, abstract vs concrete numbering
- OOXML quick reference for the XPath assertions (Microsoft `[MS-DOCX]` is overkill; `ecma-376` Part 1 §17 is the source of truth — researcher to summarize the minimal subset needed)

---

## Deferred Ideas (out of scope for Phase 2)

- **Image-byte extraction API (`getPageImages(n)`)** — deferred. Phase 3 / Phase 4 will fetch image bytes when they own page interpretation, or this expands into its own surface in a later phase.
- **OMML equation support** — explicit project-wide non-goal for v1; equations stay as plain-text LaTeX in monospace runs.
- **pdfjs worker enabled with bundled worker file** — revisit if perf measurements show it matters (likely Phase 5 / Phase 7).
- **Headless LibreOffice / MS Office CI verification** — not run in CI; manual Word-desktop + Word-Online check stays on the release checklist.
- **Browser build** — explicit v1 non-goal (Node-only).
- **Promoting the memory stress test to a release-blocker** — Phase 7.

---

## Open Questions for the Researcher

(These are research questions, not user-decision questions — flagged so the researcher knows where to dig.)

1. Exact `NodeCanvasFactory` shape for pdfjs-dist v5 (the API for `CanvasFactory` shifted from earlier majors). Confirm the `create` / `reset` / `destroy` signatures against v5.7.x source.
2. Does `disableWorker: true` work cleanly with the v5 legacy build, or do we still need to set `GlobalWorkerOptions.workerSrc` to a stub? Verify against current source.
3. Minimal OOXML XPath set needed to assert: heading styles, list item `numId`/`ilvl`, table `gridSpan`/`vMerge`, hyperlink relationship, page break, image inline drawing.
4. `docx@^9.6.1` API surface for the shared-numbering-bank pattern — specifically how to declare 5 abstract numbering definitions and reuse one concrete instance per style. Provide a minimal working example.
5. How `tsdown` emits a Next.js-consumable build (server-component compatibility, no top-level await issues, `pdfjs-dist` server-only marker if needed).
6. Best 200-page synthetic-PDF generator approach (likely a small script using `pdf-lib` *for fixture generation only* — `pdf-lib` is on the "don't use for parsing" list but is fine as a dev-only fixture writer; researcher to confirm or propose alternative).

---

## Success Criteria (verbatim from ROADMAP.md)

1. Opening a real PDF via `openPdf(path)` yields per-page `RawPage` with text items (position + font + style), drawing operators, `hasImages`, plus on-demand 200 DPI PNG rasterization — using pdfjs-dist v5's legacy build path with a custom `@napi-rs/canvas` `CanvasFactory`.
2. Encrypted PDFs surface a typed error (not silent zero pages); a 5-iteration RSS stress test on a 200-page PDF shows memory within 20% across runs (cleanup discipline verified).
3. Given a hand-built `DocumentAST` fixture, `generateDocx(ast, out)` produces a DOCX that opens in Microsoft Word desktop **and** Word Online with headings, paragraphs, three+ ordered lists, tables (with col/row span), images, hyperlinks, page breaks, and document metadata rendering correctly — verified via the single-shared-numbering-bank discipline.
4. The generator never branches on `PageContent.source` — identical AST inputs produce identical DOCX output regardless of which pipeline created the AST.
5. The published package layout (dual ESM+CJS, `exports` map, types-correct under `@arethetypeswrong/cli` and `publint`) installs and `import { generateDocx }`/`require()`-works in fresh CJS, ESM, and Next.js consumer projects.
