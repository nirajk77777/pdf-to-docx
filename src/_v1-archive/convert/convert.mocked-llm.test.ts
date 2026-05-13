// Integration test for convert() with a mocked ChatAnthropic — proves:
//   - alwaysLLM routes every page to the LLM and totals add up.
//   - Exactly one DPI-bump retry on validation failure (ORCH-03).
//   - When retry also fails, page is flagged and NO third LLM call is made.
//   - Bounded concurrency: max in-flight ≤ opts.llm.concurrency (ORCH-02).
//
// Mocks @langchain/anthropic BEFORE importing the SUT so createAnthropicChatModel
// resolves to the fake; mocks validate/index.js to force ok=false on demand.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockInvoke = vi.fn();
vi.mock("@langchain/anthropic", () => {
  class FakeChatAnthropic {
    bindTools(..._args: unknown[]) {
      return { invoke: mockInvoke };
    }
    invoke(...args: unknown[]) {
      return mockInvoke(...args);
    }
  }
  return { ChatAnthropic: FakeChatAnthropic };
});

const mockOpenAIInvoke = vi.fn();
const mockOpenAIBindTools = vi.fn();
vi.mock("@langchain/openai", () => {
  class FakeChatOpenAI {
    bindTools(...args: unknown[]) {
      mockOpenAIBindTools(...args);
      return { invoke: mockOpenAIInvoke };
    }
    invoke(...args: unknown[]) {
      return mockOpenAIInvoke(...args);
    }
  }
  return { ChatOpenAI: FakeChatOpenAI };
});

vi.mock("../validate/index.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../validate/index.js")>();
  return { ...original, validatePage: vi.fn() };
});

import { convert } from "../convert.js";
import { validatePage } from "../validate/index.js";

const vpMock = validatePage as unknown as ReturnType<typeof vi.fn>;

const FIXTURE = path.resolve(
  import.meta.dirname,
  "../../tests/fixtures/pdf/deterministic-showcase.pdf",
);

let work: string;
beforeAll(() => {
  work = mkdtempSync(path.join(tmpdir(), "p2d-mocked-"));
});
afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const ORIGINAL_KEY = process.env["ANTHROPIC_API_KEY"];
const ORIGINAL_OPENAI_KEY = process.env["OPENAI_API_KEY"];
beforeEach(() => {
  vi.clearAllMocks();
  process.env["ANTHROPIC_API_KEY"] = "test-key-mock";
  process.env["OPENAI_API_KEY"] = "test-openai-key-mock";
});
afterEach(() => {
  if (ORIGINAL_KEY === undefined) delete process.env["ANTHROPIC_API_KEY"];
  else process.env["ANTHROPIC_API_KEY"] = ORIGINAL_KEY;
  if (ORIGINAL_OPENAI_KEY === undefined) delete process.env["OPENAI_API_KEY"];
  else process.env["OPENAI_API_KEY"] = ORIGINAL_OPENAI_KEY;
});

function queueLlmResponse(label = "mocked content") {
  mockInvoke.mockResolvedValueOnce({
    tool_calls: [
      {
        name: "submit_page",
        args: { blocks: [{ type: "paragraph", runs: [{ text: label }] }] },
      },
    ],
  });
}

