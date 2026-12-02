#!/usr/bin/env bash
# Record a short clip of a Herdr window: capture frames with `herdr-app shot` while a driver
# script runs `herdr-app do ...` commands, then build an MP4 and a GIF from the frames.
#
# Usage: record-demo.sh <name> <seconds> <driver.sh> <out-dir>
# Env:   HERDR_APP_HOME / HOME etc. select the window (source the demo env first).
#        SCALE (default 1280) output width; FPS (default 12) target frame rate.
set -euo pipefail
name="$1" secs="$2" driver="$3" out="$4"
scale="${SCALE:-1280}" fps="${FPS:-12}"
frames="$(mktemp -d)"
trap 'rm -rf "$frames"' EXIT
mkdir -p "$out"

bash "$driver" &
drv=$!
start=$(date +%s%N) n=0
while :; do
  now=$(date +%s%N)
  [ $(( (now - start) / 1000000 )) -ge $(( secs * 1000 )) ] && break
  herdr-app shot "$frames/$(printf %05d $n).png" >/dev/null 2>&1 && n=$((n + 1))
done
wait "$drv" || true
elapsed=$(( ($(date +%s%N) - start) / 1000000 ))
rate=$(python3 -c "print(max(1, round($n * 1000 / $elapsed, 2)))")
echo "$name: $n frames in ${elapsed}ms (${rate} fps captured)"

# MP4: real-time playback, resampled to a steady rate.
ffmpeg -loglevel error -y -framerate "$rate" -i "$frames/%05d.png" \
  -vf "fps=$fps,scale=$scale:-2:flags=lanczos,format=yuv420p" -c:v libx264 -crf 22 -preset slow -movflags +faststart \
  "$out/$name.mp4"
# GIF: one palette for the clip, light dithering, same timing.
ffmpeg -loglevel error -y -framerate "$rate" -i "$frames/%05d.png" \
  -vf "fps=$fps,scale=$scale:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  "$out/$name.gif"
ls -la "$out/$name.mp4" "$out/$name.gif" | awk '{print $5, $9}'
