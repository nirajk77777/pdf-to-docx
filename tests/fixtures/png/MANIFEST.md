# PNG Test Fixtures — Provenance Manifest

Each committed PNG in `tests/fixtures/png/` MUST be listed here with origin,
license, the test(s) it serves, and a one-line provenance note.

| File | Origin | License | Tests | Provenance (one line) |
| ---- | ------ | ------- | ----- | --------------------- |
| single-page.png | synthetic (scripts/render-png-fixture.mjs) | MIT (project-internal) | `src/llm/provider-anthropic.live.test.ts` (Phase 4 opt-in live LLM test) | 400×300 PNG rendered via `@napi-rs/canvas` with five short lines of plain text; regenerate via `node scripts/render-png-fixture.mjs`; 18 KB, well under the 200 KB live-test ceiling. |

## Generators and gitignored outputs

| Script | Output | Committed? |
| ------ | ------ | ---------- |
| `scripts/render-png-fixture.mjs` | `tests/fixtures/png/single-page.png` | yes |
