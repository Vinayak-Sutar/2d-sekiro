#!/bin/bash
# bash cine/coast.sh      every step of the coast, its rings and its people, all at once. Logs in cine/out
cd "$(dirname "$0")/.." || exit 1
npx esbuild cine/coastcheck.ts cine/coasttricks.ts cine/swimcheck.ts --bundle --keep-names --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outdir=cine/out --out-extension:.js=.mjs --log-level=error || exit 1
cd cine
timeout 80 node out/coastcheck.mjs foes > out/cc-foes.txt 2>&1 &
for q in tricks:coasttricks swim:swimcheck; do timeout 80 node out/${q#*:}.mjs > out/cc-${q%%:*}.txt 2>&1 & done
for q in hops toys rings; do timeout 100 node out/coastcheck.mjs route $q > out/cc-$q.txt 2>&1 & done; wait
for q in foes hops toys rings tricks swim; do echo "== $q: $(tail -1 out/cc-$q.txt)"; grep "FAILED\|Error\|at " out/cc-$q.txt | head -${1:-20} | cut -c1-200; done
