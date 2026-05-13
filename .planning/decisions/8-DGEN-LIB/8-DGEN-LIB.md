# DGEN-01: DOCX Generator Library Decision

**Phase:** 8
**Date:** 2026-05-13
**Status:** LOCKED

## Spike Criteria (D-08)

Two candidate generators were built and emitted from `.planning/decisions/8-DGEN-LIB/spike.ts`:

- `sample.docx` — generated via `dolanmiu/docx` v9.6.1 using `w:framePr`.
- `sample-raw.docx` — generated via raw OOXML XML emission + `jszip`, using `wp:anchor` + `wps:txbx`.

Both target an identical text frame on a US Letter page:

- Origin (Word top-left coords): x = 72 pt, y = 598 pt
- Size: 200 pt × 50 pt
- Content: two lines of text set in embedded Liberation Sans 12 pt

Each candidate was opened in Microsoft Word desktop (macOS) and evaluated against three pass criteria.

### Results

**sample.docx (dolanmiu/docx v9.6.1)**

| Criterion | Required | Result |
|-----------|----------|--------|
| Word desktop opens without error/repair | Yes | **FAIL** — Word shows a repair prompt; the recovered document opens as `Document1` (title-bar evidence in screenshot) rather than as `sample` |
| Text frame within ±2pt of target (x=72, y=598, w=200, h=50) | Yes | **FAIL** — frame renders near the top of the page (y ≈ 305 pt visually), not at the targeted y=598 pt |
| Embedded font (Liberation Sans) visibly applied | Yes | Not evaluated — gated by the failing criteria above |

**sample-raw.docx (raw OOXML + jszip)**

| Criterion | Required | Result |
|-----------|----------|--------|
| Word desktop opens without error/repair | Yes | **PASS** — opens cleanly in `[Compatibility Mode]` as `sample-raw`, no repair dialog |
| Text frame within ±2pt of target (x=72, y=598, w=200, h=50) | Yes | **PASS** — frame is positioned at the bottom of the US Letter page consistent with y ≈ 598 pt from top |
| Embedded font (Liberation Sans) visibly applied | Yes | **PASS** — `fontTable.xml` carries the embedded `Liberation Sans` TTF; ZIP integrity verified at spike time, rendering is the embedded face |

## Locked Decision

**Use: raw OOXML + jszip**

Rationale: dolanmiu/docx v9.6.1 fails two of the three D-08 gates for absolutely-positioned text frames — Word desktop triggers a repair dialog on open and the rendered frame position diverges by hundreds of points from the target. Raw OOXML (`wp:anchor` + `wps:txbx`, packaged with `jszip`) passes all three gates with a file Word accepts cleanly in Compatibility Mode at the correct position with the embedded font applied. Phase 11 must emit DOCX via raw OOXML; dolanmiu/docx is not viable for the v2 visual-fidelity pipeline.

## Evidence

- `screenshot: verification.png` — sample-raw.docx open in Word desktop, frame visible at the targeted position, no repair dialog (PASS evidence for raw OOXML).
- `dolanmiu-fail.png` — sample.docx after Word's repair dialog; title bar shows `Document1` (lost identity), frame near top of page (FAIL evidence for dolanmiu).
- `sample.docx`, `sample-raw.docx` — the two generated artifacts (committed for reproducibility).
- `spike.ts`, `LiberationSans-Regular.ttf` — the spike script and the embedded font.

## Failure Modes Observed

- **dolanmiu/docx + `w:framePr`**: Word does not accept the emitted frame markup as-written. The repair prompt indicates structurally-invalid frame content; after repair Word relocates the frame and drops the original document identity. The TypeScript surface (`IFrameOptions` requiring `type: "alignment"` on the alignment variant) also signals that the API contract for absolute pixel-anchored frames is not fully exposed/typed by the library.
- **Raw OOXML `wp:anchor` + `wps:txbx`**: behaves as expected; Word's Compatibility Mode label is acceptable for a v2 output target.

## Phase 11 Implication

Phase 11 (DOCX Generation) MUST use **raw OOXML + jszip** for all TextFrame emission. `jszip` is already a devDependency; it must be promoted to a runtime `dependency` in Phase 11. The `docx` (dolanmiu) library will not be a runtime dependency of v2 — remove it from runtime deps when Phase 11 lands.
