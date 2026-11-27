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
[ -f build/sprites2/manifest.js ] || $PY src/make_sprites2.py    # the museum exhibits
[ -f build/run/run.js ] || $PY src/make_run.py                   # the house going up (feed ad 5 and reel 3 use it)
node src/render.mjs stills                                       # feed ads and the story still
node src/render.mjs reel                                         # every frame of the reel
$PY src/audio.py                                                 # clicks, pops and the beat
ffmpeg -y -loglevel error -framerate 30 -i build/frames/%04d.png -i build/audio.wav \
  -c:v libx264 -preset slow -crf 15 -pix_fmt yuv420p -profile:v high -level 4.2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -r 30 \
  -c:a aac -b:a 192k -movflags +faststart -shortest out/brick-friday-reel.mp4
$PY -c "from PIL import Image; Image.open('build/frames/0000.png').convert('RGB').save('out/brick-friday-reel-cover.jpg', quality=93)"
# reel 2: "the rarest set in the world"
node src/render.mjs reel reel2
$PY src/audio2.py                                                # adds build/vo/vo.wav (the narration) if it is there
ffmpeg -y -loglevel error -framerate 30 -i build/frames-reel2/%04d.png -i build/audio-reel2.wav \
  -c:v libx264 -preset slow -crf 15 -pix_fmt yuv420p -profile:v high -level 4.2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -r 30 \
  -c:a aac -b:a 192k -movflags +faststart -shortest out/brick-friday-reel-2-rarest-set.mp4
$PY -c "from PIL import Image; Image.open('build/frames-reel2/0000.png').convert('RGB').save('out/brick-friday-reel-2-cover.jpg', quality=93)"
# reel 3: "Black Friday any%"
node src/render.mjs reel reel3
$PY src/audio3.py
ffmpeg -y -loglevel error -framerate 30 -i build/frames-reel3/%04d.png -i build/audio-reel3.wav \
  -c:v libx264 -preset slow -crf 15 -pix_fmt yuv420p -profile:v high -level 4.2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -r 30 \
  -c:a aac -b:a 192k -movflags +faststart -shortest out/brick-friday-reel-3-speedrun.mp4
$PY -c "from PIL import Image; Image.open('build/frames-reel3/0000.png').convert('RGB').save('out/brick-friday-reel-3-cover.jpg', quality=93)"
# reel 4: "Choose your build"
node src/render.mjs reel reel4
$PY src/audio4.py
ffmpeg -y -loglevel error -framerate 30 -i build/frames-reel4/%04d.png -i build/audio-reel4.wav \
  -c:v libx264 -preset slow -crf 15 -pix_fmt yuv420p -profile:v high -level 4.2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -r 30 \
  -c:a aac -b:a 192k -movflags +faststart -shortest out/brick-friday-reel-4-choose-your-build.mp4
$PY -c "from PIL import Image; Image.open('build/frames-reel4/0000.png').convert('RGB').save('out/brick-friday-reel-4-cover.jpg', quality=93)"
ls -la out
