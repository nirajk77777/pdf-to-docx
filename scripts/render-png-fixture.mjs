import { writeFileSync } from "node:fs";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";

const W = 400;
const H = 300;
const canvas = createCanvas(W, H);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#ffffff";
ctx.fillRect(0, 0, W, H);
ctx.fillStyle = "#000000";
ctx.font = "bold 22px sans-serif";
ctx.fillText("Hello, Phase 4 fixture.", 20, 50);
ctx.font = "14px sans-serif";
ctx.fillText("This is a single-page PNG rendered via", 20, 90);
ctx.fillText("@napi-rs/canvas for the opt-in Anthropic", 20, 110);
ctx.fillText("vision LLM live integration test.", 20, 130);
ctx.fillText("It is intentionally small (<= 200 KB).", 20, 170);

const buf = canvas.toBuffer("image/png");
const outPath = path.resolve(process.cwd(), "tests/fixtures/png/single-page.png");
writeFileSync(outPath, buf);
console.log(`Wrote ${outPath} (${buf.byteLength} bytes)`);
