---
phase: 2
slug: extract-generate-parallel
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-05-12
updated: 2026-05-12
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.x (already installed in Phase 1) |
| **Config file** | `vitest.config.ts`, `tsconfig.test.json` |
| **Quick run command** | `pnpm vitest run --reporter=dot` |
| **Full suite command** | `pnpm test && pnpm typecheck && pnpm build && pnpm publint && pnpm attw --pack` |
| **Estimated runtime** | ~60s quick, ~180s full (excludes install-matrix + memory stress) |

Specialized commands introduced in Phase 2:
- `pnpm test:mem` — 5-iteration 200-page RSS stress; harness asserts spread ≤ 20% locally (CI wraps in `continue-on-error: true` for Phase 2 only)
- `pnpm test:install-matrix` — pack + install into `tests/install-matrix/{cjs,esm,nextjs}` and run smoke scripts

---

## Sampling Rate

- **After every task commit:** Run `pnpm vitest run --reporter=dot` (scoped to changed files where possible)
- **After every plan wave:** Run full suite
- **Before `/gsd-verify-work`:** Full suite green + install-matrix + memory stress numbers logged
- **Max feedback latency:** 60s

---

## Per-Task Verification Map

Each task's `<automated>` verify command, mapped to its requirement IDs and (where applicable) threat reference. The "File Exists" column reflects whether the prerequisite test/script file is on disk at planning time; tasks marked ⬜ pending depend on Wave 0 fixtures being created during execution.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 02-01-T1 | 02-01 | 0 (in-wave-1 plan) | EXT-06, EXT-07 (fixtures) | — | License-clean fixtures + reproducible generators | fixture build | `test -f tests/fixtures/pdf/clean-single-column.pdf && test -f tests/fixtures/pdf/encrypted-known-password.pdf && test -f tests/fixtures/pdf/MANIFEST.md && test -f tests/fixtures/pdf-scripts/make-encrypted.ts && test -f tests/fixtures/pdf-scripts/make-200-page.ts && grep -q "synthetic-200p" .gitignore && grep -cE "^\| [a-z0-9_-]+\.pdf " tests/fixtures/pdf/MANIFEST.md \| awk '{exit ($1>=2)?0:1}'` | ⬜ pending | ⬜ pending |
| 02-01-T2 | 02-01 | 1 | EXT-01..EXT-05, API-06 | T-02-01, T-02-03, T-02-05, T-02-06 | Single pdfjs import site; typed errors; cleanup discipline | static + typecheck + build + lint | `pnpm typecheck && grep -q 'pdfjs-dist/legacy/build/pdf\.mjs' src/extract/pdfjs-loader.ts && [ $(grep -rE "from \"pdfjs-dist" src --include='*.ts' \| grep -v 'src/extract/pdfjs-loader.ts' \| wc -l) -eq 0 ] && grep -q '"test:mem"' package.json && grep -q 'class PdfHandle' src/extract/pdf-handle.ts && grep -q 'readonly code = "pdf_encrypted"' src/extract/errors.ts` | ⬜ pending | ⬜ pending |
| 02-01-T3 | 02-01 | 1 | EXT-01..EXT-07, API-06 | T-02-01, T-02-05 | Tests assert encryption error path, lifecycle, PNG signature; stress harness asserts spread ≤ 20% locally | unit + harness | `pnpm vitest run src/extract/extract.test.ts --reporter=dot` | ⬜ pending | ⬜ pending |
| 02-02-T1 | 02-02 | 0 (in-wave-2 plan) | GEN-01..GEN-11 (fixture support) | — | Typed `satisfies DocumentAST` fixtures; OOXML inspector helper | typecheck + fixture build | `pnpm typecheck && test -f tests/fixtures/img/tiny.png && [ $(wc -c < tests/fixtures/img/tiny.png) -lt 500 ] && grep -q JSZip tests/helpers/docx-inspect.ts && grep -q XMLParser tests/helpers/docx-inspect.ts` | ⬜ pending | ⬜ pending |
| 02-02-T2 | 02-02 | 2 | GEN-01..GEN-11, API-06 | T-02-07, T-02-09, T-02-10, T-02-11 | OOXML structural assertions; numbering-bank discipline; source-blindness byte equality; URL scheme validated upstream | unit + typecheck + build + lint | `pnpm vitest run src/generate/generate.test.ts --reporter=dot && pnpm typecheck && pnpm build && pnpm lint` | ⬜ pending | ⬜ pending |
| 02-03-T1 | 02-03 | 3 | DIST-04, API-06 | T-02-13, T-02-14, T-02-15 | Real consumer install via pnpm pack + npm install; ESM consumer-side `tsc --noEmit` on real import | tarball + smoke + consumer typecheck | `pnpm build && pnpm test:install-matrix` | ⬜ pending | ⬜ pending |
| 02-03-T2 | 02-03 | 3 | DIST-04 | T-02-14 | CI workflow pinned by SHA; concurrency + minimal permissions; local smoke gate via `pnpm test:install-matrix` | workflow lint + local gate | `test -f .github/workflows/install-matrix.yml && grep -q "fixture: \[cjs, esm, nextjs\]" .github/workflows/install-matrix.yml && grep -q "pnpm pack" .github/workflows/install-matrix.yml && grep -q "needs: build-tarball" .github/workflows/install-matrix.yml && pnpm test:install-matrix` | ⬜ pending | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

