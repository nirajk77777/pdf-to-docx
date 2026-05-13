---
phase: 05
slug: orchestration
status: verified
threats_open: 0
asvs_level: 1
created: 2026-05-13
---

# Phase 05 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| caller → `convert(input, output, options)` | User-supplied `ConvertOptions`; Zod-validated at entry. Path traversal is caller's responsibility. | options object, input/output paths |
| `options.pages` string → `parsePageRange` | Untrusted caller string; bounded by `totalPages`. | page-range token string |
| `convert()` → `convertPage(model, input, { signal })` | Caller-supplied AbortSignal flows into LangChain `RunnableConfig`. | AbortSignal (no payload) |
| Vision-LLM `tool_calls` response → Zod parse | Validated by `LlmToolInput.parse` (Phase 4). | structured tool output |
| `options.llm.anthropic.apiKey` → `createAnthropicChatModel` | Secret material; must not appear in logs. | API key |
| `options.logger` → log sinks | Caller-supplied; must receive only opaque field names. | log records |

---

## Threat Register

| Threat ID | Category | Component | Disposition | Mitigation | Status |
|-----------|----------|-----------|-------------|------------|--------|
| T-05-01 | DoS / Tampering | `parsePageRange("1-99999999")` | mitigate | `end > totalPages` throws before for-loop allocates; integer-only `TOKEN_RE`; allocation bounded by `totalPages`. Evidence: `src/convert/page-range.ts:26,49,52`. | closed |
| T-05-02 | Input Validation | `ConvertOptionsSchema` user object | mitigate | Zod rejects sub-floor dpi (<72), over-ceiling (>600), non-int concurrency, non-positive timeout; `z.custom` duck-type guards `chatModel`/`logger`/`signal`. Evidence: `src/convert/options.ts:27-40,84-86,155`. | closed |
| T-05-03 | Info Disclosure | `parseConvertOptions` apiKey leak | mitigate | `parseConvertOptions` returns the `anthropic` bag opaquely; no log site introduced. apiKey only consumed by `createAnthropicChatModel`. Evidence: `src/convert/options.ts:154-192`, `src/convert.ts:106`. | closed |
| T-05-04 | Tampering | `convertPage` widened to `BaseChatModel` | accept | Caller already provides the chat model; no new surface. Phase 4's `LlmToolInput.parse` Zod check still validates structured output. Evidence: `src/convert/pipeline.ts:32`. | closed |
| T-05-05 | Info Disclosure | `config.signal` AbortSignal | accept | AbortSignal carries no payload beyond `.aborted`. Evidence: `src/convert/pipeline.ts:45,65`. | closed |
| T-05-06 | Info Disclosure | apiKey in `ctx.logger?.info` payloads | mitigate | All logger sites in `src/convert.ts` and `src/convert/pipeline.ts` log only opaque field names. Forbidden patterns `logger?.info({ options` and `logger?.info(opts`: 0 matches. Evidence: `src/convert.ts:90,136`, `src/convert/pipeline.ts:49,55,68`. | closed |
| T-05-07 | DoS | Malformed PDF input | mitigate | `openPdf` wrapped in top-level try/finally with `handle.close()`; typed `PdfOpenError`/`PdfEncryptedError` propagate. Evidence: `src/convert.ts:67-68,173-175`. | closed |
| T-05-08 | DoS | `pages: "1-N"` with N >> `handle.numPages` | mitigate | `parsePageRange` throws `InvalidPageRangeError` before any pdfjs iteration. Evidence: `src/convert.ts:70-72`. | closed |
| T-05-09 | Concurrent State Leak | Cross-call state between two `convert()` invocations | mitigate | `pLimit` constructed per-call; `RunContext` per-call literal; zero module-level `let`/`var` or `const limit = pLimit` at module scope. Evidence: `src/convert.ts:110`; grep verified. | closed |
| T-05-10 | Resource Exhaustion | Aborted convert leaves in-flight LLM calls orphaned | accept | Documented v1 behavior (RESEARCH §Pitfall 3). AbortSignal forwarded via `RunnableConfig`; `limit.clearQueue()` drops queued tasks. Phase 7 may add internal AbortController. Evidence: `src/convert.ts:111-114`. | closed |

*Status: open · closed*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-05-01 | T-05-04 | Widening `convertPage`'s model param to `BaseChatModel` introduces no new tampering surface — caller already supplies the chat model and could already mock it. Phase 4's `LlmToolInput.parse` continues to validate the structured tool output. | gsd-security-auditor | 2026-05-13 |
| AR-05-02 | T-05-05 | `AbortSignal` carries no payload beyond the `.aborted` flag; no info-disclosure vector. | gsd-security-auditor | 2026-05-13 |
| AR-05-03 | T-05-10 | Accepted v1 behavior per RESEARCH §Pitfall 3 — on `Promise.all` rejection, in-flight LangChain `invoke` calls may continue billing until the SDK observes the forwarded signal. Mitigation deferred to Phase 7 (internal AbortController). | gsd-security-auditor | 2026-05-13 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-05-13 | 10 | 10 | 0 | gsd-security-auditor |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-05-13
