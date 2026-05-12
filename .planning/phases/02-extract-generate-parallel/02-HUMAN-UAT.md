---
status: partial
phase: 02-extract-generate-parallel
source: [02-VERIFICATION.md]
started: 2026-05-12T19:05:00Z
updated: 2026-05-12T19:05:00Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Open generated DOCX from goldenFull fixture in Microsoft Word desktop
expected: Headings, paragraphs, three+ ordered lists with distinct restart-at-1 numbering, tables with col/row span, image, hyperlinks, page breaks, equation in Consolas, and document metadata all render correctly
result: [pending]

### 2. Open generated DOCX from goldenFull fixture in Microsoft Word Online
expected: Same rendering parity as desktop — especially the shared-numbering-bank discipline (no Word "renumber everything" footgun) and table spans
result: [pending]

## Summary

total: 2
passed: 0
issues: 0
pending: 2
skipped: 0
blocked: 0

## Gaps
