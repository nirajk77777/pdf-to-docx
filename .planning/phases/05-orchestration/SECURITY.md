# SECURITY — Phase 05 (orchestration)

**ASVS Level:** default
**Closed:** 10/10
**Open:** 0
**Audit Date:** 2026-05-13

Verifies the threat register from `05-01-PLAN.md`, `05-02-PLAN.md`, and `05-03-PLAN.md`. Each mitigation has been located in the implemented code with file:line evidence. Each acceptance has been confirmed against the actual surface.

## Threat Verification

| Threat ID | Category | Disposition | Status | Evidence |
|-----------|----------|-------------|--------|----------|
| T-05-01 | DoS — `parsePageRange` unbounded ranges | mitigate | CLOSED | `src/convert/page-range.ts:26` TOKEN_RE is integer-only `^(\d+)(?:-(\d+))?$`; `:43` rejects non-integer/non-positive; `:49` `end > totalPages` throws `InvalidPageRangeError` BEFORE the iteration loop at `:52`. Allocation bounded by `totalPages`. |
| T-05-02 | Input Validation — `ConvertOptionsSchema` | mitigate | CLOSED | `src/convert/options.ts:84` `dpi` `min(72).max(600)`; `:85` `retryDpi` same range; `:86` `concurrency` `int().positive()`; `:76` `timeoutMs` `int().positive()`; `:27-40` duck-type `z.custom` guards on `chatModel`, `logger`, `signal`; entry is `ConvertOptionsSchema.parse` at `:155`. |
| T-05-03 | Info disclosure — `apiKey` in `parseConvertOptions` return | mitigate | CLOSED | `src/convert/options.ts:154-192` `parseConvertOptions` performs no logging; `apiKey` flows only through the resolved `llm.anthropic` bag and is consumed at `src/convert.ts:106` by `createAnthropicChatModel(opts.llm.anthropic)`. No logger statements in options.ts. |
| T-05-04 | Tampering — widened `BaseChatModel` param | accept | CLOSED (accepted) | Acceptance rationale matches: `src/convert/pipeline.ts:32` `processLlmPage` takes `model: BaseChatModel` supplied by caller; `LlmToolInput.parse` still enforced in Phase 4 `convertPage` (`src/llm/provider-anthropic.ts`, imported at `pipeline.ts:18`). No new surface beyond what caller already controlled. Documented in this SECURITY.md accepted risks section below. |
| T-05-05 | Info disclosure — `config.signal` AbortSignal | accept | CLOSED (accepted) | AbortSignal has no payload beyond `.aborted`. Forwarded at `src/convert/pipeline.ts:45,65` and listened at `src/convert.ts:114`. No signal payload to leak. Documented accepted risk below. |
| T-05-06 | Info disclosure — `apiKey` accidentally logged | mitigate | CLOSED | Grep of `src/convert.ts` and `src/convert/pipeline.ts` for forbidden patterns `logger?.info({ options` and `logger?.info(opts` returns ZERO matches. All `ctx.logger?.info` call sites log only opaque field names: `src/convert.ts:90-98` (`{ page, strategy, reasons, signals }`); `src/convert.ts:136` (`{ page, confidence }`); `src/convert/pipeline.ts:49` (`{ page, dpi, validated }`); `:55` (`{ page, dpi, ok, reasons }`); `:68-70` (`{ page, dpi, ok, reasons, retry }`). No occurrence of `apiKey`, `anthropic`, or `options` in log payloads. |
| T-05-07 | DoS — Malformed PDF | mitigate | CLOSED | `src/convert.ts:67` `await openPdf(input)` — return value bound to `handle`; `:68` `try {` opens; `:173-175` top-level `finally { await handle.close(); }` ensures cleanup even if early throw. Typed errors from Phase 2 (`PdfOpenError`/`PdfEncryptedError`) propagate to caller. |
| T-05-08 | DoS — `pages: "1-N"` with N >> numPages | mitigate | CLOSED | `src/convert.ts:70-72` `parsePageRange(opts.pages, handle.numPages)` is called before any iteration; `src/convert/page-range.ts:49` throws `InvalidPageRangeError` when `end > totalPages` BEFORE the allocation loop. No pdfjs render/extract calls occur before this check. |
| T-05-09 | Concurrent state leak — two `convert()` calls | mitigate | CLOSED | `src/convert.ts:110` `const limit = pLimit(opts.llm.concurrency);` is inside `convert()`, not at module scope. Grep of `src/convert.ts` for `^const limit = pLimit` returns ZERO matches (module scope). Grep for `^(let|var) ` at module scope returns ZERO matches. `RunContext` constructed per-call at `:55-57`. Structural isolation verified. |
| T-05-10 | Resource exhaustion — aborted call orphans LLM | accept | CLOSED (accepted) | Acceptance rationale matches code: `src/convert.ts:111-114` registers abort handler that calls `limit.clearQueue()` (drops queued tasks); `src/convert/pipeline.ts:45,65` forwards `ctx.signal` into `convertPage` via RunnableConfig; in-flight `Promise.all` orphans are documented v1 behavior per RESEARCH §Pitfall 3. Documented accepted risk below. |

## Accepted Risks Log

The following threats are dispositioned `accept` per the phase plan; verified that the code matches the acceptance rationale (no surprise unmitigated path).

- **T-05-04 — Widened `BaseChatModel` parameter.** Caller already provides the chat-model instance; widening to `BaseChatModel` only changes type ergonomics. Runtime validation of LLM tool-call output remains enforced by Phase 4 `LlmToolInput.parse` inside `convertPage`. No new attack surface.
- **T-05-05 — `AbortSignal` flow.** `AbortSignal` exposes only `.aborted` and event listeners; no payload exists that could carry sensitive data. Forwarded via RunnableConfig only.
- **T-05-10 — Orphaned in-flight LLM calls on abort.** `convert()` registers `limit.clearQueue()` on abort to drop queued tasks and forwards `signal` into each `convertPage` invocation. In-flight invocations may continue (and be billed) until the underlying LangChain provider observes the signal. This is accepted v1 behavior per RESEARCH §Pitfall 3; Phase 7 may add internal AbortController.

## Unregistered Flags

None. All three plan summaries (`05-01-SUMMARY.md`, `05-02-SUMMARY.md`, `05-03-SUMMARY.md`) declare `## Threat Flags: None` and state explicitly that surface introduced was already enumerated in the plan threat register.

## Verification Commands Executed

```
grep -nE "logger\?\.info\(\{ options|logger\?\.info\(opts" src/convert.ts src/convert/pipeline.ts
  → 0 matches (T-05-06 forbidden patterns clean)

grep -nE "^const limit = pLimit" src/convert.ts
  → 0 matches (T-05-09 module-scope concurrency limiter absent — correct)

grep -nE "^(let|var) " src/convert.ts
  → 0 matches (T-05-09 module-scope mutable state absent)

grep -n "apiKey\|anthropic" src/convert.ts src/convert/pipeline.ts src/convert/options.ts | grep -i "log\|info"
  → 0 matches (no apiKey/anthropic objects flow into any logger call)
```

## Files Audited (read-only)

- `src/convert.ts`
- `src/convert/pipeline.ts`
- `src/convert/page-range.ts`
- `src/convert/options.ts`
- `src/convert/run-context.ts`

## Result

**SECURED** — All 10 threats closed (7 mitigate verified in code; 3 accept verified against code reality). No unregistered new attack surface. Phase 05 cleared for ship.
