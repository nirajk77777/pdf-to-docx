/**
 * src/validate/ barrel.
 *
 * Phase 4 CONTEXT decision: this module is internal to the package — it is
 * NOT re-exported from src/index.ts. Phase 5 owns the public API surface and
 * will decide whether to expose validatePage directly or wrap it in convert().
 */

export { normalize, numericTokens, tokens } from "./tokenize.js";
export type { ValidateOptions, ValidationResult } from "./validate-page.js";
export { validatePage } from "./validate-page.js";
