// Public library entrypoint — pdf-to-docx v2 geometry-AST contract.
// v1 code is archived under src/_v1-archive/ for reference, not re-exported.

export * from "./geometry/index.js";

// convert() stub kept for type compatibility (body throws — see ROADMAP Phase 13)
export type { ConvertOptions, RunReport } from "./convert.js";
export { convert } from "./convert.js";
