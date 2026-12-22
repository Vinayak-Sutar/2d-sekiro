#!/bin/bash
# bash cine/critters.sh      every fight with every small foe, all at once; a few seconds. Logs in cine/out
cd "$(dirname "$0")/.." || exit 1
npx esbuild cine/critters.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/critters.mjs --log-level=error || exit 1
cd cine; L="bat matka bichhu kathputli golandaz odds"
for f in $L; do timeout 60 node out/critters.mjs $f > out/cr-$f.txt 2>&1 & done; wait
for f in $L; do echo "$f: $(tail -1 out/cr-$f.txt | cut -c1-300) ($(grep -c '^  ok' out/cr-$f.txt) checks)"; grep -A3 "FAILED \|Error" out/cr-$f.txt | cut -c1-400; done
