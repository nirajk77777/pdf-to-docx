# Phase 2 Discussion Log

**Date:** 2026-05-12
**Mode:** discuss (default)

This log records the gray areas presented and the user's selections. For canonical decisions, see `02-CONTEXT.md`.

---

## Round 1

### Q1 — Plan decomposition
- Options: three plans / two plans / one unified plan
- **Selected:** Three plans (extract, generate, publish-scaffold). Extract + generate run in parallel; publish-scaffold gates on both.

### Q2 — PDF fixtures
- Options: synthetic-only / mix synthetic + license-clean samples / license-clean only, committed now
- **Selected:** License-clean real samples committed now. Manifest discipline starts in Phase 2 instead of being retrofitted in Phase 7.

### Q3 — DOCX verification in CI
- Options: unzip + XPath assertions / round-trip via mammoth / headless LibreOffice
- **Selected:** Unzip + XPath assertions on `word/document.xml`. CI does not run any Office engine; Word desktop + Word Online opening is a release-checklist manual check.

### Q4 — pdfjs worker
- Options: disabled / enabled & bundled / decide later
- **Selected:** Worker disabled (`disableWorker: true`). Simpler dual-publish, no Next.js worker complications.

---

## Round 2

### Q5 — Image data from `extract/`
- Options: `hasImages` only / also expose `getPageImages(n)` / `hasImages` + lazy `getPageImages` stub
- **Selected:** `hasImages` boolean only. Image-byte extraction deferred to Phase 3 / Phase 4.

### Q6 — List styles in shared numbering bank (multiSelect)
- Options: Decimal / Bullet / Lower-alpha / Lower-roman + Upper-roman
- **Selected:** All four — Bullet, Decimal, Lower-alpha, Lower-roman, Upper-roman (5 abstract definitions, one concrete instance per style).

### Q7 — Install matrix
- Options: tarball + fixture apps / publint + attw only / both
- **Selected:** Pack tarball + fixture apps in `tests/install-matrix/{cjs,esm,nextjs}/`. `publint` + `attw` remain as additional checks in `prepublishOnly`.

### Q8 — Error shape for `extract/`
- Options: Custom Error subclasses with discriminating `.code` / Single `PdfError` with `.code` / Discriminated-union return values
- **Selected:** Custom Error subclasses with a literal `.code` field. Same pattern will scale to LLM provider errors in Phase 4.

---

## Round 3

### Q9 — Memory stress test strictness
- Options: infrastructure in P2, hard gate in P7 / hard gate from day one / no automated assertion until P7
- **Selected:** Infrastructure in Phase 2 (script + threshold assertion), CI runs it but does not block PRs; Phase 7 promotes it to release-blocker.

### Q10 — Public API surface in Phase 2
- Options: export both `openPdf` + `generateDocx` / only `generateDocx` public / both internal until Phase 5
- **Selected:** Both `openPdf` and `generateDocx` exported from `src/index.ts` as public API starting Phase 2.

---

## Items left to Claude's discretion

- Exact `NodeCanvasFactory` implementation signature → researcher confirms against pdfjs-dist v5.7.x source.
- Specific OOXML XPath set for DOCX assertions → researcher proposes minimal viable set.
- Font choice for equation monospace runs → `Consolas` with `Courier New` fallback (informed by Word availability; downstream agents may adjust if necessary).
- Whether the 200-page stress-test PDF is gitignored, LFS, or committed → planner decides based on file size after the generation script is written.

## Deferred ideas (preserved for later phases)

- `getPageImages(n)` API (Phase 3 / Phase 4)
- OMML equation support (post-v1)
- pdfjs worker enabled with bundled worker file (Phase 5 / Phase 7, perf-driven)
- Headless LibreOffice / MS Office CI verification (not planned)
- Browser build (post-v1 non-goal)
