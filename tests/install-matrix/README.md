# Install Matrix Fixtures

Three minimal consumer apps that install the packed `pdf-to-docx` tarball
and prove the dual ESM+CJS publish layout works end-to-end:

- **`cjs/`** — Node `"type": "commonjs"`. Proves `require("pdf-to-docx")`
  resolves `dist/index.cjs` + `dist/index.d.cts` and that `generateDocx`
  produces a valid DOCX (PK ZIP magic asserted).
- **`esm/`** — Node `"type": "module"`. Proves `import { ... } from "pdf-to-docx"`
  resolves `dist/index.js` + `dist/index.d.ts`, all four named exports are
  reachable at runtime, AND a real consumer-side `index.ts` typechecks
  under `moduleResolution: "bundler"` via `tsc --noEmit`
  (WARNING-7 mitigation — the published `.d.ts` is actually exercised).
- **`nextjs/`** — Next 15 app router. Proves `next build` succeeds with
  `pdfjs-dist` + `@napi-rs/canvas` declared in `serverExternalPackages`
  (T-02-15 mitigation — native bindings stay out of the serverless bundle).

Local runner: `pnpm test:install-matrix` (orchestrated by
`scripts/install-matrix.sh`). The canonical runner is CI
(`.github/workflows/install-matrix.yml`); the local script mirrors it for
fast developer feedback.
