/**
 * parsePageRange — strict user-specified page range parser.
 *
 * Grammar: comma-separated tokens; each token is either a positive integer
 * (e.g. "3") or a non-descending positive integer range "a-b" (e.g. "1-5").
 * The parser preserves user-specified order across tokens (so "5,1-3" yields
 * [5, 1, 2, 3]) and rejects overlap, descending ranges, out-of-range pages,
 * non-integer / non-positive values, and empty / whitespace-only specs.
 *
 * Typed-error analog of src/extract/errors.ts: readonly snake_case `code`
 * literal + overridden `this.name`. Consumers branch on `err.code`.
 */

export class InvalidPageRangeError extends Error {
  readonly code = "invalid_page_range" as const;
  constructor(
    message: string,
    public readonly spec: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "InvalidPageRangeError";
  }
}

const TOKEN_RE = /^(\d+)(?:-(\d+))?$/;

export function parsePageRange(spec: string, totalPages: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const tokens = spec
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) {
    throw new InvalidPageRangeError(`empty page range: "${spec}"`, spec);
  }
  for (const token of tokens) {
    const m = TOKEN_RE.exec(token);
    if (!m) throw new InvalidPageRangeError(`bad token: "${token}"`, spec);
    const start = Number(m[1]);
    const end = m[2] !== undefined ? Number(m[2]) : start;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < 1) {
      throw new InvalidPageRangeError(
        `pages must be positive integers: "${token}"`,
        spec,
      );
    }
    if (start > end) {
      throw new InvalidPageRangeError(
        `descending range: "${token}" (use ${end}-${start})`,
        spec,
      );
    }
    if (end > totalPages) {
      throw new InvalidPageRangeError(
        `page ${end} out of range: totalPages=${totalPages}`,
        spec,
      );
    }
    for (let n = start; n <= end; n++) {
      if (seen.has(n)) {
        throw new InvalidPageRangeError(
          `overlapping range / duplicate page ${n}`,
          spec,
        );
      }
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}
