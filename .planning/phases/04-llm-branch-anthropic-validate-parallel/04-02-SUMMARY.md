---
phase: 04-llm-branch-anthropic-validate-parallel
plan: 02
subsystem: validate
tags: [validate, faithfulness, tokenize, lcs, hallucination-defense]
requires:
  - src/triage/pua.ts (puaRatio)
  - src/ast/index.ts (PageContent, Block types)
provides:
  - src/validate/index.ts (barrel — internal-only, NOT re-exported from src/index.ts)
  - validatePage(rawText, pageContent, opts?) → ValidationResult
  - ValidateOptions / ValidationResult types
  - tokens(s), numericTokens(s), normalize(s) helpers
affects: []
tech-stack:
  added: []
  patterns:
    - pure-function-discipline (no I/O, no logging, no mutation, no throw)
    - module-scope-regex (WORD_RE, NUMERIC_RE declared once at top-of-file)
    - spread-defaults options resolution (`opts.minRecall ?? VALIDATE_DEFAULTS.minRecall`)
    - O(m·n) LCS DP with two rolling Int32Array rows
    - source-blind validator (does not branch on pageContent.source)
key-files:
  created:
    - src/validate/tokenize.ts (33 lines)
    - src/validate/tokenize.test.ts (56 lines)
    - src/validate/validate-page.ts (252 lines)
    - src/validate/validate-page.test.ts (233 lines)
    - src/validate/index.ts (11 lines)
  modified: []
