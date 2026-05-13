// Typed stub — v2 pipeline not yet implemented.
// Rewritten in Phase 13. v1 code preserved in-repo for archaeology.

export interface ConvertOptions {
  // Placeholder — Phase 13 will define the real shape (API2-02)
  provider?: string;
  apiKey?: string;
}

export interface RunReport {
  // Placeholder — Phase 13 will define the real shape
  pages: number;
}

export async function convert(
  _input: string | Buffer,
  _output: string,
  _options?: ConvertOptions,
): Promise<RunReport> {
  throw new Error(
    "pdf-to-docx v2 is in progress. See ROADMAP.md Phase 13.",
  );
}
