"""Render every brick-letter sprite the ads use, all from one fixed camera so
they stack exactly:  build/sprites/<name>.png  +  build/sprites/manifest.json"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bricktype as bt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "build", "sprites")
os.makedirs(OUT, exist_ok=True)
bt.deep_black_library(os.path.join(ROOT, "build", "ldraw"))

W, H = 2400, 900
WIDE = 41                                   # studs: the wider word sets the camera for both
CAM = bt.camera(WIDE)
COL1 = {"B": bt.BLUE, "R": bt.RED, "I": bt.YELLOW, "C": bt.GREEN, "K": bt.ORANGE}
COL2 = [bt.ORANGE, bt.AZURE, bt.RED, bt.GREEN, bt.BLUE, bt.YELLOW]     # F R I D A Y
jobs, manifest = [], {"w": W, "h": H, "sprites": {}}


def job(name, lines, cam=CAM, w=W, h=H, **kw):
    ldr = os.path.join(OUT, name + ".ldr")
    bt.write_ldr(ldr, lines)
    jobs.append((ldr, os.path.join(OUT, name + ".png"), cam, w, h, kw))
    manifest["sprites"][name] = name + ".png"


def shifted(bricks, width):
    """Centre a word 'width' studs wide under the camera set up for WIDE studs."""
    dx = (WIDE - width) / 2
    for b in bricks:
        b.x += dx
    return bricks


def letter_sprites(tag, text, colours, slots=None):
    """One sprite per letter of 'text' in the given colours; slots: indices to keep."""
    bricks, width = bt.word(text, colours)
    shifted(bricks, width)
    for i, ch in enumerate(text):
        if slots is None or i in slots:
            job(f"{tag}{i}", [b.line() for b in bricks if b.letter == i])
    return bricks, width


# word 1: BLACK in black, BRICK in colour, and the bases
letter_sprites("w1k_", "BLACK", None)                                   # w1k_0..4  B L A C K
b1, width1 = letter_sprites("w1c_", "BRICK", [COL1[c] for c in "BRICK"])  # w1c_0..4  B R I C K
dx1 = (WIDE - width1) / 2
base1 = []                                   # the base, shifted the same way as the letters
for ln in bt.base_lines(width1, bt.WHITE):
    f = ln.split()
    f[2] = f"{float(f[2]) + dx1 * 20:g}"
    base1.append(" ".join(f))
job("base1", base1)

# R and I going up brick by brick (bottom row first)
for slot, tag in ((1, "r"), (2, "i")):
    mine = [b for b in b1 if b.letter == slot]
    for k in range(1, len(mine) + 1):
        job(f"build_{tag}{k:02d}", [b.line() for b in mine[:k]])
    manifest[f"build_{tag}"] = len(mine)

# word 2: FRIDAY in black and in colour
letter_sprites("w2k_", "FRIDAY", None)
b2, width2 = letter_sprites("w2c_", "FRIDAY", COL2)
job("base2", bt.base_lines(width2, bt.WHITE))

# the question mark (its own tighter camera), yellow on a black base
q, qw = bt.word("?", [bt.YELLOW])
job("question", bt.base_lines(qw, bt.BLACK, margin=2) + [b.line() for b in q],
    cam=bt.camera(qw, lat=13, lon=18, dist=5200), w=1400, h=1700, fov=3.9)

with ThreadPoolExecutor(6) as ex:
    list(ex.map(lambda j: bt.render(j[0], j[1], j[2], w=j[3], h=j[4], **j[5]), jobs))
from PIL import Image
manifest["box"] = {}
for name in manifest["sprites"]:
    im = Image.open(os.path.join(OUT, name + ".png"))
    manifest["box"][name] = im.split()[3].getbbox()        # x0, y0, x1, y1 in sprite pixels
    manifest["size"] = manifest.get("size", {})
    manifest["size"][name] = im.size
with open(os.path.join(OUT, "manifest.js"), "w") as fh:
    fh.write("window.SPRITES = " + json.dumps(manifest) + ";\n")
print(len(jobs), "sprites ->", OUT)
