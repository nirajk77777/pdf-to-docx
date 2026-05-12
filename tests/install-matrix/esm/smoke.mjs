import fs from "node:fs";
import path from "node:path";
import { generateDocx, openPdf, PdfEncryptedError, PdfOpenError } from "pdf-to-docx";
import ast from "./tiny-ast.mjs";

for (const [name, val] of Object.entries({
  generateDocx,
  openPdf,
  PdfEncryptedError,
  PdfOpenError,
})) {
  if (val === undefined) {
    console.error(`smoke fail: missing export ${name}`);
    process.exit(1);
  }
}

const buf = await generateDocx(ast);
if (!(buf instanceof Uint8Array)) {
  console.error("smoke fail: not a Buffer/Uint8Array");
  process.exit(1);
}
if (Buffer.from(buf.subarray(0, 4)).toString("hex") !== "504b0304") {
  console.error("smoke fail: not a ZIP (PK\\x03\\x04)");
  process.exit(1);
}
// Anchor relative to this script so a dev running it from repo root does
// not drop `out.docx` outside the gitignored install-matrix subtree.
// See WR-07 in 02-REVIEW.md.
fs.writeFileSync(path.join(import.meta.dirname, "out.docx"), buf);
console.log(`ESM smoke ok: bytes=${buf.length}`);
