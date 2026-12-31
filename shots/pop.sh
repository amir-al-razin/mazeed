#!/bin/bash
# pop.sh name  (W H Q GPU from the environment): one fresh visit, then a sheet of its pictures at /tmp/pop-name.png
OUT=shots/wip/$1 GPU=${GPU-gl} timeout 110 node shots/drive.mjs shots/s-pop.mjs > /tmp/pop-$1.log 2>&1; cat /tmp/pop-$1.log
