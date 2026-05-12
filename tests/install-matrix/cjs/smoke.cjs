"use strict";

const { generateDocx } = require("pdf-to-docx");
const fs = require("node:fs");
const path = require("node:path");
const ast = require("./tiny-ast.cjs");

(async () => {
  const buf = await generateDocx(ast);
  if (!Buffer.isBuffer(buf)) {
    console.error("smoke fail: generateDocx did not return a Buffer");
    process.exit(1);
  }
  if (buf.subarray(0, 4).toString("hex") !== "504b0304") {
    console.error("smoke fail: output is not a ZIP (PK\\x03\\x04)");
    process.exit(1);
  }
  // Anchor relative to this script so a dev running it from repo root does
  // not drop `out.docx` outside the gitignored install-matrix subtree.
  // See WR-07 in 02-REVIEW.md.
  fs.writeFileSync(path.join(__dirname, "out.docx"), buf);
  console.log(`CJS smoke ok: bytes=${buf.length}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
