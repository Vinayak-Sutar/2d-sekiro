#!/bin/bash
# bash cine/duels.sh [scene|close|bot|film]...      the four champions, all at once. Logs in cine/out
cd "$(dirname "$0")/.." || exit 1
npx esbuild cine/duels.ts --bundle --format=esm --platform=node --external:@napi-rs/canvas --external:node-web-audio-api --outfile=cine/out/duels.mjs --log-level=error || exit 1
cd cine; W="mahagada pattadhar gajraj senapati"
for m in ${@:-scene}; do for x in $W; do timeout 110 node out/duels.mjs $m $x $N > out/du-$m-$x.txt 2>&1 & done; wait; done
for m in ${@:-scene}; do for x in $W; do o=out/du-$m-$x.txt; if [ $m = bot ]; then grep -v "^ALL" $o | cut -c1-400; else echo "$m $x: $(tail -1 $o | cut -c1-200) ($(grep -c '^  ok' $o) checks)"; grep "thrown\|  in " $o; fi; grep -A3 "FAILED \|Error" $o | cut -c1-500; done; done
