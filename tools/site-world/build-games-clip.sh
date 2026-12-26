#!/bin/sh
# Cuts the clip that plays on the phone at the Games stop of the home page out
# of the promo tour: the app's own 3D games, a second or three each.
#
#     sh tools/site-world/build-games-clip.sh
#
# Needs ffmpeg. Writes site/media/day/games.mp4 and games.jpg (shown until it plays).
set -e
cd "$(dirname "$0")/../../site/media"
IN=hound-tour-2026-12.mp4
CROP="crop=288:580:125:304"
i=0; F=""; N=""
for s in 14.45:17.0 19.95:21.5 22.0:23.6 12.2:14.0 27.95:28.8 31.35:34.3; do
  F="$F[0:v]trim=${s%:*}:${s#*:},setpts=PTS-STARTPTS,$CROP[v$i];"; N="$N[v$i]"; i=$((i+1))
done
ffmpeg -v error -y -i $IN -filter_complex "$F${N}concat=n=$i:v=1:a=0,fps=30[o]" -map "[o]" -an -c:v libx264 -profile:v main -pix_fmt yuv420p -crf 31 -preset slow -movflags +faststart day/games.mp4
ffmpeg -v error -y -ss 1 -i day/games.mp4 -frames:v 1 -q:v 4 day/games.jpg
