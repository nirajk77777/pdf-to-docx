// AST TextRun -> docx TextRun / ExternalHyperlink mapper.
//
// Honors exactOptionalPropertyTypes: keys are only added to the docx options
// object when the corresponding AST field is defined. AST `italic` becomes
// docx `italics`. fontSize (pt) -> docx size (half-points).
//
// Hyperlinks wrap the styled run. Equation runs are styled with Consolas (per
// CONTEXT.md: LaTeX text emitted verbatim in a monospace run, no parsing).

import type { IRunOptions } from "docx";
import { TextRun as DocxTextRun, ExternalHyperlink } from "docx";
import type { TextRun } from "../ast/index.js";

export type RenderedRun = DocxTextRun | ExternalHyperlink;

export function renderRun(run: TextRun): RenderedRun {
  const opts: Record<string, unknown> = { text: run.text };
  if (run.bold !== undefined) opts.bold = run.bold;
  if (run.italic !== undefined) opts.italics = run.italic;
  // Only install the docx `underline` key when AST `underline === true`. Per
  // the file invariant (header), keys are only added when the AST field is
  // defined AND meaningful. Writing `opts.underline = undefined` when
  // `run.underline === false` would (a) violate exactOptionalPropertyTypes,
  // (b) still install the key on the options object, and (c) risk diverging
  // XML output vs. simply omitting the key — undermining GEN-11 byte-equality
  // when a det page sets `underline: undefined` and an llm page sets
  // `underline: false`. See BL-02 in 02-REVIEW.md.
  if (run.underline === true) opts.underline = {};
  if (run.strike !== undefined) opts.strike = run.strike;
  if (run.superscript !== undefined) opts.superScript = run.superscript;
  if (run.subscript !== undefined) opts.subScript = run.subscript;
  if (run.fontSize !== undefined) opts.size = Math.round(run.fontSize * 2); // pt -> half-points
  if (run.color !== undefined) opts.color = run.color;
  // Equation styling takes precedence over an AST-supplied font family; the
  // hyperlink wraps the styled run if href is also present.
  if (run.equation === true) {
    opts.font = { name: "Consolas" };
  } else if (run.fontFamily !== undefined) {
    opts.font = { name: run.fontFamily };
  }

  const inner = new DocxTextRun(opts as IRunOptions);
  if (run.href !== undefined) {
    return new ExternalHyperlink({ link: run.href, children: [inner] });
  }
  return inner;
}
