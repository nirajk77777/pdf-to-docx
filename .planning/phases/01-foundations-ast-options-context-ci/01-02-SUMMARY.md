---
phase: 01-foundations-ast-options-context-ci
plan: "02"
subsystem: ast
tags: [zod, typescript, ast, discriminated-union, exhaustiveness]
dependency_graph:
  requires: ["01-01"]
  provides: ["src/ast/schema.ts", "src/ast/types.ts", "src/ast/index.ts"]
  affects: ["all downstream phases (02-generate, 03-extract, 04-llm, 05-validate, 06-convert)"]
tech_stack:
  added: ["zod v4 discriminatedUnion", "z.lazy recursive schema", "z.url() for href"]
  patterns: ["Zod-as-source-of-truth", "z.infer type derivation", "assertNever exhaustiveness"]
key_files:
  created:
    - src/ast/schema.ts
    - src/ast/types.ts
    - src/ast/index.ts
    - src/ast/schema.test.ts
    - src/ast/types.test.ts
  modified:
    - src/index.ts
decisions:
  - "z.instanceof(Uint8Array) for image data; z.toJSONSchema uses unrepresentable:'any' in Phase 1 (Phase 4 adds base64 LCD transformer)"
  - "Only BlockSchema and TableCellSchema carry z.ZodType<...> annotations; TableBlockSchema stays plain ZodObject for discriminatedUnion compatibility"
  - "z.url() used for href (not deprecated z.string().url())"
metrics:
  duration: "~10 minutes"
  completed: "2026-05-12"
  tasks: 2
  files: 6
---

# Phase 01 Plan 02: AST Schema Summary

Zod v4 discriminated-union AST schema with TypeScript types derived via z.infer and compile-time exhaustiveness proof.

## What Was Built

### Block Variants (src/ast/schema.ts:128-136)

The `BlockSchema` is a `z.discriminatedUnion("type", [...])` covering 7 variants:

| Variant | Key Fields |
|---------|-----------|
| `heading` | `level: 1..6`, `runs: TextRun[]`, `alignment?` |
| `paragraph` | `runs: TextRun[]`, `alignment?`, `indent?` |
| `list` | `ordered: boolean`, `items: { runs, level }[]` |
| `table` | `rows: { cells: { blocks: Block[], colSpan?, rowSpan?, header? }[] }[]`, `caption?` |
| `image` | `data: Uint8Array`, `mimeType: string`, `widthPt?`, `heightPt?`, `caption?` |
| `pageBreak` | (no additional fields) |
| `horizontalRule` | (no additional fields) |

### TextRun Fields (src/ast/schema.ts:5-18)

`text`, `bold?`, `italic?`, `underline?`, `strike?`, `superscript?`, `subscript?`, `fontSize?`, `fontFamily?`, `color?`, `equation?`, `href?` (via `z.url()`)

### PageContent and DocumentAST (src/ast/schema.ts:138-157)

- `PageContentSchema`: `{ pageNumber: int, blocks: Block[], source: "deterministic"|"llm", confidence: 0..1, notes?: string[] }`
- `DocumentMetadataSchema`: `{ title?, author?, subject?, keywords?: string[], creator? }`
- `DocumentASTSchema`: `{ pages: PageContent[], metadata: DocumentMetadata }`

## Exhaustiveness Proof Pattern

`assertNever` lives in `src/ast/types.ts:57`:

```ts
export function assertNever(value: never): never {
  throw new Error(`Unhandled discriminated union variant: ${JSON.stringify(value)}`);
}
```

The compile-fail fixture in `src/ast/types.test.ts:33-48` proves exhaustiveness fires:

```ts
function renderIncomplete(b: Block): string {
  switch (b.type) {
    case "heading":   return "h";
    case "paragraph": return "p";
    // Missing: list, table, image, pageBreak, horizontalRule.
    // @ts-expect-error -- incomplete switch on Block discriminant; remaining variants are not `never`.
    default:
      return assertNever(b);
  }
}
```

The `@ts-expect-error` is required — if TypeScript stops seeing `b` as non-never at the default branch, it will flag the `@ts-expect-error` as unused, alerting the developer that exhaustiveness has been broken.

**Downstream code consuming `Block` MUST follow this pattern** in every switch/match over `b.type`.

## z.toJSONSchema Output Shape (Phase 4 Starting Point)

