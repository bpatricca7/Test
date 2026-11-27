#!/bin/bash
# Build every Brick Friday ad into out/.
#   ./build.sh                                       no offer line
#   OFFER="40% off everything · today only" ./build.sh
# Needs: LeoCAD + the LDraw library + xvfb, Python 3 with pillow and numpy,
# Node with Playwright (Chromium), ffmpeg.
set -e
cd "$(dirname "$0")"
PY=${PYTHON:-python3}
mkdir -p out build
[ -f build/sprites/manifest.js ] || $PY src/make_sprites.py      # the brick letters (about a minute)
node src/render.mjs stills                                       # feed ads and the story still
node src/render.mjs reel                                         # every frame of the reel
$PY src/audio.py                                                 # clicks, pops and the beat
ffmpeg -y -loglevel error -framerate 30 -i build/frames/%04d.png -i build/audio.wav \
  -c:v libx264 -preset slow -crf 15 -pix_fmt yuv420p -profile:v high -level 4.2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -r 30 \
  -c:a aac -b:a 192k -movflags +faststart -shortest out/brick-friday-reel.mp4
$PY -c "from PIL import Image; Image.open('build/frames/0000.png').convert('RGB').save('out/brick-friday-reel-cover.jpg', quality=93)"
ls -la out
