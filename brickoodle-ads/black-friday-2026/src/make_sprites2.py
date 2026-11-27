"""Sprites for the museum ad ("the rarest set in the world"): the plinth, the
three exhibits, and the dog going up brick by brick.  One camera for all, so
they stack:  build/sprites2/<name>.png  +  build/sprites2/manifest.js"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bricktype as bt
import exhibits as ex

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "build", "sprites2")
os.makedirs(OUT, exist_ok=True)
bt.deep_black_library(os.path.join(ROOT, "build", "ldraw"))

W, H, FOV = 2000, 1700, 7.0
CAM = bt.camera_at(ex.PLINTH * 10, -120)
STEP = 2                                     # bricks added per build frame
jobs, manifest = [], {"w": W, "h": H, "sprites": []}


def job(name, lines):
    ldr = os.path.join(OUT, name + ".ldr")
    bt.write_ldr(ldr, lines)
    jobs.append((ldr, os.path.join(OUT, name + ".png")))
    manifest["sprites"].append(name)


job("plinth", bt.plinth_lines(ex.PLINTH))
for name in ex.ALL:
    job(name, [b.line() for b in ex.bricks(name)])
dog = ex.bricks("dog")
steps = list(range(STEP, len(dog), STEP))
for i, k in enumerate(steps, 1):
    job(f"dog_b{i:02d}", [b.line() for b in dog[:k]])
manifest["dog_steps"] = len(steps)           # the step after the last one is the finished dog

with ThreadPoolExecutor(6) as pool:
    list(pool.map(lambda j: bt.render(j[0], j[1], CAM, w=W, h=H, fov=FOV), jobs))
manifest["box"] = {n: Image.open(os.path.join(OUT, n + ".png")).split()[3].getbbox() for n in manifest["sprites"]}
with open(os.path.join(OUT, "manifest.js"), "w") as fh:
    fh.write("window.SPRITES2 = " + json.dumps(manifest) + ";\n")
print(len(jobs), "sprites ->", OUT)
