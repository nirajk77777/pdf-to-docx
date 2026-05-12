import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../llm/provider-anthropic.js", () => ({
  convertPage: vi.fn(),
}));
vi.mock("../validate/index.js", () => ({
  validatePage: vi.fn(),
}));

import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { PageContent } from "../ast/index.js";
import type { PdfHandle } from "../extract/index.js";
import { convertPage } from "../llm/provider-anthropic.js";
import { validatePage } from "../validate/index.js";
import { parseConvertOptions } from "./options.js";
import { processLlmPage } from "./pipeline.js";
import type { RunContext } from "./run-context.js";

const cvMock = convertPage as unknown as ReturnType<typeof vi.fn>;
const vpMock = validatePage as unknown as ReturnType<typeof vi.fn>;

// Minimal PdfHandle stand-in — processLlmPage only uses renderPage + getRawText.
const fakeHandle = {
  renderPage: vi.fn(async (_n: number, _dpi?: number) => Buffer.from("png")),
  getRawText: vi.fn(async (_n: number) => "raw text"),
} as unknown as PdfHandle;

const fakeModel = {} as BaseChatModel;

function makePc(label: string): PageContent {
  return {
    pageNumber: 1,
    blocks: [{ type: "paragraph", runs: [{ text: label }] }],
    source: "llm",
    confidence: 0.9,
  };
}

function ctxFor(
  overrides: Partial<ReturnType<typeof parseConvertOptions>> = {},
  signal?: AbortSignal,
): RunContext {
  const opts = parseConvertOptions({});
  const merged = { ...opts, ...overrides };
  return signal === undefined
    ? { options: merged }
    : { options: merged, signal };
}

beforeEach(() => {
  vi.clearAllMocks();
  (fakeHandle.renderPage as ReturnType<typeof vi.fn>).mockImplementation(
    async () => Buffer.from("png"),
  );
  (fakeHandle.getRawText as ReturnType<typeof vi.fn>).mockResolvedValue(
    "raw text",
  );
});

describe("processLlmPage", () => {
  it("success on first try → not flagged, not retried; convertPage + renderPage called once", async () => {
    cvMock.mockResolvedValueOnce(makePc("attempt-1"));
    vpMock.mockReturnValueOnce({ ok: true, reasons: [], checks: {} });

    const result = await processLlmPage(ctxFor(), fakeHandle, 7, fakeModel);

    expect(result.flagged).toBe(false);
    expect(result.retried).toBe(false);
    expect(result.pc.blocks[0]).toMatchObject({
      runs: [{ text: "attempt-1" }],
    });
    expect(cvMock).toHaveBeenCalledTimes(1);
    expect(fakeHandle.renderPage).toHaveBeenCalledTimes(1);
    // dpi is the default 200.
    expect(fakeHandle.renderPage).toHaveBeenCalledWith(7, 200);
    expect(vpMock).toHaveBeenCalledTimes(1);
  });

  it("validation fails then passes on retry → not flagged, retried, retry pc replaces", async () => {
    cvMock
      .mockResolvedValueOnce(makePc("attempt-1"))
      .mockResolvedValueOnce(makePc("attempt-2"));
    vpMock
      .mockReturnValueOnce({ ok: false, reasons: ["recall_low"], checks: {} })
      .mockReturnValueOnce({ ok: true, reasons: [], checks: {} });

    const result = await processLlmPage(ctxFor(), fakeHandle, 3, fakeModel);

    expect(result.retried).toBe(true);
    expect(result.flagged).toBe(false);
    expect(result.pc.blocks[0]).toMatchObject({
      runs: [{ text: "attempt-2" }],
    });
    expect(cvMock).toHaveBeenCalledTimes(2);
    expect(fakeHandle.renderPage).toHaveBeenCalledTimes(2);
    // Second render at retryDpi (default 300).
    expect(fakeHandle.renderPage).toHaveBeenNthCalledWith(1, 3, 200);
    expect(fakeHandle.renderPage).toHaveBeenNthCalledWith(2, 3, 300);
    expect(vpMock).toHaveBeenCalledTimes(2);
  });

  it("retry also fails → flagged=true, retried=true; NO third attempt; pc is second attempt", async () => {
    cvMock
      .mockResolvedValueOnce(makePc("attempt-1"))
      .mockResolvedValueOnce(makePc("attempt-2"));
    vpMock
      .mockReturnValueOnce({ ok: false, reasons: ["recall_low"], checks: {} })
      .mockReturnValueOnce({ ok: false, reasons: ["lcs_low"], checks: {} });

    const result = await processLlmPage(ctxFor(), fakeHandle, 2, fakeModel);

    expect(result.flagged).toBe(true);
    expect(result.retried).toBe(true);
    expect(result.pc.blocks[0]).toMatchObject({
      runs: [{ text: "attempt-2" }],
    });
    expect(cvMock).toHaveBeenCalledTimes(2);
    expect(vpMock).toHaveBeenCalledTimes(2);
  });

  it("noValidate=true → no validatePage call, no retry, returns first attempt", async () => {
    cvMock.mockResolvedValueOnce(makePc("attempt-1"));

    const result = await processLlmPage(
      ctxFor({ noValidate: true }),
      fakeHandle,
      1,
      fakeModel,
    );

    expect(result.flagged).toBe(false);
    expect(result.retried).toBe(false);
    expect(cvMock).toHaveBeenCalledTimes(1);
    expect(vpMock).not.toHaveBeenCalled();
    expect(fakeHandle.getRawText).not.toHaveBeenCalled();
  });

  it("aborted signal at entry → throws AbortError; no convertPage call", async () => {
    const ac = new AbortController();
    ac.abort(new Error("aborted-before-entry"));

    await expect(
      processLlmPage(ctxFor({}, ac.signal), fakeHandle, 1, fakeModel),
    ).rejects.toThrow();
    expect(cvMock).not.toHaveBeenCalled();
  });

  it("convertPage throws → error propagates; no validation; no retry", async () => {
    cvMock.mockRejectedValueOnce(new Error("upstream-llm-error"));

    await expect(
      processLlmPage(ctxFor(), fakeHandle, 1, fakeModel),
    ).rejects.toThrow(/upstream-llm-error/);
    expect(cvMock).toHaveBeenCalledTimes(1);
    expect(vpMock).not.toHaveBeenCalled();
  });
});
