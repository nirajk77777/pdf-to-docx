---
phase: 01-foundations-ast-options-context-ci
reviewed: 2026-05-12T00:00:00Z
depth: standard
files_reviewed: 19
files_reviewed_list:
  - .changeset/config.json
  - .github/dependabot.yml
  - .github/workflows/ci.yml
  - .github/workflows/engine-floor.yml
  - .gitignore
  - .npmrc
  - LICENSE
  - biome.json
  - package.json
  - src/ast/index.ts
  - src/ast/schema.test.ts
  - src/ast/schema.ts
  - src/ast/types.test.ts
  - src/ast/types.ts
  - src/index.ts
  - src/smoke.test.ts
  - tsconfig.json
  - tsdown.config.ts
  - vitest.config.ts
findings:
  critical: 1
  warning: 3
  info: 2
  total: 6
status: fixed
---

# Phase 01: Code Review Report

**Reviewed:** 2026-05-12T00:00:00Z
**Depth:** standard
**Files Reviewed:** 19
**Status:** issues_found

## Summary

Phase 1 delivers the project scaffold: AST schema and derived TypeScript types, Zod-powered runtime validation, a barrel export, CI/CD workflows, and build/lint/test tooling configuration. The overall structure is solid — tsconfig strictness flags are well-chosen, the dual-publish exports map is correct, and the CI matrix covers the required OS/Node combinations with pinned action SHA hashes.

One critical security defect was found: `z.url()` in Zod v4 delegates to the WHATWG `URL` constructor, which accepts `javascript:`, `data:`, and `file:` schemes. The `href` field in `TextRunSchema` currently allows these dangerous schemes into the validated AST. This is a blocker because the validated AST is treated as trusted data downstream — any component that renders hrefs (DOCX hyperlinks, future HTML output) will receive attacker-controlled `javascript:` payloads that passed schema validation.

Three warnings were found: a fragile manual type that must stay synchronized with the Zod schema (no compiler enforcement), `@ts-expect-error` annotations in test files that are excluded from `tsc` (so stale suppressions go undetected), and a missing concurrency group on the engine-floor workflow.

---

## Critical Issues

### CR-01 [FIXED]: `z.url()` accepts `javascript:`, `data:`, and `file:` schemes in `TextRun.href`

**File:** `src/ast/schema.ts:17`

