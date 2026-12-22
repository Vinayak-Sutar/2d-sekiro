#!/bin/bash
# bash cine/sheets.sh a0 a1 …   picture several shots at once, six at a time
cd "$(dirname "$0")/.." && npx esbuild cine/shoot.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/shoot.mjs --log-level=error && cd cine && printf '%s\n' "$@" | xargs -P 6 -I{} timeout 100 node out/shoot.mjs {} sheet
