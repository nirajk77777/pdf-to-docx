---
phase: 9
slug: geometry-extraction
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-05-13
---

# Phase 9 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.1.x |
| **Config file** | `vitest.config.ts` (existing) |
| **Quick run command** | `pnpm test -- src/geometry/extract` |
| **Full suite command** | `pnpm test` |
| **Stress run command** | `pnpm test:mem` (already wired with `--expose-gc`) |
| **Estimated runtime** | ~30s full unit suite; stress ~3–5 min |

---

## Sampling Rate

- **After every task commit:** Run `pnpm test -- src/geometry/extract/<changed-file>.test.ts`
- **After every plan wave:** Run `pnpm test`
- **Before `/gsd-verify-work`:** `pnpm test && pnpm test:mem && pnpm typecheck && pnpm lint` all green
- **Max feedback latency:** ~30 seconds (sub-second per-file)

---

## Per-Task Verification Map

> Populated by planner. Each task in `*-PLAN.md` MUST reference one or more of the test files below in `<acceptance_criteria>` or `<automated_verification>`. The planner-emitted map is the source of truth; this table is the seed.

| Req ID | Behavior | Test Type | Automated Command | Wave |
|--------|----------|-----------|-------------------|------|
| GEXT-01 | Per-glyph baseline + advance + fontRef emitted for two-line synthetic PDF | unit | `pnpm test -- src/geometry/extract/cluster.test.ts` | 0/1 |
| GEXT-02 | Two-column → 2 frames; single-column → 1 frame; header → distinct frame | unit | `pnpm test -- src/geometry/extract/cluster.test.ts` | 1 |
| GEXT-02 | TextFrame bboxes within ±2pt of authored coords | unit | `pnpm test -- src/geometry/extract/cluster.test.ts -t "bbox accuracy"` | 1 |
| GEXT-03 | Embedded PNG → native `ImageRegion` with bytes + placement bbox | unit | `pnpm test -- src/geometry/extract/image.test.ts` | 1 |
| GEXT-03 | SMask / ImageMask / indexed / JBIG2 / JPX → `RasterRegion` (re-render) | unit | `pnpm test -- src/geometry/extract/image.test.ts -t "rerender"` | 1 |
| GEXT-04 | Vector cluster (paths/fills/strokes) → 1 `RasterRegion` covering union bbox | unit | `pnpm test -- src/geometry/extract/vector.test.ts` | 1 |
| GEXT-04 | Two non-overlapping vector clusters → 2 distinct `RasterRegion`s | unit | `pnpm test -- src/geometry/extract/vector.test.ts -t "cluster split"` | 1 |
| GEXT-05 | Full-page colored bg → `regions[0]` is `RasterRegion` covering full page | unit | `pnpm test -- src/geometry/extract/background.test.ts` | 1 |
| GEXT-05 | White-page fixture → no background `RasterRegion` | unit | `pnpm test -- src/geometry/extract/background.test.ts -t "no bg"` | 1 |
| GEXT-06 | Encrypted PDF → `PdfEncryptedError` with `cause` set | unit | `pnpm test -- src/geometry/extract/errors.test.ts` | 1 |
| GEXT-07 | 5× extract on 200-page fixture; RSS variance ≤ 20% | stress | `pnpm test:mem` | 2 |
| D-07/D-08 | `FontAsset.id` deterministic across runs; metadata-only entries | unit | `pnpm test -- src/geometry/extract/fonts.test.ts` | 1 |
| invariant | Every fixture's output passes `DocumentGeometrySchema.parse()` | invariant | `pnpm test -- src/geometry/extract/extract.test.ts -t "schema parse"` | 1 |
| invariant | No region bbox extends outside `(0, 0, pageWidth, pageHeight)` | invariant | shared helper in `tests/helpers/geometry-invariants.ts` | 0 |
| invariant | No two `TextFrame`s on same page have overlapping bboxes | invariant | shared helper | 0 |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky — track in plan task fields.*

---

## Wave 0 Requirements

- [ ] `tests/fixtures/build-fixtures.ts` — pdf-lib generators (two-line, two-column with header, image-png, image-smask, vector-chart, bg-fill, rotated, encrypted, 200-page stress)
- [ ] `tests/fixtures/.cache/.gitkeep` + `.gitignore` entry for `tests/fixtures/.cache/*.pdf`
- [ ] `tests/helpers/geometry-invariants.ts` — shared assertions: no out-of-page bbox, no TextFrame overlap, schema parse
- [ ] `tests/mem/stress.test.ts` — body for `test:mem` (script already in `package.json`)
- [ ] `scripts/probe-pdfjs-internals.ts` — one-off empirical probe for `page.objs.get(imgId).kind` (delete after the D-05 switch is locked)
- [ ] Stub test files under `src/geometry/extract/`:
  - `cluster.test.ts`, `vector.test.ts`, `image.test.ts`, `background.test.ts`, `errors.test.ts`, `fonts.test.ts`, `extract.test.ts`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real-world digital-native PDF visual fidelity (eyeball-check ±2pt) | GEXT-02 SC#1 | Golden bbox assertions cover synthetic fixtures; one human spot-check on a real PDF (e.g., `input.pdf`) catches surprises the corpus didn't anticipate | Run `pnpm tsx scripts/dump-geometry.ts input.pdf` (Wave 0 helper) and compare bbox overlays to the source PDF |

*Everything else has automated verification.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references (test stubs + fixtures + invariant helpers)
- [ ] No watch-mode flags in CI / phase verification
- [ ] Feedback latency < 30s for per-task quick runs
- [ ] `nyquist_compliant: true` set in frontmatter once planner attaches every task to a row above

**Approval:** pending
