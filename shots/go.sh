#!/bin/sh
# go.sh LOOK SCENARIO: clear old captures of this look, then take new ones on the real GPU.
cd "$(dirname "$0")/.."; rm -f shots/wip/r-$1-*.png; LOOK=$1 GPU=${GPU:-gl} timeout 100 node shots/drive.mjs shots/${2:-s-r1}.mjs