**Issue:** `z.url()` in Zod v4 validates using the WHATWG `URL` constructor. That constructor accepts any syntactically valid URL regardless of scheme — including `javascript:alert('xss')`, `data:text/html,<script>…</script>`, and `file:///etc/passwd`. Confirmed by running the installed Zod v4 against these inputs: all return `success: true`. The `href` field on `TextRun` passes through the schema validator and lands in the in-memory AST as trusted data. Any downstream consumer that renders hrefs (the `docx` library's `HyperlinkRef`, a future HTML exporter, a preview renderer) will emit the payload without a further safety gate because the schema already blessed it. This is the standard stored-XSS/injection path via a shared data model.

**Fix:** Restrict `href` to safe, network-reachable schemes by adding a `z.url({ protocol: /^https?:$/ })` filter (Zod v4 accepts a `protocol` option) or a `.refine()` check:

```typescript
// Option A — Zod v4 protocol option (preferred, clear intent)
href: z.url({ protocol: /^https?:$/ }).optional(),

// Option B — .refine() for explicit scheme allowlist
href: z
  .url()
  .refine(
    (u) => u.startsWith("https://") || u.startsWith("http://"),
    { message: "href must use http: or https: scheme" },
  )
  .optional(),
```

---

## Warnings

### WR-01 [FIXED]: `TableBlockInput` manual type must be kept in sync with `TableBlockSchema` — no compiler enforcement

**File:** `src/ast/schema.ts:89-100`

**Issue:** `TableBlockInput` is a hand-written type that mirrors `TableBlockSchema`. This was necessary to break the recursive `z.lazy` cycle, but the two representations are now required to stay identical. If a developer adds a field to `TableBlockSchema` (e.g., `borderStyle`, `width`) but forgets to add it to `TableBlockInput`, the `z.ZodType<TableBlockInput>` annotation on `BlockSchema` will silently allow the schema to hold data that the inferred `Block` type does not reflect. TypeScript will not emit a compiler error because the annotation broadens, not narrows. The discrepancy will only surface at runtime when a consumer tries to access the undeclared field.

**Fix:** Add an exhaustiveness assertion immediately after `TableBlockSchema` to ensure the two stay in sync at compile time:

```typescript
// Place immediately after TableBlockSchema definition:
import type { z } from "zod";

// This line fails to compile if TableBlockSchema's inferred type diverges from TableBlockInput.
type _AssertTableBlockSync = z.infer<typeof TableBlockSchema> extends TableBlockInput
  ? TableBlockInput extends z.infer<typeof TableBlockSchema>
    ? true
    : never
  : never;
const _tableSync: _AssertTableBlockSync = true;
```

Alternatively, add a comment cross-reference and a CI lint rule to catch new fields in one without the other, but the compile-time assertion is strictly safer.

---

### WR-02 [FIXED]: Test files are excluded from `tsc` — `@ts-expect-error` suppressions are never type-checked

**File:** `tsconfig.json:24`, `src/ast/types.test.ts:50`

**Issue:** `tsconfig.json` excludes `**/*.test.ts` from compilation (`"exclude": ["dist", "node_modules", "**/*.test.ts"]`). Vitest transpiles test files with esbuild/tsx, which strips types without type-checking. The result: `@ts-expect-error` directives in test files are never validated by the TypeScript compiler. If the type error the comment suppresses is later fixed (e.g., `BlockSchema` is restructured so the incomplete switch correctly narrows to `never`), the `@ts-expect-error` becomes an unused suppression — but `tsc` will never report `error TS2578: Unused '@ts-expect-error' directive` because it never sees the file. The exhaustiveness test (`types.test.ts:33-55`) is a key correctness fixture; a stale suppression there could silently mask a regression where the check no longer fires.

**Fix:** Either enable type-checking for test files in vitest's config, or maintain a separate `tsconfig.test.json` that includes test files and is run by `typecheck`:

```jsonc
// tsconfig.test.json
{
  "extends": "./tsconfig.json",
  "include": ["src/**/*"],  // remove the *.test.ts exclusion
  "compilerOptions": {
    "noEmit": true
  }
}
```

```json
// package.json scripts:
"typecheck": "tsc --noEmit && tsc --project tsconfig.test.json --noEmit"
```

---

### WR-03 [FIXED]: `engine-floor.yml` missing concurrency group — redundant runs waste CI minutes

**File:** `.github/workflows/engine-floor.yml:1-44`

**Issue:** `ci.yml` correctly defines a concurrency group (`${{ github.workflow }}-${{ github.ref }}`) that cancels in-flight runs when a new commit is pushed to the same branch. `engine-floor.yml` has no `concurrency` key. On a busy PR with rapid commits, multiple engine-floor runs can queue up simultaneously, wasting CI minutes and blocking the merge queue. This is particularly wasteful because the job always runs on `ubuntu-latest` with no matrix.

**Fix:** Add the same concurrency pattern used in `ci.yml`:

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

---

## Info

### IN-01: `noNonNullAssertion` set to `"warn"` rather than `"error"` in biome.json

**File:** `biome.json:18`

**Issue:** The project uses strict TypeScript settings (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`). Non-null assertions (`!`) bypass all of those guarantees. Keeping the rule at `"warn"` means CI will not fail if a developer introduces a `!` assertion — it becomes easy for warnings to accumulate and be ignored.

**Fix:** Elevate to `"error"`:

```json
"style": { "noNonNullAssertion": "error" }
```

---

### IN-02: No minimum-length constraints on structural arrays in the AST schema

**File:** `src/ast/schema.ts:30, 43, 48, 115`

**Issue:** `HeadingBlockSchema.runs`, `ListBlockSchema.items`, `TableRowSchema.cells`, and `TableBlockSchema.rows` all accept empty arrays (`z.array(…)` with no `.min(1)`). A heading with no runs, a table with no rows, or a list with no items is nonsensical and will likely cause downstream DOCX generation code to produce malformed output or throw. Catching these at schema validation time is cheaper than defending against them in every consumer.

**Fix:** Add `.min(1)` to arrays that must be non-empty by definition:

```typescript
// HeadingBlockSchema
runs: z.array(TextRunSchema).min(1),

// ListBlockSchema
items: z.array(ListItemSchema).min(1),

// TableBlockSchema
rows: z.array(TableRowSchema).min(1),

// TableRowSchema
cells: z.array(TableCellSchema).min(1),
```

`ParagraphBlock.runs` is intentionally left without `.min(1)` if empty paragraphs (blank lines) are a valid document concept — but that choice should be documented.

---

_Reviewed: 2026-05-12T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
