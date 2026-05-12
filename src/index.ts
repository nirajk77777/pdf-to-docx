// Public library entrypoint for pdf-to-docx.
// Phase 1 shipped the shared AST contract.
// Phase 2 adds the extract (openPdf, PdfHandle, typed errors) and generate (generateDocx) surfaces.
// Phase 5 adds the public convert() orchestrator + the stable types it exposes.

export * from "./ast/index.js";
export type { ConvertOptions, RunReport } from "./convert.js";
export { convert } from "./convert.js";
export * from "./extract/index.js";
export * from "./generate/index.js";
export type { TriageDecision } from "./triage/index.js";
