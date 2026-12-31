#!/bin/bash
# Every walk that needs the local server to itself, one after another. Log: /tmp/mz-all.log
: > /tmp/mz-all.log; for s in "$@"; do echo "== $s" >> /tmp/mz-all.log; [ "$s" = s-real2 ] && node tests/seed.mjs 10000 >> /tmp/mz-all.log; [ "$s" = s-real2 ] || node -e "import('./tests/local.mjs').then(m=>{m.clean();m.sql('delete from public.translations');process.exit(0)})"; [ "$s" = s-a11y ] && node tests/seed.mjs 5 >> /tmp/mz-all.log; GPU=gl timeout 110 node shots/drive.mjs shots/$s.mjs >> /tmp/mz-all.log 2>&1; done; echo DONE >> /tmp/mz-all.log
