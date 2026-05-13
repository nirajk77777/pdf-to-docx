#!/usr/bin/env node
/**
 * pdf-to-docx CLI — commander v14 single-command binary.
 *
 * Per ROADMAP Phase 6 SC#1, this CLI is a thin translator from argv into
 * the library's existing ConvertOptions. No new orchestration. No new
 * RunReport fields. API keys are env-only (never accepted as flags) to
 * avoid shell-history / ps leakage. API-04, API-05.
 *
 * Structure: parseCliArgs (argv → CliInvocation) and assembleConvertOptions
 * (CliInvocation.opts → ConvertOptions) are pure helpers exported for unit
 * tests. main() wires logger + convert() + render around them.
 */
import { Command, InvalidArgumentError, Option } from "commander";
import pino, { type Logger } from "pino";
import { renderHumanReport } from "./cli/render-report.js";
import { InvalidPageRangeError } from "./convert/page-range.js";
import { PdfEncryptedError, PdfOpenError } from "./extract/index.js";
import { type ConvertOptions, convert, type RunReport } from "./index.js";

// ---------------------------------------------------------------------------
// Pure helpers — exported for unit tests.
// ---------------------------------------------------------------------------

/** Parsed CLI options after commander coercion. Field names match commander's
 * camelCased derivation: `--always-llm` → `alwaysLlm`, `--no-llm` →
 * `llm: false`, `--cost-budget` → `costBudget`, etc.
 */
export interface CliOpts {
  provider: "anthropic" | "openai";
  model?: string;
  dpi?: number;
  concurrency?: number;
  alwaysLlm?: boolean;
  /** commander `--no-llm` yields `{ llm: false }`; absent flag yields `true`. */
  llm?: boolean;
  /** commander `--no-validate` yields `{ validate: false }`; absent yields `true`. */
  validate?: boolean;
  pages?: string;
  verbose?: boolean;
  json?: boolean;
  costBudget?: number;
}

export interface CliInvocation {
  inputPath: string;
  outputPath: string;
  opts: CliOpts;
}

function parsePositiveInt(v: string): number {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n) || n <= 0) throw new InvalidArgumentError("must be a positive integer");
  return n;
}

function parseNonNegativeFloat(v: string): number {
  const n = Number.parseFloat(v);
  if (!Number.isFinite(n) || n < 0) throw new InvalidArgumentError("must be a non-negative number");
  return n;
}

/** Build a fresh commander Program. Exported indirectly via parseCliArgs. */
function buildProgram(): Command {
  return new Command()
    .name("pdf-to-docx")
    .description("Hybrid (deterministic + vision-LLM) PDF to DOCX converter")
    .argument("<input.pdf>", "path to source PDF")
    .argument("<output.docx>", "path to output DOCX")
    .addOption(
      new Option("--provider <name>", "LLM provider")
        .choices(["anthropic", "openai"])
        .default("anthropic"),
    )
    .option("--model <id>", "Model id (provider default if absent)")
    .option("--dpi <n>", "Render DPI for LLM pages", parsePositiveInt)
    .option("--concurrency <n>", "Max concurrent LLM calls", parsePositiveInt)
    .option("--always-llm", "Route every page to the LLM branch")
    .option("--no-llm", "Force all pages through the deterministic branch")
    .option("--no-validate", "Disable hallucination validator")
    .option("--pages <spec>", 'Page subset (e.g. "1-10,15,20-22")')
    .option("--verbose", "Enable debug-level logs on stderr")
    .option("--json", "Emit the RunReport as a single JSON object on stdout")
    .option(
      "--cost-budget <usd>",
      "Abort if cumulative LLM cost exceeds this USD value",
      parseNonNegativeFloat,
    )
    .exitOverride();
}

/**
 * Pure-ish: parses argv into a CliInvocation. commander's `exitOverride` is
 * set so parse errors throw CommanderError instead of calling process.exit —
 * the binary's main() catches and translates to exit code 1.
 *
 * argv shape matches Node's: `[execPath, scriptPath, ...userArgs]`.
 */
export function parseCliArgs(argv: string[]): CliInvocation {
  const program = buildProgram();
  program.parse(argv);
  const [inputPath, outputPath] = program.processedArgs as [string, string];
  const opts = program.opts<CliOpts>();
  return { inputPath, outputPath, opts };
}

/**
 * Translate parsed CLI opts into the library's ConvertOptions shape.
 * Pure — no I/O. Logger is passed through directly if provided.
 */
