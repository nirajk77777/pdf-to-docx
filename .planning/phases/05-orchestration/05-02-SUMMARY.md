---
phase: 05-orchestration
plan: 02
subsystem: llm + deterministic
tags: [orchestration, refactor, llm, deterministic]
requires:
  - Phase 4 ChatAnthropic factory + convertPage (now widened)
  - Phase 3 computeDocStats / RawPage shape
provides:
  - convertPage(model: BaseChatModel, input, config?: { signal?: AbortSignal }) — widened signature
  - computeDocStatsFromFontSizes(perPageFontSizes, opts?) — streaming-friendly sibling
  - barrel export of computeDocStatsFromFontSizes from src/deterministic/index.ts
affects:
  - Plan 05-03 (will consume both APIs to thread AbortSignal and to compute doc-stats in Pass 1 of two-pass streaming)
tech-stack:
  added: []
  patterns:
    - BaseChatModel as the LangChain.js contract (Phase 4 SC#1 — finally enforced at the convertPage boundary)
    - RunnableConfig.signal — idiomatic AbortSignal propagation via second arg to invoke
    - Projection-based stats — separate the data shape (number[][]) from the source object (RawPage[]) so streaming callers can avoid materializing every RawPage concurrently
key-files:
  created: []
  modified:
    - src/llm/provider-anthropic.ts
    - src/deterministic/doc-stats.ts
    - src/deterministic/doc-stats.test.ts
    - src/deterministic/index.ts
decisions:
  - "Runtime guard for bindTools: BaseChatModel.bindTools is typed optional in @langchain/core. Rather than casting, added a runtime check that throws a clear error if the provided model does not implement bindTools. Surfaces misuse at the convertPage boundary instead of a confusing 'undefined is not a function' deeper in the stack. (Rule 2 — auto-add missing critical correctness check.)"
  - "computeDocStats now O(N) projects p.items -> fontSizes per call. Negligible for the existing caller (single full-doc batch); Plan 03 will call computeDocStatsFromFontSizes directly with projections collected during Pass 1 to skip the extra map."
metrics:
  duration: ~6 min
  completed: 2026-05-13
---

# Phase 5 Plan 2: Upstream refactors for convert.ts — Summary

Widened `convertPage` to LangChain's `BaseChatModel` (and threaded `AbortSignal`), and extracted `computeDocStatsFromFontSizes` as a streaming-friendly sibling to `computeDocStats`. Both changes unblock Plan 05-03 (`convert.ts` orchestrator) and have zero file overlap with Plan 05-01 (Wave 1 parallel).

## What changed

### Task 1 — `src/llm/provider-anthropic.ts`

- Added `import type { BaseChatModel } from "@langchain/core/language_models/chat_models"`.
- `convertPage` parameter `model` is now `BaseChatModel` (was `ChatAnthropic`). Honors Phase 4 SC#1: "BaseChatModel is the chat-model contract callers see."
- New optional 3rd argument `config?: { signal?: AbortSignal }`. When `config.signal` is set, the SUT passes `{ signal }` as the second arg to `bound.invoke`, which LangChain's `Runnable.invoke` treats as `RunnableConfig.signal` and propagates into the Anthropic SDK's fetch call. Plan 05-03 can now thread `AbortSignal` end-to-end.
- Added a runtime guard: `if (typeof model.bindTools !== "function") throw ...`. `BaseChatModel.bindTools` is typed optional; the guard converts type-erasure into a clear runtime error if a caller passes a chat model that does not support tool-binding.
- `createAnthropicChatModel`, `SUBMIT_PAGE_TOOL`, `AnthropicOpts`, the system prompt, the Zod parse, and the AST mapping are all unchanged.

### Task 2 — `src/deterministic/doc-stats.ts` + barrel + tests (TDD)

- New `computeDocStatsFromFontSizes(perPageFontSizes: ReadonlyArray<ReadonlyArray<number>>, opts?) → DocStats` — canonical implementation. Same filtering (finite, > 0), same median, same rarity/factor heading-candidate selection, same descending sort, same cap by `maxHeadingLevels`.
- `computeDocStats(pages, opts)` becomes a 3-line wrapper that maps `RawPage[]` → `number[][]` (via `p.items.map(it => it.fontSize)`) and delegates. Bit-for-bit identical output for every existing input.
- Barrel re-export added to `src/deterministic/index.ts`.
- Added 4 new tests (RED then GREEN): equivalence to `computeDocStats`, empty-input zeros, non-finite filtering, opts overrides + descending order + maxLevels cap. All 5 original `computeDocStats` tests still pass without modification.

## Verification

| Check | Result |
|---|---|
| `pnpm typecheck` (root + tests) | clean |
| `vitest run src/llm/provider-anthropic.test.ts` | 9/9 pass |
| `vitest run src/deterministic/` | all green incl. 4 new tests |
| `vitest run src/pipeline/run-deterministic.test.ts` | green (Phase 3 caller still works) |
| Full repo `vitest run` | **222 passed, 1 skipped, 0 failed** |

## Acceptance criteria

Task 1:
- `grep -c 'import type { BaseChatModel } from "@langchain/core/language_models/chat_models"' src/llm/provider-anthropic.ts` == 1 ✓
- `grep -c 'model: BaseChatModel' src/llm/provider-anthropic.ts` == 1 ✓
- `config?: { signal?: AbortSignal }` present ✓
- `invokeConfig` present ✓
- `model: ChatAnthropic` count in convertPage signature == 0 ✓ (ChatAnthropic import retained for factory only)
- Tests + typecheck green ✓

Task 2:
- `grep -c 'export function computeDocStatsFromFontSizes' src/deterministic/doc-stats.ts` == 1 ✓
- `grep -c 'export function computeDocStats' src/deterministic/doc-stats.ts` == 1 ✓
- `grep -c 'return computeDocStatsFromFontSizes' src/deterministic/doc-stats.ts` == 1 ✓
- Barrel exports new symbol ✓
- All deterministic tests pass (including 4 new) ✓
- Phase 3 pipeline test green ✓

## Commits

| Hash | Type | Message |
|---|---|---|
| `94e55ee` | refactor | widen convertPage to BaseChatModel + thread AbortSignal |
| `0e36d5b` | test | add failing tests for computeDocStatsFromFontSizes (RED) |
| `97ee6a0` | refactor | extract computeDocStatsFromFontSizes sibling helper (GREEN) |

## Deviations from Plan

**1. [Rule 2 — correctness] Runtime guard for `BaseChatModel.bindTools`**
- **Found during:** Task 1 typecheck
- **Issue:** Plan asserted "no cast at call site needed" but `BaseChatModel.bindTools` is declared `bindTools?(...)` (optional) in `@langchain/core@1.1.46/dist/language_models/chat_models.d.ts`. Calling `model.bindTools(...)` directly fails `tsc` with `TS18048: model.bindTools is possibly undefined`.
- **Fix:** Added a runtime guard before the call: `if (typeof model.bindTools !== "function") throw new Error(...)`. This both satisfies the type checker (narrows to a defined function) and produces a clear error message at the right boundary for any caller that passes a non-tool-binding chat model. No cast required.
- **Files modified:** `src/llm/provider-anthropic.ts`
- **Commit:** `94e55ee`

No other deviations.

## Threat Flags

None — Task 1 widening was already covered in the plan's threat register (T-05-04, T-05-05, both `accept`); no new surface introduced. The `bindTools` runtime guard tightens (not loosens) the surface.

## Self-Check: PASSED

Files exist:
- src/llm/provider-anthropic.ts — FOUND
- src/deterministic/doc-stats.ts — FOUND
- src/deterministic/index.ts — FOUND
- src/deterministic/doc-stats.test.ts — FOUND

Commits exist on `worktree-agent-aa01f460563b04dce`:
- 94e55ee — FOUND
- 0e36d5b — FOUND
- 97ee6a0 — FOUND
