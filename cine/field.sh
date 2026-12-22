#!/bin/bash
# bash cine/field.sh      the battlefield: its rules, its ground, three whole battles, all at once; about half a minute. Logs in cine/out
cd "$(dirname "$0")/.." || exit 1
npx esbuild cine/fieldcheck.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/fieldcheck.mjs --log-level=error || exit 1
cd cine; L="rules walk idle fight:1 fight:2 fight:3"
for f in $L; do timeout 80 node out/fieldcheck.mjs ${f/:/ } > out/fc-${f/:/-}.txt 2>&1 & done; wait
for f in $L; do o=out/fc-${f/:/-}.txt; echo "$f: $(tail -1 $o | cut -c1-200) ($(grep -c '^  ok' $o) checks)"; grep -A3 "FAILED \|Error" $o | cut -c1-600; done
