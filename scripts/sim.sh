#!/bin/sh
# usage: scripts/sim.sh <script.ts> <seeds> [args]  - runs seeds in parallel
o=$(mktemp -d); npx rolldown "$1" -p node -f esm -o "$o/s.mjs" >/dev/null || exit 1
s=$1; n=$2; shift 2
for i in $(seq 1 $n); do for f in 0 1; do echo $((i*7919)) $f; done; done | xargs -P 6 -L 1 sh -c 'node '"$o"'/s.mjs $0 $1 '"$*"
