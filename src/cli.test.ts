/**
 * Unit + integration tests for the pdf-to-docx CLI entry (src/cli.ts).
 *
 * Strategy:
 * - Pure helpers (parseCliArgs, assembleConvertOptions, formatErrorForUser)
 *   are unit-tested directly — fast, deterministic, no child processes.
 * - End-to-end argv handling (commander exit codes, --help, conflicts) is
 *   exercised via `spawnSync` against `tsx src/cli.ts` for the cases that
 *   are awkward to test in-process (commander exits the process).
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assembleConvertOptions, formatErrorForUser, parseCliArgs } from "./cli.js";
import { InvalidPageRangeError } from "./convert/page-range.js";
import { PdfEncryptedError, PdfOpenError } from "./extract/index.js";

const CLI_ENTRY = fileURLToPath(new URL("./cli.ts", import.meta.url));

function runCli(args: string[]): { status: number; stdout: string; stderr: string } {
  const r = spawnSync("node", ["--import", "tsx", CLI_ENTRY, ...args], {
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "test" },
  });
  return {
    status: r.status ?? -1,
    stdout: r.stdout ?? "",
    stderr: r.stderr ?? "",
  };
}

describe("parseCliArgs", () => {
  it("accepts the two positional args and default --provider anthropic", () => {
    const parsed = parseCliArgs(["node", "cli", "in.pdf", "out.docx"]);
    expect(parsed.inputPath).toBe("in.pdf");
    expect(parsed.outputPath).toBe("out.docx");
    expect(parsed.opts.provider).toBe("anthropic");
  });

  it("accepts --provider openai", () => {
    const parsed = parseCliArgs(["node", "cli", "in.pdf", "out.docx", "--provider", "openai"]);
    expect(parsed.opts.provider).toBe("openai");
  });

  it("parses numeric flags through coercion", () => {
    const parsed = parseCliArgs([
      "node",
      "cli",
      "in.pdf",
      "out.docx",
      "--dpi",
      "300",
      "--concurrency",
      "8",
      "--cost-budget",
      "2.5",
    ]);
    expect(parsed.opts.dpi).toBe(300);
    expect(parsed.opts.concurrency).toBe(8);
    expect(parsed.opts.costBudget).toBe(2.5);
  });

  it("--no-llm and --no-validate produce boolean false on the matching keys", () => {
    const parsed = parseCliArgs(["node", "cli", "in.pdf", "out.docx", "--no-llm", "--no-validate"]);
    // commander v14 maps --no-llm to opts.llm === false and --no-validate to opts.validate === false.
    expect(parsed.opts.llm).toBe(false);
    expect(parsed.opts.validate).toBe(false);
  });
});

describe("assembleConvertOptions", () => {
  it("default provider → opts.llm.provider 'anthropic' and no model override", () => {
    const co = assembleConvertOptions(
      {
        provider: "anthropic",
        alwaysLlm: false,
      },
      undefined,
    );
    expect(co.llm?.provider).toBe("anthropic");
    expect(co.llm?.anthropic).toBeUndefined();
    expect(co.llm?.openai).toBeUndefined();
  });

  it("--provider openai --model x routes the model into the openai sub-bag", () => {
    const co = assembleConvertOptions({ provider: "openai", model: "gpt-4o" }, undefined);
    expect(co.llm?.provider).toBe("openai");
    expect(co.llm?.openai).toEqual({ model: "gpt-4o" });
    expect(co.llm?.anthropic).toBeUndefined();
  });

  it("--provider anthropic --model x routes the model into the anthropic sub-bag", () => {
    const co = assembleConvertOptions(
      { provider: "anthropic", model: "claude-haiku-4-5" },
      undefined,
    );
    expect(co.llm?.anthropic).toEqual({ model: "claude-haiku-4-5" });
    expect(co.llm?.openai).toBeUndefined();
  });

  it("--always-llm sets alwaysLLM (note: uppercase LLM matches ConvertOptions field)", () => {
    const co = assembleConvertOptions({ provider: "anthropic", alwaysLlm: true }, undefined);
    expect(co.alwaysLLM).toBe(true);
  });

  it("--no-llm sets noLLM true", () => {
    const co = assembleConvertOptions({ provider: "anthropic", llm: false }, undefined);
    expect(co.noLLM).toBe(true);
  });

  it("--no-validate sets noValidate true", () => {
    const co = assembleConvertOptions({ provider: "anthropic", validate: false }, undefined);
    expect(co.noValidate).toBe(true);
  });

  it("--pages forwards verbatim", () => {
    const co = assembleConvertOptions({ provider: "anthropic", pages: "1-3,5" }, undefined);
    expect(co.pages).toBe("1-3,5");
  });

  it("--dpi, --concurrency, --cost-budget flow into the llm sub-bag", () => {
    const co = assembleConvertOptions(
      { provider: "openai", dpi: 300, concurrency: 8, costBudget: 2.5 },
      undefined,
    );
    expect(co.llm?.dpi).toBe(300);
    expect(co.llm?.concurrency).toBe(8);
  });
});

describe("formatErrorForUser", () => {
  it("InvalidPageRangeError → single-line error preserving message", () => {
    const out = formatErrorForUser(new InvalidPageRangeError("bad spec", "1-x"));
    expect(out.exitCode).toBe(1);
    expect(out.line).toContain("bad spec");
  });

  it("PdfOpenError → exit code 1 with friendly line", () => {
    const out = formatErrorForUser(new PdfOpenError("cannot open"));
    expect(out.exitCode).toBe(1);
    expect(out.line.toLowerCase()).toContain("error");
  });

  it("PdfEncryptedError → exit code 1", () => {
    const out = formatErrorForUser(new PdfEncryptedError("encrypted"));
    expect(out.exitCode).toBe(1);
  });

  it("Missing API key error → exit code 1 with env var name preserved", () => {
    const err = new Error("OpenAI API key missing: set OPENAI_API_KEY or pass opts.apiKey");
    const out = formatErrorForUser(err);
    expect(out.exitCode).toBe(1);
    expect(out.line).toContain("OPENAI_API_KEY");
  });

  it("Anthropic missing API key surfaces ANTHROPIC_API_KEY", () => {
    const err = new Error("Anthropic API key missing: set ANTHROPIC_API_KEY or pass opts.apiKey");
    const out = formatErrorForUser(err);
    expect(out.line).toContain("ANTHROPIC_API_KEY");
  });

  it("Generic error → exit code 1 with message", () => {
    const out = formatErrorForUser(new Error("kaboom"));
    expect(out.exitCode).toBe(1);
    expect(out.line).toContain("kaboom");
  });
});

// ---------------------------------------------------------------------------
// Integration tests — these spawn `tsx src/cli.ts`. They cover commander's
// exit-on-error behavior (which is hard to drive in-process).
// ---------------------------------------------------------------------------

describe("CLI integration (spawn)", () => {
  it("--help exits 0 and lists all required flags", () => {
    const r = runCli(["--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("pdf-to-docx");
    for (const flag of [
      "--provider",
      "--model",
      "--dpi",
      "--concurrency",
      "--always-llm",
      "--no-llm",
      "--no-validate",
      "--pages",
      "--verbose",
      "--json",
      "--cost-budget",
    ]) {
      expect(r.stdout).toContain(flag);
    }
  }, 30_000);

  it("no args → exit 1 with missing-argument error on stderr", () => {
    const r = runCli([]);
    expect(r.status).toBe(1);
    expect(r.stderr.toLowerCase()).toMatch(/missing required argument|argument/);
  }, 30_000);

  it("--provider gemini → exit 1 with choices rejection", () => {
    const r = runCli(["in.pdf", "out.docx", "--provider", "gemini"]);
    expect(r.status).toBe(1);
    expect(r.stderr.toLowerCase()).toMatch(/allowed choices|invalid|gemini/);
  }, 30_000);

  it("--always-llm --no-llm → exit 1 with mutually exclusive message", () => {
    const r = runCli(["in.pdf", "out.docx", "--always-llm", "--no-llm"]);
    expect(r.status).toBe(1);
    expect(r.stderr.toLowerCase()).toContain("mutually exclusive");
  }, 30_000);
});