describe("convert (mocked LLM)", () => {
  it("alwaysLLM: routes every page to LLM and returns expected RunReport totals", async () => {
    const out = path.join(work, "alwaysLlm.docx");
    vpMock.mockReturnValue({ ok: true, reasons: [], checks: {} });
    for (let i = 0; i < 10; i++) queueLlmResponse();

    const report = await convert(FIXTURE, out, { alwaysLLM: true });
    expect(report.pagesLlm).toBe(report.pagesTotal);
    expect(report.pagesDeterministic).toBe(0);
    expect(report.pagesFlagged).toEqual([]);
    expect(report.pagesRetried).toEqual([]);
    expect(mockInvoke).toHaveBeenCalledTimes(report.pagesTotal);
  });

  it("retries exactly once on validation failure (ORCH-03)", async () => {
    const out = path.join(work, "retry.docx");
    // Single page restricts the test to one retry interaction.
    vpMock
      .mockReturnValueOnce({ ok: false, reasons: ["recall_low"], checks: {} })
      .mockReturnValueOnce({ ok: true, reasons: [], checks: {} });
    queueLlmResponse("attempt-1");
    queueLlmResponse("attempt-2");

    const report = await convert(FIXTURE, out, {
      alwaysLLM: true,
      pages: "1",
    });
    expect(report.pagesTotal).toBe(1);
    expect(report.pagesLlm).toBe(1);
    expect(report.pagesRetried).toEqual([1]);
    expect(report.pagesFlagged).toEqual([]);
    expect(mockInvoke).toHaveBeenCalledTimes(2);
  });

  it("flags a page when retry also fails — NO second retry", async () => {
    const out = path.join(work, "flagged.docx");
    vpMock.mockReturnValue({ ok: false, reasons: ["recall_low"], checks: {} });
    queueLlmResponse("attempt-1");
    queueLlmResponse("attempt-2");
    // Any third call would resolve to undefined and surface as an error.

    const report = await convert(FIXTURE, out, {
      alwaysLLM: true,
      pages: "1",
    });
    expect(report.pagesRetried).toEqual([1]);
    expect(report.pagesFlagged).toEqual([1]);
    expect(mockInvoke).toHaveBeenCalledTimes(2);
  });

  it("routes to OpenAI factory when opts.llm.provider === 'openai' and passes SUBMIT_PAGE_TOOL_OPENAI to bindTools", async () => {
    const out = path.join(work, "openai.docx");
    vpMock.mockReturnValue({ ok: true, reasons: [], checks: {} });
    mockOpenAIInvoke.mockResolvedValue({
      tool_calls: [
        {
          name: "submit_page",
          args: { blocks: [{ type: "paragraph", runs: [{ text: "openai-route" }] }] },
        },
      ],
    });

    const report = await convert(FIXTURE, out, {
      alwaysLLM: true,
      pages: "1",
      llm: { provider: "openai", openai: { apiKey: "k" } },
    });

    expect(report.pagesLlm).toBe(1);
    // Anthropic mock was NOT used
    expect(mockInvoke).not.toHaveBeenCalled();
    // OpenAI bindTools received SUBMIT_PAGE_TOOL_OPENAI (strict-shaped tool)
    expect(mockOpenAIBindTools).toHaveBeenCalled();
    const tools = mockOpenAIBindTools.mock.calls[0]?.[0] as Array<Record<string, unknown>>;
    expect(tools?.[0]?.["name"]).toBe("submit_page");
    expect(tools?.[0]?.["strict"]).toBe(true);
    expect(
      (tools?.[0]?.["schema"] as Record<string, unknown> | undefined)?.["additionalProperties"],
    ).toBe(false);
  });

  it("routes to Anthropic factory by default (no provider field) — OpenAI mock untouched", async () => {
    const out = path.join(work, "default.docx");
    vpMock.mockReturnValue({ ok: true, reasons: [], checks: {} });
    queueLlmResponse("default-route");

    const report = await convert(FIXTURE, out, {
      alwaysLLM: true,
      pages: "1",
    });

    expect(report.pagesLlm).toBe(1);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockOpenAIInvoke).not.toHaveBeenCalled();
    expect(mockOpenAIBindTools).not.toHaveBeenCalled();
  });

  it("RunReport.pages surfaces per-page details (pageNumber, strategy, confidence, flags, reasons)", async () => {
    const out = path.join(work, "pages-detail.docx");
    vpMock.mockReturnValue({ ok: true, reasons: [], checks: {} });
    queueLlmResponse("p1");
    queueLlmResponse("p2");

    const report = await convert(FIXTURE, out, { alwaysLLM: true });
    expect(Array.isArray(report.pages)).toBe(true);
    expect(report.pages.length).toBe(report.pagesTotal);
    const p0 = report.pages[0];
    expect(p0).toMatchObject({
      pageNumber: expect.any(Number),
      strategy: expect.stringMatching(/deterministic|llm/),
      confidence: expect.any(Number),
      flags: expect.any(Array),
      reasons: expect.any(Array),
    });
  });

  it("bounded concurrency: max in-flight ≤ opts.llm.concurrency", async () => {
    const out = path.join(work, "conc.docx");
    vpMock.mockReturnValue({ ok: true, reasons: [], checks: {} });

    let inflight = 0;
    let maxInflight = 0;
    mockInvoke.mockImplementation(async () => {
      inflight++;
      maxInflight = Math.max(maxInflight, inflight);
      await new Promise((r) => setTimeout(r, 20));
      inflight--;
      return {
        tool_calls: [
          {
            name: "submit_page",
            args: { blocks: [{ type: "paragraph", runs: [{ text: "x" }] }] },
          },
        ],
      };
    });

    // Fixture has 2 pages; concurrency:1 forces strict serialization,
    // which is a cleaner cap-at-the-limiter assertion than concurrency:2
    // when only 2 pages exist (where ≤2 is trivially true).
    const report = await convert(FIXTURE, out, {
      alwaysLLM: true,
      llm: { concurrency: 1 },
    });
    expect(maxInflight).toBeLessThanOrEqual(1);
    expect(report.pagesLlm).toBe(report.pagesTotal);
  });
});
