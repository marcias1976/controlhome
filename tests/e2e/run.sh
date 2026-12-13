#!/bin/bash
# Testy w przeglądarce (Playwright w kontenerze, sieć hosta; źródła tylko do odczytu).
#   tests/e2e/run.sh interact   — działanie aplikacji
# Aplikacja dostaje UDAWANY Home Assistant — test nigdy nie dotyka prawdziwego domu.
# Obraz ~2 GB: docker pull mcr.microsoft.com/playwright:v1.49.0-noble (po testach można usunąć).
set -e
TEST="${1:-interact}"
OUT="${2:-$(mktemp -d)}"
SRC="$(cd "$(dirname "$0")/../.." && pwd)"
docker run --rm --network host -v "$SRC":/src:ro -v "$OUT":/out \
  -e NEW_URL="${NEW_URL:-http://127.0.0.1:8092/}" \
  mcr.microsoft.com/playwright:v1.49.0-noble bash -c \
  "mkdir -p /w/tests && cp -r /src/tests/e2e /w/tests/ && cp -r /src/mock /w/ && cd /w && npm i -s playwright@1.49.0 >/dev/null 2>&1 && OUT_DIR=/out node tests/e2e/$TEST.mjs"
