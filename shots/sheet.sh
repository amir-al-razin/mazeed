#!/bin/bash
# sheet.sh out.png cols width files...
o=$1; c=$2; w=$3; shift 3; n=$#; r=$(( (n+c-1)/c )); a=(); f=""; i=0
for x in "$@"; do a+=(-i "$x"); f+="[$i:v]scale=$w:-1,pad=iw+8:ih+8:4:4:white[s$i];"; i=$((i+1)); done
l=""; for ((k=0;k<n;k++)); do l+="[s$k]"; done
lay=""; for ((k=0;k<n;k++)); do x=0; for ((j=0;j<k%c;j++)); do x="$x+w0"; done; y=0; for ((j=0;j<k/c;j++)); do y="$y+h0"; done; lay+="${lay:+|}$x""_$y"; done
ffmpeg -loglevel error -y "${a[@]}" -filter_complex "$f${l}xstack=inputs=$n:layout=$lay:fill=white" -frames:v 1 "$o"