Notes:
- "Wave 0" inside a plan is a within-plan dependency (fixture creation before SUT implementation). The phase-level wave is determined by `depends_on` in plan frontmatter: Wave 1 = `[02-01]`, Wave 2 = `[02-02]` (depends on 02-01), Wave 3 = `[02-03]` (depends on both).
- 02-01-T3's stress-harness assertion (`expect(spreadPct).toBeLessThanOrEqual(20)`) is the **local** gate. The CI workflow wraps `pnpm test:mem` in `continue-on-error: true` for Phase 2 so a single flaky RSS run cannot block PRs while the discipline beds in. Phase 7 removes the wrapper.

---

## Wave 0 Requirements

Fixture and harness gaps that must exist before any task can run green. Filenames match what the plans actually create.

- [ ] `tests/fixtures/pdf/MANIFEST.md` — provenance + license per fixture (created by 02-01-T1)
- [ ] `tests/fixtures/pdf/clean-single-column.pdf` — license-clean real or synthetic single-column PDF (02-01-T1)
- [ ] `tests/fixtures/pdf/encrypted-known-password.pdf` — synthetic encrypted PDF generated via the committed script (02-01-T1)
- [ ] `tests/fixtures/pdf-scripts/make-encrypted.ts` — reproducible encrypted-fixture generator (02-01-T1)
- [ ] `tests/fixtures/pdf-scripts/make-200-page.ts` — pdf-lib-based 200-page synthetic generator; output is gitignored at `tests/fixtures/pdf-scripts/.cache/synthetic-200p.pdf` (02-01-T1)
- [ ] `tests/mem/stress.test.ts` — 5-iteration RSS harness; locally asserts `spreadPct ≤ 20`; invoked via `pnpm test:mem` (02-01-T3; the test file IS the harness — no separate `tests/helpers/mem-stress.ts`)
- [ ] `tests/fixtures/ast/golden-heading.ts`, `golden-lists.ts`, `golden-table-spans.ts`, `golden-image.ts`, `golden-full.ts` — hand-built `DocumentAST` fixtures (02-02-T1)
- [ ] `tests/fixtures/img/tiny.png` — committed 1×1 PNG (02-02-T1)
- [ ] `tests/helpers/docx-inspect.ts` — jszip + fast-xml-parser OOXML inspector (02-02-T1). NOTE: byte-equality is inlined as a single `Buffer.compare` call in `generate.test.ts` — there is no separate `tests/helpers/byte-equality.ts`.
- [ ] `tests/install-matrix/{cjs,esm,nextjs}/` — three fixture apps + smoke scripts (02-03-T1)
- [ ] `tests/install-matrix/esm/index.ts` — ESM consumer-side TypeScript file that imports `generateDocx` and `openPdf` with types, exercised by `tsc --noEmit` inside `scripts/install-matrix.sh` (02-03-T1; WARNING-7 mitigation)
- [ ] `scripts/install-matrix.sh` — local orchestration that packs + installs into each fixture + runs smoke + runs `tsc --noEmit` on the ESM fixture (02-03-T1)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| DOCX opens cleanly in MS Word **desktop** | GEN-01..11 (SC#3) | Project policy: no LibreOffice/MS Office in CI | Release-tag checklist: open `tests/fixtures/docx-out/golden.docx` in Word desktop, verify headings, lists renumber correctly, tables, images, hyperlinks, page breaks, metadata |
| DOCX opens cleanly in **Word Online** | GEN-01..11 (SC#3) | Same — manual-only browser engine | Release-tag checklist: upload `golden.docx` to OneDrive, open in Word Online, verify same checklist |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or in-plan Wave-0 dependencies that produce a verify
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Per-Task Verification Map populated for all 7 tasks across the 3 plans
- [x] Wave 0 covers all required fixture/harness gaps with filenames matching plan artifacts
- [x] No watch-mode flags
- [x] Feedback latency < 60s for quick run
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** ready for execution (sign-off advances to ✅ when `wave_0_complete: true`)
