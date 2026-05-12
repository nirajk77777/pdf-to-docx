/**
 * 5-iteration RSS stress harness for EXT-06 (Phase 2 SC#2).
 *
 * Invoked via `pnpm test:mem` (i.e. `node --expose-gc --import tsx tests/mem/stress.test.ts`).
 * NOT a vitest test: this file lives outside the src tree and vitest's
 * include pattern only matches src test files. The `.test.ts` suffix is retained for
 * symmetry; it is invoked directly by Node + tsx.
 *
 * BLOCKER-4: the harness MUST be capable of failing locally. CI wraps this step
 * in `continue-on-error: true` for Phase 2 only (CONTEXT.md). Phase 7 removes
 * the wrapper and promotes this to a release-blocker. The local assertion stays
 * binding regardless of the CI wrapper.
 *
 * Prerequisite: generate the fixture first via
 *   pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts
 */
import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import path from "node:path";
import { openPdf } from "../../src/extract/index.ts";

const FIXTURE =
  process.env.MEM_FIXTURE ??
  path.resolve(import.meta.dirname, "../fixtures/pdf-scripts/.cache/synthetic-200p.pdf");

if (!existsSync(FIXTURE)) {
  console.error(
    `Stress fixture missing at ${FIXTURE} — run: pnpm tsx tests/fixtures/pdf-scripts/make-200-page.ts`,
  );
  process.exit(1);
}

const ITERATIONS = 5;
const samples: number[] = [];

for (let i = 0; i < ITERATIONS; i++) {
  if (typeof globalThis.gc === "function") globalThis.gc();
  const before = process.memoryUsage().rss;
  const pdf = await openPdf(FIXTURE);
  for (let n = 1; n <= pdf.numPages; n++) {
    const raw = await pdf.getRawPage(n);
    void raw.hasImages;
    if (n % 10 === 0) await pdf.renderPage(n, 200);
  }
  await pdf.close();
  if (typeof globalThis.gc === "function") globalThis.gc();
  const after = process.memoryUsage().rss;
  samples.push(after);
  console.log(JSON.stringify({ iteration: i, rss_before: before, rss_after: after }));
}

const min = Math.min(...samples);
const max = Math.max(...samples);
const sorted = samples.slice().sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
const spreadPct = median > 0 ? ((max - min) / median) * 100 : 0;

console.log(JSON.stringify({ samples, min, max, median, spreadPct }));

// BLOCKER-4: binding local assertion. The CI workflow wrapper (continue-on-error: true
// in Phase 2) decides whether this failure blocks the PR, but the harness itself
// MUST be capable of failing.
assert.ok(
  spreadPct <= 20,
  `RSS spread ${spreadPct.toFixed(2)}% exceeds 20% across ${ITERATIONS} iterations ` +
    `(samples: ${JSON.stringify(samples)})`,
);
