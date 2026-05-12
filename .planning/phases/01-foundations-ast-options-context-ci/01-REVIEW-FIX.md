---
phase: 01-foundations-ast-options-context-ci
fixed_at: 2026-05-12T11:06:10Z
review_path: .planning/phases/01-foundations-ast-options-context-ci/01-REVIEW.md
iteration: 1
findings_in_scope: 4
fixed: 4
skipped: 0
status: all_fixed
---

# Phase 01: Code Review Fix Report

**Fixed at:** 2026-05-12T11:06:10Z
**Source review:** .planning/phases/01-foundations-ast-options-context-ci/01-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 4
- Fixed: 4
- Skipped: 0

## Fixed Issues

### CR-01: `z.url()` accepts `javascript:`, `data:`, and `file:` schemes in `TextRun.href`

**Files modified:** `src/ast/schema.ts`
**Commit:** 2a45203
**Applied fix:** Changed `z.url().optional()` to `z.url({ protocol: /^https?$/ }).optional()` on the `href` field. The REVIEW.md suggestion used `/^https?:$/` (with trailing colon) but Zod v4 strips the trailing colon from `URL.protocol` before testing against the regex — the correct pattern is `/^https?$/`. Verified that `https://example.com` and `http://example.com` pass while `javascript:`, `data:`, and `file:` schemes are rejected.

---

### WR-01: `TableBlockInput` manual type must be kept in sync with `TableBlockSchema` — no compiler enforcement

**Files modified:** `src/ast/schema.ts`
**Commit:** 9127834
**Applied fix:** Added a bidirectional compile-time assertion immediately before `BlockSchema`:
```typescript
type _AssertTableBlockSync =
  z.infer<typeof TableBlockSchema> extends TableBlockInput
    ? TableBlockInput extends z.infer<typeof TableBlockSchema>
      ? true
      : never
    : never;
const _tableSync: _AssertTableBlockSync = true;
```
Biome formatting was applied (line-wrapping the conditional type). The assertion compiles to no runtime code and will fail to compile if either type diverges from the other.

---

### WR-02: Test files are excluded from `tsc` — `@ts-expect-error` suppressions are never type-checked

**Files modified:** `tsconfig.test.json` (new file), `package.json`
**Commit:** 77fdcde
**Applied fix:** Created `tsconfig.test.json` that extends `tsconfig.json`, includes `src/**/*` without the `*.test.ts` exclusion, and sets `noEmit: true`. Updated the `typecheck` script in `package.json` to run both: `tsc --noEmit && tsc --project tsconfig.test.json --noEmit`. Both invocations exit 0 with the current codebase.

---

### WR-03: `engine-floor.yml` missing concurrency group — redundant runs waste CI minutes

**Files modified:** `.github/workflows/engine-floor.yml`
**Commit:** ea70207
**Applied fix:** Added `concurrency` block immediately after the `permissions:` block, matching the pattern used in `ci.yml`:
```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

---

_Fixed: 2026-05-12T11:06:10Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