Called as `z.toJSONSchema(BlockSchema, { unrepresentable: "any" })` (the `unrepresentable: "any"` maps `z.instanceof(Uint8Array)` to `{}` until Phase 4 substitutes a base64 string schema):

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "oneOf": [
    {
      "type": "object",
      "properties": {
        "type": { "type": "string", "const": "heading" },
        "level": {
          "anyOf": [
            { "type": "number", "const": 1 },
            { "type": "number", "const": 2 },
            { "type": "number", "const": 3 },
            { "type": "number", "const": 4 },
            { "type": "number", "const": 5 },
            { "type": "number", "const": 6 }
          ]
        },
        "runs": { "type": "array", "items": { "type": "object", "properties": { "text": { "type": "string" }, "bold": { "type": "boolean" } /* ... */ } } },
        "alignment": { "type": "string", "enum": ["left", "center", "right", "justify"] }
      },
      "required": ["type", "level", "runs"]
    }
    /* ... paragraph, list, table, image, pageBreak, horizontalRule variants ... */
  ]
}
```

Phase 4's LCD transformer will need to:
1. Strip `oneOf`/`anyOf`/`$ref`/recursive cycles (Anthropic/OpenAI/Gemini tool APIs reject these)
2. Substitute `{}` image.data → `{ "type": "string", "contentEncoding": "base64" }`
3. Flatten the discriminated union to individual schemas passed per-provider tool call

## Public Exports from src/index.ts

```
export { type Alignment, AlignmentSchema, type Block, BlockSchema,
  type DocumentAST, DocumentASTSchema, type DocumentMetadata, DocumentMetadataSchema,
  type HeadingBlock, HeadingBlockSchema, type HorizontalRuleBlock, HorizontalRuleBlockSchema,
  type ImageBlock, ImageBlockSchema, type ListBlock, ListBlockSchema,
  type ListItem, ListItemSchema, type PageBreakBlock, PageBreakBlockSchema,
  type PageContent, PageContentSchema, type ParagraphBlock, ParagraphBlockSchema,
  type TableBlock, TableBlockSchema, type TableCell, TableCellSchema,
  type TableRow, TableRowSchema, type TextRun, TextRunSchema, assertNever };
```

## Critical Typing Pattern

Only two schemas carry `z.ZodType<...>` annotations:
- `BlockSchema: z.ZodType<BlockInput>` — terminates TypeScript inference at the recursive boundary
- `TableCellSchema: z.ZodType<{ blocks: BlockInput[]; ... }>` — because its `blocks` field is the `z.lazy` site

`TableBlockSchema` does NOT have a `z.ZodType<...>` annotation. This is intentional: `z.discriminatedUnion` requires all members to be `z.ZodObject` for static discriminator inference. Adding a `z.ZodType` annotation to `TableBlockSchema` would erase its `ZodObject` shape and break union construction at runtime.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] z.toJSONSchema fails on z.instanceof(Uint8Array)**
- **Found during:** Task 1, GREEN phase
- **Issue:** `z.toJSONSchema(BlockSchema)` throws "Custom types cannot be represented in JSON Schema" because `z.instanceof(Uint8Array)` in `ImageBlockSchema` has no JSON Schema equivalent by default
- **Fix:** Added `{ unrepresentable: "any" }` option to the test's `z.toJSONSchema` call, mapping the Uint8Array field to `{}` (any) in Phase 1. Updated comment in test to document that Phase 4's LCD transformer will substitute a base64 string schema.
- **Files modified:** `src/ast/schema.test.ts`
- **Commit:** 8ba2b90

## Self-Check: PASSED

- src/ast/schema.ts: exists, 16 exported consts, z.discriminatedUnion, z.lazy, z.url(), BlockSchema: z.ZodType<BlockInput>
- src/ast/types.ts: exists, 16 z.infer derivations, assertNever exported
- src/ast/index.ts: exists, barrel re-exporting schemas and types
- src/ast/schema.test.ts: exists, 15 tests all passing
- src/ast/types.test.ts: exists, @ts-expect-error fixture present
- src/index.ts: exports * from "./ast/index.js"
- dist/index.d.ts: exports Block (verified)
- dist/index.d.cts: exports Block (verified)
- pnpm typecheck: exit 0
- pnpm test: 20/20 tests pass
- pnpm lint: exit 0
- pnpm build: exit 0
