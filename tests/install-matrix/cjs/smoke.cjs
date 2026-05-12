"use strict";

const { generateDocx } = require("pdf-to-docx");
const fs = require("node:fs");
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
  fs.writeFileSync("out.docx", buf);
  console.log("CJS smoke ok: bytes=" + buf.length);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
