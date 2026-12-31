#!/bin/sh
# Let the dev server settle after edits, so the first capture is not interrupted by a reload.
for f in / /src/main.ts /src/world/world.ts /src/style.css /src/world/meadow.ts /src/world/stars.ts /src/world/heavens.ts /src/world/flowers.ts; do curl -s -o /dev/null localhost:5199$f; done; sleep 1
