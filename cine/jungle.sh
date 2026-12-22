#!/bin/bash
# bash cine/jungle.sh      every check of the jungle at once: what is said, the walk, the drum, the gate, pictures (cine/out/jungle-*.png)
cd "$(dirname "$0")/.." || exit 1
npx esbuild cine/junglecheck.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/junglecheck.mjs --log-level=error || exit 1
cd cine; L="words walk drum gate look"
for f in $L; do timeout 60 node out/junglecheck.mjs $f > out/jc-$f.txt 2>&1 & done; wait
for f in $L; do grep -E "FAILED|Error|ALL OK|PROBLEMS|^ +at " out/jc-$f.txt | head -12 | cut -c1-240; grep -qE "ALL OK|PROBLEMS|Error" out/jc-$f.txt || echo "$f: DID NOT FINISH"; done
