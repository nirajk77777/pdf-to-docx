#!/usr/bin/env bash
# Local orchestration for the install-matrix fixtures.
# Mirrors .github/workflows/install-matrix.yml — CI is the canonical runner.
#
# - Builds dist/ via pnpm build.
# - Runs `pnpm pack` to produce pdf-to-docx-<version>.tgz at the repo root.
# - For each fixture (cjs, esm, nextjs):
#     * removes the local node_modules,
#     * installs the tarball from the absolute path,
#     * runs the fixture-specific smoke.
# - The esm fixture ALSO runs `tsc --noEmit` against the installed tarball
#   (WARNING-7 mitigation — proves consumer-side .d.ts resolution).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

pnpm build
rm -f pdf-to-docx-*.tgz
pnpm pack
TARBALL=$(ls pdf-to-docx-*.tgz | head -n1)
TARBALL_ABS="$ROOT/$TARBALL"

for fixture in cjs esm nextjs; do
  echo "[install-matrix] $fixture"
  pushd "tests/install-matrix/$fixture" >/dev/null
  rm -rf node_modules
  npm install --no-audit --no-fund "$TARBALL_ABS"
  case "$fixture" in
    cjs)
      node smoke.cjs
      ;;
    esm)
      # WARNING-7 mitigation: consumer-side .d.ts resolution proof under bundler moduleResolution.
      # The installed tarball's dist/index.d.ts is the resolution target.
      npx --yes tsc --noEmit -p tsconfig.json
      node smoke.mjs
      ;;
    nextjs)
      bash smoke.sh
      ;;
  esac
  popd >/dev/null
done
echo "[install-matrix] all green"
