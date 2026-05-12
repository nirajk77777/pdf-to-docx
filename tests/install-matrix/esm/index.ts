// This file is type-checked via `tsc --noEmit` against the installed tarball.
// Its job is to prove that consumer-side .d.ts resolution works for both
// value and type-only imports under "moduleResolution": "bundler" and that
// the public types are reachable from the package surface.
//
// WARNING-7 mitigation: the published dist/index.d.ts must actually be
// reachable from a real consumer; adding an unexported value or removing
// an exported type would break this check (also asserted by T-02-18).

import {
  generateDocx,
  openPdf,
  PdfEncryptedError,
  PdfOpenError,
} from "pdf-to-docx";
import type {
  Block,
  DocumentAST,
  PageContent,
  TextRun,
} from "pdf-to-docx";

export async function consumerEntry(
  astArg: DocumentAST,
  pdfPath: string,
): Promise<Buffer> {
  // Use openPdf for type-resolution proof (do not actually call at type-check time).
  const _open: typeof openPdf = openPdf;
  void _open;
  void PdfEncryptedError;
  void PdfOpenError;

  const blocks: Block[] = astArg.pages.flatMap((p: PageContent) => p.blocks);
  void blocks;
  const _run: TextRun = { text: "typed" };
  void _run;
  void pdfPath;
  return generateDocx(astArg);
}
