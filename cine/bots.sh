#!/bin/bash
# bash cine/bots.sh [seeds] [who...]      the measure in DESIGN.md: every champion, three levels of skill, all at once
cd "$(dirname "$0")/.." || exit 1
npx esbuild cine/duels.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/duels.mjs --log-level=error || exit 1
cd cine; n=${1:-6}; shift; W=${@:-mahagada pattadhar gajraj senapati}
for x in $W; do for l in master good first; do timeout 110 node out/duels.mjs bot $x $l $n > out/bot-$x-$l.txt 2>&1 & done; done; wait
for x in $W; do for l in master good first; do grep -v "^ALL" out/bot-$x-$l.txt | cut -c1-${WIDE:-300}; done; done
