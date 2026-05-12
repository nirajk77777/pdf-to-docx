import {
  generateDocx,
  openPdf,
  PdfEncryptedError,
  PdfOpenError,
} from "pdf-to-docx";
import fs from "node:fs";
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
fs.writeFileSync("out.docx", buf);
console.log("ESM smoke ok: bytes=" + buf.length);
