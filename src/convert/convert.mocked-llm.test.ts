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
beforeEach(() => {
  vi.clearAllMocks();
  process.env["ANTHROPIC_API_KEY"] = "test-key-mock";
});
afterEach(() => {
  if (ORIGINAL_KEY === undefined) delete process.env["ANTHROPIC_API_KEY"];
  else process.env["ANTHROPIC_API_KEY"] = ORIGINAL_KEY;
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
