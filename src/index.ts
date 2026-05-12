// Public library entrypoint for pdf-to-docx.
// Phase 1 shipped the shared AST contract.
// Phase 2 adds the extract (openPdf, PdfHandle, typed errors) and generate (generateDocx) surfaces.
// Downstream phases append: triage, deterministic, llm, validate, convert.

export * from "./ast/index.js";
export * from "./extract/index.js";
export * from "./generate/index.js";
