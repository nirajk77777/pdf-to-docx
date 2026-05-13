import { describe, expect, it } from "vitest";
import { CONVERT_DEFAULTS, ConvertOptionsSchema, parseConvertOptions } from "./options.js";

describe("parseConvertOptions — defaults", () => {
  it("returns defaults for undefined input", () => {
    const p = parseConvertOptions(undefined);
    expect(p.llm.dpi).toBe(200);
    expect(p.llm.retryDpi).toBe(300);
    expect(p.llm.concurrency).toBe(4);
    expect(p.alwaysLLM).toBe(false);
    expect(p.noLLM).toBe(false);
    expect(p.noValidate).toBe(false);
    expect(p.validate.minRecall).toBe(0.9);
    expect(p.validate.minLcs).toBe(0.7);
    expect(p.validate.lengthRatioRange).toEqual([0.7, 1.3]);
  });

  it("treats empty object the same as undefined", () => {
    const a = parseConvertOptions({});
    const b = parseConvertOptions(undefined);
    expect(a).toEqual(b);
  });
});

describe("parseConvertOptions — deep merge", () => {
  it("user dpi keeps default retryDpi and concurrency", () => {
    const p = parseConvertOptions({ llm: { dpi: 300 } });
    expect(p.llm.dpi).toBe(300);
    expect(p.llm.retryDpi).toBe(300); // default
    expect(p.llm.concurrency).toBe(4); // default
  });

  it("user triage key preserves other triage defaults", () => {
    const p = parseConvertOptions({ triage: { puaRatioThreshold: 0.05 } });
    expect(p.triage.puaRatioThreshold).toBe(0.05);
    expect(p.triage.maxTextItemsForScanned).toBe(CONVERT_DEFAULTS.triage.maxTextItemsForScanned);
    expect(p.triage.minColumnsForLLM).toBe(CONVERT_DEFAULTS.triage.minColumnsForLLM);
  });

  it("user validate.minRecall preserves minLcs and lengthRatioRange defaults", () => {
    const p = parseConvertOptions({ validate: { minRecall: 0.95 } });
    expect(p.validate.minRecall).toBe(0.95);
    expect(p.validate.minLcs).toBe(0.7);
    expect(p.validate.lengthRatioRange).toEqual([0.7, 1.3]);
  });

  it("lengthRatioRange tuple is replaced atomically", () => {
    const p = parseConvertOptions({ validate: { lengthRatioRange: [0.8, 1.2] } });
    expect(p.validate.lengthRatioRange).toEqual([0.8, 1.2]);
    expect(p.validate.minRecall).toBe(0.9);
    expect(p.validate.minLcs).toBe(0.7);
  });

  it("passes pages spec through unchanged (parser called separately)", () => {
    const p = parseConvertOptions({ pages: "1-5" });
    expect(p.pages).toBe("1-5");
  });

  it("accepts a duck-typed chatModel", () => {
    const fake = { invoke: async () => undefined };
    const p = parseConvertOptions({ llm: { chatModel: fake as never } });
    expect(p.llm.chatModel).toBe(fake);
  });

  it("passes logger and signal through unchanged", () => {
    const logger = {
      info: (_o: object, _m?: string) => undefined,
      child: () => logger,
    };
    const ctrl = new AbortController();
    const p = parseConvertOptions({ logger, signal: ctrl.signal });
    expect(p.logger).toBe(logger);
    expect(p.signal).toBe(ctrl.signal);
  });
});

describe("parseConvertOptions — provider/openai", () => {
  it("accepts llm.provider === 'openai'", () => {
    const p = parseConvertOptions({ llm: { provider: "openai" } });
    expect(p.llm.provider).toBe("openai");
  });

  it("rejects unknown llm.provider value", () => {
    expect(() =>
      ConvertOptionsSchema.parse({ llm: { provider: "gemini" as never } }),
    ).toThrow();
  });

  it("round-trips llm.openai sub-bag", () => {
    const p = parseConvertOptions({
      llm: {
        openai: { apiKey: "k", model: "m", maxRetries: 2, timeoutMs: 5000 },
      },
    });
    expect(p.llm.openai).toEqual({
      apiKey: "k",
      model: "m",
      maxRetries: 2,
      timeoutMs: 5000,
    });
  });
});

describe("ConvertOptionsSchema — rejection", () => {
  it("rejects sub-floor dpi", () => {
    expect(() => ConvertOptionsSchema.parse({ llm: { dpi: 50 } })).toThrow();
  });

  it("rejects over-ceiling dpi", () => {
    expect(() => ConvertOptionsSchema.parse({ llm: { dpi: 700 } })).toThrow();
  });

  it("rejects non-positive concurrency", () => {
    expect(() => ConvertOptionsSchema.parse({ llm: { concurrency: 0 } })).toThrow();
  });

  it("rejects a non-object chatModel", () => {
    expect(() =>
      ConvertOptionsSchema.parse({ llm: { chatModel: "not-an-object" as never } }),
    ).toThrow();
  });
});