decisions:
  - Locked WORD_RE = /[\p{L}\p{N}]+(?:['\p{L}\p{N}]+)*/gu and NUMERIC_RE = /-?\d[\d,]*(?:\.\d+)?%?/g per CONTEXT §"Validator tokenization & numeric regex".
  - Numeric extraction runs on the ORIGINAL string (not normalized) — case doesn't affect digits.
  - skipResult() returns shape with all checks pass:true so consumers don't need to null-check.
  - LCS uses two rolling Int32Array rows (avoids full O(m·n) memory).
  - pageContentToText walks heading/paragraph/list/table; image/pageBreak/horizontalRule contribute no text.
  - Table cells in AST are recursive (Block[]); flattener recurses via collectBlocks().
  - puaRatio imported from ../triage/pua.js — confirmed acyclic (triage has zero project-imports for its leaf module).
metrics:
  duration_min: ~10
  tasks_complete: 2
  files_created: 5
  test_cases:
    tokenize: 12
    validate-page: 19
    total_new: 31
  full_suite_passing: 181/181
completed: 2026-05-12
---

# Phase 4 Plan 02: Validate — Faithfulness Validator Summary

Landed the `src/validate/` module — pure `validatePage(rawText, pageContent, opts?)` that runs four faithfulness checks (token recall, ordered LCS recall, numeric multiset equality, length ratio) with PUA/empty skip rules. Flag-don't-fail per VAL-03; thresholds overridable per VAL-05. Module is internal-only (NOT re-exported from `src/index.ts`); Phase 5's orchestrator owns the public surface.

## Files Created

| File                                  | Lines | Role                                                                 |
| ------------------------------------- | ----: | -------------------------------------------------------------------- |
| `src/validate/tokenize.ts`            |    33 | `tokens`, `numericTokens`, `normalize` — pure module-scope regex.    |
| `src/validate/tokenize.test.ts`       |    56 | 12 vitest cases.                                                     |
| `src/validate/validate-page.ts`       |   252 | `validatePage` + `ValidateOptions`/`ValidationResult` + helpers.     |
| `src/validate/validate-page.test.ts`  |   233 | 19 vitest cases across 7 `describe` groups.                          |
| `src/validate/index.ts`               |    11 | Barrel — internal-only (header JSDoc cites CONTEXT decision).        |

## Final Tokenization Regex Literals (As Committed)

```ts
const WORD_RE = /[\p{L}\p{N}]+(?:['\p{L}\p{N}]+)*/gu;
const NUMERIC_RE = /-?\d[\d,]*(?:\.\d+)?%?/g;
```

- Normalization: `s.normalize("NFKC").toLowerCase()` — applied before WORD_RE; NOT applied before NUMERIC_RE (case-irrelevant for digits, and lowercase would not remove commas).
- Thousand-comma strip on numerics: `.replace(/,/g, "")` after capture. Trailing `%` retained.
- PUA-detection: imported `puaRatio(text)` from `../triage/pua.js` (no duplication).

## Confirmation Items (per plan `<output>`)

1. **`puaRatio` import from `../triage/pua.js` worked cleanly.** Single import: `import { puaRatio } from "../triage/pua.js";`. Confirmed acyclic — `src/triage/pua.ts` has zero project imports (RESEARCH Assumption A5 holds). Typecheck + lint pass on the import.

2. **No `pageContent.source` branching in production logic.** `grep -n 'pageContent\.source' src/validate/validate-page.ts` returns one match — in the JSDoc header comment that *documents* the source-blind invariant. Zero matches in decision-making code. Source-blindness test (case 13) confirms identical `ValidationResult` whether `pc.source: "llm"` or `pc.source: "deterministic"`.

3. **No defensive guards needed beyond what was planned.** The never-throws fuzz tests (#14 — empty AST, #15 — 10k-word lorem, plus extra paragraph-with-zero-runs and all-numeric tests) all passed without surgery. The flattener's `?? ""` / `?? []` guards on `runs` / `items` / `rows` / `cells` were anticipated; they were exercised only by the "paragraph with zero runs" test (and did not throw).

4. **No `pdfjs-dist` or `@langchain/*` imports anywhere in `src/validate/`.** Verified by `grep -rE 'pdfjs-dist|@langchain' src/validate/` → 0 matches. Proves Wave 1 parallelism: plan 04-02 builds independently of plan 04-01.

5. **`src/index.ts` untouched.** `grep -c 'src/validate' src/index.ts` returns 0. Phase 5 owns public-surface decisions.

## Test Results

```
pnpm test          → 24 files, 181 tests, all passing.
pnpm typecheck     → clean (tsc --noEmit on src + tsconfig.test.json).
pnpm lint          → 0 errors, 0 warnings (biome check exit 0).
```

## Requirements Coverage

| Req ID | Coverage |
| ------ | -------- |
| VAL-01 | 4 metrics computed in one call: happy-path test + 4 individual failure tests (recall-drop, LCS-reorder, numeric-mismatch, length-low + length-high). |
| VAL-02 | Empty (incl. whitespace-only) skip; PUA > 0.02 skip; PUA == 0.02 NOT skipped (strict `>`). 4 dedicated tests. |
| VAL-03 | Never-throws fuzz (empty AST, 10k-word lorem, zero-run paragraph, all-numeric) — 4 tests. Defensive `?? []` / `?? ""` guards in the flattener. |
| VAL-05 | `minRecall` override test + `lengthRatioRange` tight-range override test; both flip `ok` from one value to the other on identical inputs. |

## Plan Verification Items

| # | Verification item                                                | Status |
| - | ---------------------------------------------------------------- | ------ |
| 1 | `pnpm test -- src/validate` ≥ 16+12 tests passing                | ✓ 31/31 (19 + 12) |
| 2 | Source-blindness: 0 `pageContent.source` in production logic     | ✓ only in JSDoc |
| 3 | No public surface leak: `src/validate` not in `src/index.ts`     | ✓ |
| 4 | No LLM coupling: no `@langchain` / `@anthropic-ai` in `src/validate/` | ✓ |
| 5 | No pdfjs coupling: no `pdfjs-dist` in `src/validate/`            | ✓ |
| 6 | Flag-don't-fail invariant: never-throws tests pass               | ✓ |
| 7 | Threshold defaults `0.9`, `0.7`, `1.3` present + overrides flip outcome | ✓ |
| 8 | Skip rules: empty + whitespace + PUA-boundary covered            | ✓ |

## Deviations from Plan

None. The plan executed exactly as written. The `<action>` template's "all-empty-but-shaped" `checks` shape for the skip-path was implemented verbatim via a small `skipResult()` factory; the LCS DP and `multisetEqual` helpers were implemented per the plan's behavior description with standard idioms (two rolling Int32Array rows; Map<string, number> count compare with early `length !== length` short-circuit).

Two minor in-line refinements (no deviation):

1. The "rotating rows" in `lcsLength` zero-fill the row about to be overwritten on each iteration — guarantees correctness when token streams are short relative to typed-array reuse (defensive, costs O(n)).
2. The `collectBlocks` recursion has an explicit `default` branch (no `assertNever` — Phase 4 stays flag-don't-fail; unknown variants are silently skipped, consistent with VAL-03).

## Self-Check

Files exist:
- `src/validate/tokenize.ts` ✓
- `src/validate/tokenize.test.ts` ✓
- `src/validate/validate-page.ts` ✓
- `src/validate/validate-page.test.ts` ✓
- `src/validate/index.ts` ✓

Commits exist on `worktree-agent-a23a2e7552ee7b5e2`:
- `d50bd73` feat(04-02): add validator tokenizer primitives ✓
- `355290d` feat(04-02): add validatePage faithfulness validator + barrel ✓

## Self-Check: PASSED
