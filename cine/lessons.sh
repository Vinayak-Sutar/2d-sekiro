#!/bin/bash
# bash cine/lessons.sh      play every lesson check at once, about half a minute; pictures and logs in cine/out
cd "$(dirname "$0")/.." || exit 1
npx esbuild cine/lessoncheck.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/lessoncheck.mjs --log-level=error || exit 1
cd cine; for t in well badly talk spell mash cards; do timeout 50 node out/lessoncheck.mjs $t > out/lc-$t.txt 2>&1 & done; wait
for t in well badly talk spell mash cards; do grep -E "FAILED|Error|PROBLEMS|ALL OK| at |health" out/lc-$t.txt || echo "$t: DID NOT FINISH"; done
