# pdf-to-docx

## What This Is

An open-source Node.js / TypeScript utility that converts PDF documents to **visually faithful, editable** DOCX files. The output reproduces the source PDF's appearance — same fonts, page geometry, absolute positioning of text and images, embedded vectors-as-images — while remaining editable in Microsoft Word. Ships as both a CLI and an importable library, published to npm.

## Core Value

**A converted DOCX is visually faithful to the source PDF and remains editable in Microsoft Word.** Visual fidelity (fonts, positions, page geometry, embedded graphics) and editability are jointly non-negotiable; cost and speed are secondary. Heavy LLM use is acceptable in service of the fidelity goal.

## Current Milestone: v2.0 Visual-Fidelity Rewrite

**Goal:** Replace v1's semantic-content pipeline with a geometry-faithful pipeline that produces DOCX output indistinguishable from the source PDF at a glance, while text remains editable in Word text frames.

**Target features:**
- Geometry-AST representing each page as positioned regions (text frames, image regions, vector-as-image regions)
- Per-glyph position extraction with font metrics from pdfjs-dist
- PDF font subset extraction and embedding into the DOCX (with `fsType` no-embed fallback)
- Vector graphics / charts / page backgrounds rasterized per region and placed at absolute coordinates
- Word text-frame DOCX generation (raw OOXML where `docx`/dolanmiu is insufficient)
- Per-region LLM reasoning for ambiguous geometry and scanned-page OCR with bounding boxes
- Full-page-image fallback when geometry extraction fails
- Manual visual validation (user inspects output, iterates from screenshot diffs — no automated rendering/SSIM)
- Updated CLI + library API (`convert()` signature reshaped; v1 mode removed)
- Visual-fidelity test corpus and quality notes in README
- Breaking-change release at v2.0.0 on npm

## Requirements

### Validated

<!-- Shipped and confirmed valuable. -->

(None — v1 pipeline shipped but is superseded by v2; v1 capabilities do not migrate as-is.)

### Active

<!-- Current scope — building toward v2. See REQUIREMENTS.md for REQ-IDs. -->

See `REQUIREMENTS.md` for the full v2 requirement list with REQ-IDs.

### Out of Scope

- **Semantic / flow-AST pipeline (v1)** — the v1 hybrid deterministic-LLM-semantic pipeline is replaced wholesale. The flow AST in `src/ast/` is retired; `Block`/`TextRun`/`PageContent` no longer drive generation in v2.
- **Automated visual validation (LibreOffice / headless Word / SSIM / pHash)** — explicitly rejected. Maintainer validates visually by inspecting output and iterating on screenshot comparisons. Adding an automated visual validator is deferred and may be revisited only if a concrete contributor workflow demands it.
- **Word text reflow on edit** — text frames are absolutely positioned; if a user edits text beyond what fits, the frame will not reflow. This is inherent to the chosen text-frame approach and is documented as a known limitation rather than a bug.
- **Per-page rule-based table extraction** — tables are handled as positioned text frames inside a region, not as Word table elements. Native Word tables are out of scope for v2.
- **Native OMML equation rendering** — LaTeX-as-plain-text inside frames is sufficient; OMML injection deferred.
- **OCR-only / Tesseract fallback** — scanned pages route to the vision LLM for OCR + position; a separate OCR pipeline is not added.
- **Multi-page LLM calls** — degrades quality and confuses error attribution; one page per call.
- **Commercial / SaaS offering** — open-source only; no hosted service, no auth, no billing.
- **HTTP service mode** — CLI + library only for v2; service wrapper is downstream user concern.
- **Google / Gemini provider** — deferred until after v2 ships, same as v1.
- **Editable DrawingML for vector content** — vectors are rasterized per region. Converting PDF drawing ops to native Word shapes is out of scope (months of additional work, many ops have no clean DrawingML equivalent).

## Context

