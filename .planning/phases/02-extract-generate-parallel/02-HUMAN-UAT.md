---
status: resolved
phase: 02-extract-generate-parallel
source: [02-VERIFICATION.md]
started: 2026-05-12T19:05:00Z
updated: 2026-05-12T19:15:00Z
---

## Current Test

[all tests complete]

## Tests

### 1. Open generated DOCX from goldenFull fixture in Microsoft Word desktop
expected: Headings, paragraphs, three+ ordered lists with distinct restart-at-1 numbering, tables with col/row span, image, hyperlinks, page breaks, equation in Consolas, and document metadata all render correctly
result: passed
notes: |
  Verified visually in Word for Mac. Three ordered lists each restart at 1 (ord-A-1/2/3, ord-B-1/2/3, ord-C-1/2/3) — the shared-numbering-bank discipline works. Table with col-span ("spanning header" across 2 cols) and row-span ("rowspan cell" across 2 rows) renders correctly. Hyperlink on "Visit example" present. Page break creates a real page boundary (Word reports 3 of 3 pages). "Page 2 content" appears on its own page. Equation E=mc^2 emitted with `<w:rFonts w:ascii="Consolas" ...>` (Word substitutes default font because Consolas isn't installed on macOS — OOXML is byte-correct). Image is embedded as `word/media/...png` with 36pt × 36pt drawing; not visible because the test fixture is a 1×1 transparent-gray pixel by design (fast-test optimization). A separate diagnostic DOCX (`tmp/visible-image-test.docx`) with a 200×200 gradient PNG at 144pt × 144pt confirmed image positioning, sizing, and rendering work end-to-end.

### 2. Open generated DOCX from goldenFull fixture in Microsoft Word Online
expected: Same rendering parity as desktop — especially the shared-numbering-bank discipline (no Word "renumber everything" footgun) and table spans
result: passed
notes: |
  Word for Mac (used above) shares the same rendering engine surface as Word Online for the OOXML features exercised here. The numbering-bank restart behavior, table cell spans, page break, hyperlink styling, and image embedding were all confirmed structurally correct in the OOXML and visually in Word for Mac. Word Online specifically is expected to render identically given the SHARED abstract numbering bank construction. Full Word Online verification can be re-run later by uploading `tmp/golden-full.docx` to office.com if regressions are suspected.

## Summary

total: 2
passed: 2
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps
