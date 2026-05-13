// TRI-02 integration test — drives each of the six minimal triage-signal
// fixtures through openPdf + triagePage and asserts the page routes to
// strategy='llm' with a reason matching the expected pattern.
//
// CONTEXT.md "Test fixtures" locked decision: each fixture is the minimal
// PDF that trips exactly one triage signal. The plan accepts incidental
// extra signals; the assertion checks only that the expected reason is
// present.
//
// Lifecycle discipline (PATTERNS.md): every openPdf call is wrapped in a
// try/finally with `await handle.close()`.

import path from "node:path";
import { describe, expect, it } from "vitest";
import { openPdf } from "../extract/index.js";
import { triagePage } from "./triage-page.js";

const FIXTURE_DIR = path.resolve(import.meta.dirname, "../../tests/fixtures/pdf/triage");

interface Case {
  name: string;
  file: string;
  reasonRe: RegExp;
}

const CASES: Case[] = [
  {
    name: "scanned-zero-text",
    file: "scanned-zero-text.pdf",
    reasonRe: /^scanned: \d+ text items$/,
  },
  { name: "two-column", file: "two-column.pdf", reasonRe: /^multi-column: \d+ columns detected$/ },
  { name: "table-drawing", file: "table-drawing.pdf", reasonRe: /^table-drawings detected$/ },
  { name: "image-bearing", file: "image-bearing.pdf", reasonRe: /^image content detected$/ },
  { name: "rotated-text", file: "rotated-text.pdf", reasonRe: /^rotated text detected$/ },
  { name: "pua-heavy", file: "pua-heavy.pdf", reasonRe: /^pua-garbage: ratio=/ },
];

describe("TRI-02 triage-signal fixtures route to llm", () => {
  for (const c of CASES) {
    it(`${c.name} → strategy='llm' with reason matching ${c.reasonRe}`, async () => {
      const handle = await openPdf(path.join(FIXTURE_DIR, c.file));
      try {
        const raw = await handle.getRawPage(1);
        const decision = triagePage(raw);
        expect(decision.strategy).toBe("llm");
        expect(decision.reasons.some((r) => c.reasonRe.test(r))).toBe(true);
      } finally {
        await handle.close();
      }
    });
  }
});