- **v1 status:** Shipped as a working semantic-content pipeline through Phase 5 (orchestration). Phase 6 (CLI + remaining providers) and Phase 7 (npm publish) were not completed before the v2 pivot. v1 code remains in `src/` for reference but will be archived/removed during v2 Phase 1.
- **Why the pivot:** Visual fidelity testing on real documents (e.g., an IIED working paper PDF) showed v1 output was correct in text content but not even 1% visually close to the source. For the intended audience (anyone consuming a polished PDF and wanting an editable Word equivalent), text-only fidelity is insufficient.
- **Architectural principles for v2:**
  - Geometry comes from pdfjs-dist (deterministic, exact); LLM never invents positions
  - LLM is called per-region only — for region classification on complex pages, scanned-page OCR with bounding boxes, and recovery on ambiguous geometry
  - One geometry-AST is the contract between extraction, LLM-recovery, and generation
  - Fonts are embedded when license-allowed; fall back to best-effort local match otherwise — be honest in the README about which case applies
  - When geometry extraction can't reconstruct a page, embed the page as a full-page image (escape hatch — better to ship pixel-faithful + non-editable than wrong)
- **Validation strategy:** Manual. Maintainer eyeballs output and iterates via screenshot diffs. No CI gate on visual similarity in v2.
- **Target audience:** Open-source users who need a PDF→DOCX converter that produces a DOCX that *looks* like the source PDF and is editable in Word — researchers turning published papers into editable drafts, knowledge workers converting branded PDFs to editable templates, etc.

## Constraints

- **Tech stack**: Node.js + TypeScript — required
- **PDF parsing + font extraction**: `pdfjs-dist` v5 (legacy build) with `@napi-rs/canvas` `CanvasFactory`
- **DOCX generation** (Phase 11): **raw OOXML + jszip** — locked by DGEN-01 spike (Phase 8). See `.planning/decisions/8-DGEN-LIB/8-DGEN-LIB.md`. dolanmiu/docx failed two of three D-08 gates (Word repair dialog; frame at wrong position). `jszip` must be promoted from devDependency to dependency in Phase 11; `docx` (dolanmiu) removed from runtime deps.
- **LLM abstraction**: `@langchain/core` + `@langchain/anthropic`, `@langchain/openai` — `BaseChatModel` + `.bindTools()`. No agents, chains, RAG.
- **Concurrency**: `p-limit` for bounded LLM calls
- **Node version**: `>=22.12`
- **License**: MIT (carried from v1)
- **No external runtime binaries**: LibreOffice, Word, Ghostscript, etc. must not be runtime dependencies of the npm package. Permitted in `devDependencies` / dev scripts only if a maintainer-only workflow needs them (none planned in v2).
- **Font embedding**: must read PDF font `fsType` and refuse to embed when the no-embed flag is set; fall back to best-effort local substitution and surface the substitution in the run report.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Replace v1 semantic pipeline entirely (not a "mode") | Two products in one codebase compounds testing surface; visual fidelity is the new product | — Locked v2 |
| Absolute-positioned text frames over flow text | Only way to match PDF layout precisely while keeping text editable | — Locked v2 |
| Embed PDF font subsets into the DOCX (with no-embed fallback) | Visual match requires actual fonts; fsType respected to stay license-clean | — Locked v2 |
| Rasterize vectors / charts / backgrounds per region (not DrawingML) | Cheap, reliable; DrawingML translation is months of work for marginal gain in an indie-OSS project | — Locked v2 |
| Geometry deterministic (pdfjs); LLM per-region only | LLM never invents positions; cost stays bounded; accuracy stays high | — Locked v2 |
| Scanned pages → vision-LLM OCR with bounding boxes | Only way to get editable text on no-text-layer PDFs | — Locked v2 |
| Full-page-image fallback when reconstruction fails | Always ship something visually faithful; degrade gracefully on non-editable rather than fail | — Locked v2 |
| Manual visual validation (no LibreOffice / SSIM / headless Word) | Avoids 400 MB external binary, render-gap-vs-Word problem, serverless-incompatibility; maintainer-driven validation is realistic for indie OSS | — Locked v2 |
| Drop `docx` (dolanmiu); emit DOCX via raw OOXML + jszip | DGEN-01 spike (Phase 8): dolanmiu/docx failed Word's repair-dialog gate and rendered the frame at the wrong y-coordinate; raw OOXML passed all three D-08 gates. See `.planning/decisions/8-DGEN-LIB/8-DGEN-LIB.md`. | — Locked v2 (Phase 8 DGEN-01) |
| Hybrid per-page routing (deterministic + LLM) over single-strategy *(v1)* | — | Superseded by per-region routing in v2 |
| Shared semantic AST as the only pipeline contract *(v1)* | — | Superseded by geometry-AST in v2 |
| Validation flags pages but doesn't fail conversion *(v1)* | — | Superseded — no automated validation in v2 |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-05-13 — v2 milestone started; v1 superseded.*
