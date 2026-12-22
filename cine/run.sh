#!/bin/bash
# bash cine/run.sh shoot <shot> sheet      build a script in this folder and run it
cd "$(dirname "$0")/.." || exit 1
n=$1; shift
npx esbuild cine/$n.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/$n.mjs --log-level=error && cd cine && node out/$n.mjs "$@"
