import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock @langchain/anthropic before importing the SUT.
const mockInvoke = vi.fn();
const mockBindTools = vi.fn();
const ChatAnthropicCtor = vi.fn();

vi.mock("@langchain/anthropic", () => {
  class FakeChatAnthropic {
    _cfg: unknown;
    constructor(cfg: unknown) {
      this._cfg = cfg;
      ChatAnthropicCtor(cfg);
    }
    bindTools(...args: unknown[]) {
      mockBindTools(...args);
      return { invoke: mockInvoke };
    }
    invoke(...args: unknown[]) {
      return mockInvoke(...args);
    }
  }
  return { ChatAnthropic: FakeChatAnthropic };
});

import { convertPage, createAnthropicChatModel } from "./provider-anthropic.js";

const ORIGINAL_ENV_KEY = process.env["ANTHROPIC_API_KEY"];

beforeEach(() => {
  ChatAnthropicCtor.mockClear();
  mockBindTools.mockClear();
  mockInvoke.mockReset();
  mockInvoke.mockResolvedValue({
    tool_calls: [
      {
        name: "submit_page",
        args: { blocks: [{ type: "paragraph", runs: [{ text: "Hello world" }] }] },
      },
    ],
  });
});

afterEach(() => {
  if (ORIGINAL_ENV_KEY === undefined) {
    delete process.env["ANTHROPIC_API_KEY"];
  } else {
    process.env["ANTHROPIC_API_KEY"] = ORIGINAL_ENV_KEY;
  }
});

describe("createAnthropicChatModel", () => {
  it("constructs ChatAnthropic with documented defaults when only apiKey is provided", () => {
    createAnthropicChatModel({ apiKey: "test" });
    expect(ChatAnthropicCtor).toHaveBeenCalledTimes(1);
    expect(ChatAnthropicCtor).toHaveBeenCalledWith({
      apiKey: "test",
      model: "claude-sonnet-4-6",
      maxRetries: 3,
      clientOptions: { timeout: 120_000 },
      temperature: 0,
    });
  });

  it("allows the model id to be overridden via opts.model", () => {
    createAnthropicChatModel({ apiKey: "test", model: "claude-opus-4-1" });
    expect(ChatAnthropicCtor.mock.calls[0]?.[0]).toMatchObject({ model: "claude-opus-4-1" });
  });

  it("wires maxRetries through to ChatAnthropic (LLM-11)", () => {
    createAnthropicChatModel({ apiKey: "test", maxRetries: 5 });
    expect(ChatAnthropicCtor.mock.calls[0]?.[0]).toMatchObject({ maxRetries: 5 });
  });

  it("wires timeoutMs through clientOptions.timeout", () => {
    createAnthropicChatModel({ apiKey: "test", timeoutMs: 45_000 });
    expect(ChatAnthropicCtor.mock.calls[0]?.[0]).toMatchObject({
      clientOptions: { timeout: 45_000 },
    });
  });

  it("throws a friendly error mentioning ANTHROPIC_API_KEY when neither opt nor env is set", () => {
    delete process.env["ANTHROPIC_API_KEY"];
    expect(() => createAnthropicChatModel()).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("falls back to process.env.ANTHROPIC_API_KEY when opts.apiKey is absent", () => {
    process.env["ANTHROPIC_API_KEY"] = "envtest";
    createAnthropicChatModel();
    expect(ChatAnthropicCtor.mock.calls[0]?.[0]).toMatchObject({ apiKey: "envtest" });
  });
});

describe("convertPage", () => {
  it("forces submit_page tool_choice, invokes exactly once, returns Zod-valid PageContent", async () => {
    const model = createAnthropicChatModel({ apiKey: "test" });
    const pc = await convertPage(model, {
      pngBuffer: Buffer.from("fake-png-bytes"),
      pageNumber: 3,
    });

    expect(pc.source).toBe("llm");
    expect(pc.confidence).toBe(0.85);
    expect(pc.pageNumber).toBe(3);
    expect(pc.blocks).toEqual([{ type: "paragraph", runs: [{ text: "Hello world" }] }]);

    // bindTools was called once with the submit_page tool + tool_choice
    expect(mockBindTools).toHaveBeenCalledTimes(1);
    const [tools, kwargs] = mockBindTools.mock.calls[0] ?? [];
    expect(Array.isArray(tools)).toBe(true);
    expect((tools as Array<{ name: string }>)[0]?.name).toBe("submit_page");
    expect(kwargs).toMatchObject({ tool_choice: "submit_page" });

    // invoke called exactly once (LLM-10)
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it("throws when the LLM does not call submit_page", async () => {
    mockInvoke.mockResolvedValueOnce({ tool_calls: [] });
    const model = createAnthropicChatModel({ apiKey: "test" });
    await expect(
      convertPage(model, { pngBuffer: Buffer.from("x"), pageNumber: 1 }),
    ).rejects.toThrow(/did not call submit_page/);
  });

  it("throws (Zod parse) when tool args do not match the LCD schema (LLM-04)", async () => {
    mockInvoke.mockResolvedValueOnce({
      tool_calls: [
        {
          name: "submit_page",
          args: { blocks: [{ type: "Heading", level: 1, runs: [] }] },
        },
      ],
    });
    const model = createAnthropicChatModel({ apiKey: "test" });
    await expect(
      convertPage(model, { pngBuffer: Buffer.from("x"), pageNumber: 1 }),
    ).rejects.toThrow();
  });
});
