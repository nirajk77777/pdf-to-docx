---
phase: 8
plan: 03
status: complete
date: 2026-05-13
decision: DGEN-01 locked → raw OOXML + jszip
---

# 08-03 Summary — DGEN-LIB OOXML Spike

## What was built

Two candidate DOCX generators were implemented in `.planning/decisions/8-DGEN-LIB/spike.ts` and run end-to-end:

- **dolanmiu path** (`sample.docx`, 220,591 bytes) — `Document` + `Paragraph` with `frame: { position, anchor, alignment }` via dolanmiu/docx v9.6.1, packaged through `Packer.toBuffer`.
- **raw OOXML path** (`sample-raw.docx`, 216,201 bytes) — hand-built `word/document.xml` with `wp:anchor` + `wps:txbx`, `word/fontTable.xml` referencing an embedded Liberation Sans TTF, packaged with `jszip`.

Both files targeted the same frame: US Letter page, x=72pt / y=598pt (Word top-left coords), 200×50pt, two-line text in Liberation Sans 12pt.

## Verification (D-08 gates)

User opened both files in Microsoft Word desktop (macOS); evidence saved as `verification.png` (raw-OOXML pass) and `dolanmiu-fail.png` (dolanmiu fail).

| File | Repair-dialog gate | Position gate (±2pt) | Font gate | Verdict |
|------|--------------------|----------------------|-----------|---------|
| sample.docx (dolanmiu) | FAIL — Word triggered repair prompt; recovered doc lost its identity (`Document1`) | FAIL — frame relocated to top of page (~y≈305pt), not y=598pt | n/a (gated by prior failures) | **FAIL** |
| sample-raw.docx (raw OOXML) | PASS — opens cleanly in `[Compatibility Mode]`, no repair prompt | PASS — frame at bottom of US Letter page consistent with y=598pt | PASS — embedded Liberation Sans applied (verified via `word/fontTable.xml` ZIP entry) | **PASS** |

## Locked decision

Use **raw OOXML + jszip** for all TextFrame emission in Phase 11. Recorded in `.planning/decisions/8-DGEN-LIB/8-DGEN-LIB.md` (status: LOCKED) and reflected in `.planning/PROJECT.md` Constraints and Key Decisions.

## Phase 11 implications

- `jszip` must be promoted from `devDependencies` to `dependencies` in Phase 11.
- `docx` (dolanmiu) removed from runtime deps when Phase 11 lands; not viable for absolutely-positioned text frames.
- DOCX generator module will hand-emit `wp:anchor` + `wps:txbx` per the spike's `buildRawDocxBuffer` reference implementation.

## Deviations

- An extra `dolanmiu-fail.png` was added alongside the required `verification.png` to capture the failure mode evidence (Word post-repair title bar = `Document1`, frame at wrong y). The plan only required `verification.png`; this is additive.
- One additional artifact, `LiberationSans-Regular.ttf` (411 KB), is committed for spike reproducibility — referenced by `spike.ts` and `8-DGEN-LIB.md`.

## Self-Check: PASSED

- [x] `.planning/decisions/8-DGEN-LIB/spike.ts` runs without Node errors (produced both samples)
- [x] `sample.docx` and `sample-raw.docx` are valid OOXML ZIPs (`word/document.xml` present, fonts table embedded)
- [x] User verified both files in Word desktop; checkpoint resolved with `approved:raw-ooxml`
- [x] `8-DGEN-LIB.md` records the LOCKED decision (raw OOXML + jszip) and references `verification.png`
- [x] `PROJECT.md` Constraints and Key Decisions updated with the locked DGEN library choice
- [x] All artifacts under `.planning/decisions/8-DGEN-LIB/` committed
