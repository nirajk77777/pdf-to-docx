#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "[next-smoke] Running next build"
npx next build
echo "[next-smoke] OK"
