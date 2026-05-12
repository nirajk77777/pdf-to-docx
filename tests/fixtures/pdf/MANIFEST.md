# PDF Test Fixtures — Provenance Manifest

Each committed PDF in `tests/fixtures/pdf/` MUST be listed here with origin,
license, the requirement(s) it tests, and a one-line provenance note. This is the
Phase 2 starting point of the discipline that Phase 7 expands into the full
corpus.

| File | Origin | License | Tests Requirement | Provenance (one line) |
| ---- | ------ | ------- | ----------------- | --------------------- |
| clean-single-column.pdf | synthetic (tests/fixtures/pdf-scripts/make-clean-single-column.ts) | MIT (project-internal) | EXT-01, EXT-02, EXT-03, EXT-04, EXT-05 | 1-page Helvetica single-column PDF with deterministic title/author/subject/keywords metadata; regenerate via the script. |
| encrypted-known-password.pdf | synthetic (tests/fixtures/pdf-scripts/make-encrypted.ts) | MIT (project-internal) | EXT-07 | PDF 1.4 Standard Security (V=1, R=2, 40-bit RC4) encrypted with password `p2d-test-password`; regenerate via the script. |
| deterministic-showcase.pdf | synthetic (pdf-lib generator @ tests/fixtures/pdf-scripts/make-deterministic-showcase.ts) | MIT (project-internal) | DET-01..09, SC#1, SC#2 | Synthetic fixture exercising 2 heading sizes, paragraphs, ordered+unordered lists, bold/italic, L/C/R alignment, one https hyperlink. Multi-page (2) so SC#2 cross-page heading-level consistency is automatable. Epoch 2026-01-01. |
| triage/scanned-zero-text.pdf | synthetic (pdf-lib generator @ tests/fixtures/pdf-scripts/triage/make-scanned-zero-text.ts) | MIT (project-internal) | TRI-02, TRI-03 | Minimal fixture tripping the scanned signal (zero text items < maxTextItemsForScanned=5); expected reasons[]: "scanned: 0 text items". Epoch 2026-01-01. |
| triage/two-column.pdf | synthetic (pdf-lib generator @ tests/fixtures/pdf-scripts/triage/make-two-column.ts) | MIT (project-internal) | TRI-02, TRI-03 | Minimal fixture tripping the multi-column signal (24 ASCII items in two clear x-clusters at x≈80 and x≈350); expected reasons[]: "multi-column: 2 columns detected". Epoch 2026-01-01. |
| triage/table-drawing.pdf | synthetic (pdf-lib generator @ tests/fixtures/pdf-scripts/triage/make-table-drawing.ts) | MIT (project-internal) | TRI-02, TRI-03 | Minimal fixture tripping the table-drawings signal (4 horizontal + 3 vertical line segments rendered via drawLine — pdfjs constructPath); expected reasons[]: "table-drawings detected". Epoch 2026-01-01. |
| triage/image-bearing.pdf | synthetic (pdf-lib generator @ tests/fixtures/pdf-scripts/triage/make-image-bearing.ts) | MIT (project-internal) | TRI-02, TRI-03 | Minimal fixture tripping the image-content signal (embedded 1×1 PNG painted via drawImage); expected reasons[]: "image content detected". Epoch 2026-01-01. |
| triage/rotated-text.pdf | synthetic (pdf-lib generator @ tests/fixtures/pdf-scripts/triage/make-rotated-text.ts) | MIT (project-internal) | TRI-02, TRI-03 | Minimal fixture tripping the rotated-text signal (one item at 90° plus 6 horizontal items); expected reasons[]: "rotated text detected". Epoch 2026-01-01. |
| triage/pua-heavy.pdf | synthetic (hand-crafted PDF @ tests/fixtures/pdf-scripts/triage/make-pua-heavy.ts) | MIT (project-internal) | TRI-02, TRI-03 | Minimal fixture tripping the pua-garbage signal — hand-crafted PDF with a ToUnicode CMap remapping ASCII codes 0x41..0x5A to U+E000..U+E019 so pdfjs surfaces PUA codepoints (puaRatio = 1.0 > 0.02 threshold); expected reasons[]: "pua-garbage: ratio=...". Epoch 2026-01-01. |

## Generators and gitignored outputs

| Script | Output | Committed? |
| ------ | ------ | ---------- |
| `tests/fixtures/pdf-scripts/make-clean-single-column.ts` | `tests/fixtures/pdf/clean-single-column.pdf` | yes |
| `tests/fixtures/pdf-scripts/make-encrypted.ts` | `tests/fixtures/pdf/encrypted-known-password.pdf` | yes |
| `tests/fixtures/pdf-scripts/make-deterministic-showcase.ts` | `tests/fixtures/pdf/deterministic-showcase.pdf` | yes |
| `tests/fixtures/pdf-scripts/triage/make-scanned-zero-text.ts` | `tests/fixtures/pdf/triage/scanned-zero-text.pdf` | yes |
| `tests/fixtures/pdf-scripts/triage/make-two-column.ts` | `tests/fixtures/pdf/triage/two-column.pdf` | yes |
| `tests/fixtures/pdf-scripts/triage/make-table-drawing.ts` | `tests/fixtures/pdf/triage/table-drawing.pdf` | yes |
| `tests/fixtures/pdf-scripts/triage/make-image-bearing.ts` | `tests/fixtures/pdf/triage/image-bearing.pdf` | yes |
| `tests/fixtures/pdf-scripts/triage/make-rotated-text.ts` | `tests/fixtures/pdf/triage/rotated-text.pdf` | yes |
| `tests/fixtures/pdf-scripts/triage/make-pua-heavy.ts` | `tests/fixtures/pdf/triage/pua-heavy.pdf` | yes |
| `tests/fixtures/pdf-scripts/make-200-page.ts` | `tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf` | no (gitignored; regenerate before running `pnpm test:mem`) |

## License notes

All synthetic fixtures inherit the project's MIT license (see top-level
`LICENSE`). When license-clean real PDFs are added (CDC / NIST / GAO public
domain, arXiv CC-BY, Project Gutenberg CC0), record the upstream URL, the
license string verbatim, and the date of retrieval in the table above.
