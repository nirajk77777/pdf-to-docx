# pdf-to-docx

Open-source Node.js / TypeScript PDF → DOCX converter. **v2 is currently in active development** — see `ROADMAP.md`. The library entrypoint, CLI, and on-disk pipeline are being rewritten on top of a new geometry-AST foundation (Phase 8 onward).

**Core guarantee (v2 design intent):** the converted DOCX faithfully reproduces the source PDF's content and reading order — no hallucinated text, no silently dropped pages.

## Status

v2 is in progress. `convert()` and the CLI are typed stubs that throw / exit 1. Do not depend on the public API surface yet — it will change.

## Requirements

- Node.js `>=22.12`

## v1 Archive

The v1 semantic pipeline (deterministic + vision-LLM with map-to-page mapping, validator, run report, full commander CLI) is preserved under `src/_v1-archive/` for code archaeology. It is **not compiled, not tested, not exported**, and will not be revived. The v2 design takes a different approach — see `ROADMAP.md` and `.planning/phases/08-*` for the rewrite plan.

## License

MIT
