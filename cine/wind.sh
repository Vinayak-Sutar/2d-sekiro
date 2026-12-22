#!/bin/bash
# bash cine/wind.sh      every check of the wind spell at once: how far each foe goes, the pit, walls, odd cases, the levels, pictures (cine/out/wind-*.png)
cd "$(dirname "$0")/.." || exit 1
npx esbuild cine/windcheck.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/windcheck.mjs --log-level=error || exit 1
cd cine; L="push pit walls odd levels look"
for f in $L; do timeout 60 node out/windcheck.mjs $f > out/wc-$f.txt 2>&1 & done; wait
for f in $L; do head -c 6000 out/wc-$f.txt | cut -c1-240 | head -40; grep -qE "ALL OK|PROBLEMS|Error" out/wc-$f.txt || echo "$f: DID NOT FINISH"; done
