import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock @langchain/openai before importing the SUT.
const mockInvoke = vi.fn();
const mockBindTools = vi.fn();
const ChatOpenAICtor = vi.fn();

vi.mock("@langchain/openai", () => {
  class FakeChatOpenAI {
    _cfg: unknown;
    constructor(cfg: unknown) {
      this._cfg = cfg;
      ChatOpenAICtor(cfg);
    }
    bindTools(...args: unknown[]) {
      mockBindTools(...args);
      return { invoke: mockInvoke };
    }
    invoke(...args: unknown[]) {
      return mockInvoke(...args);
    }
  }
  return { ChatOpenAI: FakeChatOpenAI };
});

import { createOpenAIChatModel, SUBMIT_PAGE_TOOL_OPENAI } from "./provider-openai.js";

const ORIGINAL_ENV_KEY = process.env["OPENAI_API_KEY"];

beforeEach(() => {
  ChatOpenAICtor.mockClear();
  mockBindTools.mockClear();
  mockInvoke.mockReset();
});

afterEach(() => {
  if (ORIGINAL_ENV_KEY === undefined) {
    delete process.env["OPENAI_API_KEY"];
  } else {
    process.env["OPENAI_API_KEY"] = ORIGINAL_ENV_KEY;
  }
});

describe("createOpenAIChatModel", () => {
  it("constructs ChatOpenAI with documented defaults when only apiKey is provided", () => {
    createOpenAIChatModel({ apiKey: "test" });
    expect(ChatOpenAICtor).toHaveBeenCalledTimes(1);
    expect(ChatOpenAICtor).toHaveBeenCalledWith({
      apiKey: "test",
      model: "gpt-4o-mini",
      maxRetries: 3,
      timeout: 120_000,
      temperature: 0,
    });
  });

  it("allows the model id to be overridden via opts.model", () => {
    createOpenAIChatModel({ apiKey: "test", model: "gpt-4o" });
    expect(ChatOpenAICtor.mock.calls[0]?.[0]).toMatchObject({ model: "gpt-4o" });
  });

  it("wires maxRetries through to ChatOpenAI", () => {
    createOpenAIChatModel({ apiKey: "test", maxRetries: 5 });
    expect(ChatOpenAICtor.mock.calls[0]?.[0]).toMatchObject({ maxRetries: 5 });
  });

  it("wires timeoutMs through top-level timeout (NOT clientOptions.timeout)", () => {
    createOpenAIChatModel({ apiKey: "test", timeoutMs: 45_000 });
    expect(ChatOpenAICtor.mock.calls[0]?.[0]).toMatchObject({ timeout: 45_000 });
  });

  it("throws a friendly error mentioning OPENAI_API_KEY when neither opt nor env is set", () => {
    delete process.env["OPENAI_API_KEY"];
    expect(() => createOpenAIChatModel()).toThrow(/OPENAI_API_KEY/);
  });

  it("falls back to process.env.OPENAI_API_KEY when opts.apiKey is absent", () => {
    process.env["OPENAI_API_KEY"] = "envtest";
    createOpenAIChatModel();
    expect(ChatOpenAICtor.mock.calls[0]?.[0]).toMatchObject({ apiKey: "envtest" });
  });
});

describe("SUBMIT_PAGE_TOOL_OPENAI", () => {
  it("has strict:true and additionalProperties:false on the root schema", () => {
    expect(SUBMIT_PAGE_TOOL_OPENAI.strict).toBe(true);
    expect(
      (SUBMIT_PAGE_TOOL_OPENAI.schema as Record<string, unknown>).additionalProperties,
    ).toBe(false);
  });

  it("description equals SUBMIT_PAGE_TOOL description verbatim (prompt parity)", async () => {
    const { SUBMIT_PAGE_TOOL } = await import("./provider-anthropic.js");
    expect(SUBMIT_PAGE_TOOL_OPENAI.description).toBe(SUBMIT_PAGE_TOOL.description);
  });

  it("has tool name 'submit_page'", () => {
    expect(SUBMIT_PAGE_TOOL_OPENAI.name).toBe("submit_page");
  });
});
