// Public library entrypoint for pdf-to-docx.
// Phase 1 ships the shared AST contract.
// Downstream phases append: extract, triage, deterministic, llm, validate, generate, convert.

export * from "./ast/index.js";