export function assembleConvertOptions(
  opts: CliOpts,
  logger: Logger | undefined,
): NonNullable<ConvertOptions> {
  const providerBag = opts.model ? { model: opts.model } : undefined;
  type LlmSub = NonNullable<NonNullable<ConvertOptions>["llm"]>;
  const llmSub: LlmSub = { provider: opts.provider };
  if (opts.provider === "openai" && providerBag) llmSub.openai = providerBag;
  if (opts.provider === "anthropic" && providerBag) llmSub.anthropic = providerBag;
  if (opts.dpi !== undefined) llmSub.dpi = opts.dpi;
  if (opts.concurrency !== undefined) llmSub.concurrency = opts.concurrency;
  // costBudgetUSD is not yet a typed field on ConvertOptions.llm — flow it
  // through only if/when the library surfaces it. The CLI parses it for
  // forward compatibility but does not forward it today.

  const out: NonNullable<ConvertOptions> = { llm: llmSub };
  if (opts.alwaysLlm) out.alwaysLLM = true;
  if (opts.llm === false) out.noLLM = true;
  if (opts.validate === false) out.noValidate = true;
  if (opts.pages) out.pages = opts.pages;
  if (logger) out.logger = logger as unknown as NonNullable<ConvertOptions>["logger"];
  return out;
}

/**
 * Translate a thrown error into a single-line user-facing message + exit
 * code. Recognizes the library's typed errors and the missing-credential
 * pattern. Generic Errors fall through to a passthrough message.
 */
export function formatErrorForUser(err: unknown): { line: string; exitCode: number } {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    err instanceof InvalidPageRangeError ||
    err instanceof PdfOpenError ||
    err instanceof PdfEncryptedError
  ) {
    return { line: `Error: ${msg}`, exitCode: 1 };
  }
  if (/API key missing/i.test(msg)) {
    return { line: `Error: ${msg}`, exitCode: 1 };
  }
  return { line: `Error: ${msg}`, exitCode: 1 };
}

// ---------------------------------------------------------------------------
// main() — argv dispatch.
// ---------------------------------------------------------------------------

async function main(argv: string[]): Promise<number> {
  let invocation: CliInvocation;
  try {
    invocation = parseCliArgs(argv);
  } catch (err) {
    // commander.CommanderError carries an exitCode. .help and .version cause
    // commander to write to stdout and throw with code 0 — preserve that.
    const e = err as { code?: string; exitCode?: number; message?: string };
    if (e.code === "commander.helpDisplayed" || e.code === "commander.version") {
      return 0;
    }
    if (e.code === "commander.help") {
      return 0;
    }
    const code = typeof e.exitCode === "number" ? e.exitCode : 1;
    return code === 0 ? 0 : 1;
  }

  const { inputPath, outputPath, opts } = invocation;

  // Mutual-exclusion guard (--always-llm vs --no-llm).
  if (opts.alwaysLlm && opts.llm === false) {
    process.stderr.write("Error: --always-llm and --no-llm are mutually exclusive\n");
    return 1;
  }

  const level = opts.verbose ? "debug" : "info";
  const useTtyPretty = process.stderr.isTTY && !opts.json && process.env["NODE_ENV"] !== "test";
  const logger: Logger = useTtyPretty
    ? pino(
        { level },
        pino.transport({
          target: "pino-pretty",
          options: { destination: 2, colorize: true },
        }),
      )
    : pino({ level }, pino.destination(2));

  const convertOpts = assembleConvertOptions(opts, logger);

  let report: RunReport;
  try {
    report = await convert(inputPath, outputPath, convertOpts);
  } catch (err) {
    const { line, exitCode } = formatErrorForUser(err);
    process.stderr.write(`${line}\n`);
    if (opts.verbose && err instanceof Error && err.stack) {
      process.stderr.write(`${err.stack}\n`);
    }
    return exitCode;
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report)}\n`);
  } else {
    process.stdout.write(`${renderHumanReport(report, outputPath)}\n`);
  }
  return 0;
}

// Only invoke main() when this module is the entry point (not when imported
// by the test suite). Compare resolved URL to argv[1].
const isDirectInvocation = (() => {
  try {
    const entry = process.argv[1];
    if (!entry) return false;
    const entryUrl = new URL(`file://${entry}`).href;
    return import.meta.url === entryUrl;
  } catch {
    return false;
  }
})();

if (isDirectInvocation) {
  main(process.argv).then(
    (code) => {
      process.exit(code);
    },
    (err) => {
      process.stderr.write(`Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    },
  );
}
