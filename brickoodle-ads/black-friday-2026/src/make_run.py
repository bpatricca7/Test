"""Frames for the speedrun ad: the Gable House (a real 501-piece model from this
repo) going up part by part in the order its instruction booklet places them,
while the camera circles it.   build/run/f0000.png ...  +  build/run/run.js

    python3 src/make_run.py            every frame
    python3 src/make_run.py 0 200 416  just these frames (to check the framing)
"""
import json
import math
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bricktype as bt
import flatten

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL = os.path.join(os.path.dirname(os.path.dirname(ROOT)), "gable-house-lego", "model", "gable_house.mpd")
OUT = os.path.join(ROOT, "build", "run")
os.makedirs(OUT, exist_ok=True)
bt.deep_black_library(os.path.join(ROOT, "build", "ldraw"))

FPS, SIZE, FOV, DIST = 30, 1200, 18.0, 3050
PRE, BUILD, HOLD = 30, 252, 1                    # frames: before "go", the build, the finished model (then held)
TARGET = (325, -120, 320)
# where each part of the run ends, as a count of parts placed (from the booklet's sections and steps)
SPLITS = [("The lot", 57), ("Walls", 165), ("Porch", 183), ("Gable", 244), ("Roof", 359), ("Garden & trees", 501)]

parts = flatten.flatten(MODEL)
lines = [flatten.line(p) for p in parts]
N = len(parts)
assert N == SPLITS[-1][1]


def smooth(u):
    u = min(1, max(0, u))
    return 0.5 - 0.5 * math.cos(math.pi * u)


def count(f):                                    # parts in place on frame f
    if f < PRE:
        return 2
    return min(N, 2 + round((N - 2) * (f - PRE + 1) / BUILD))


def camera(f):
    t, t_done = f / FPS, (PRE + BUILD) / FPS
    u = smooth(t / t_done)
    lon, lat, dist = -235 + 270 * u, 36 - 9 * u, DIST
    if t > t_done:
        s = min(1, (t - t_done) / (HOLD / FPS))
        e = 1 - (1 - s) ** 3
        lon, dist = 35 - 25 * e, DIST - 350 * e       # drift round to the front door and move in
    la, lo = math.radians(lat), math.radians(lon)
    pos = (TARGET[0] + dist * math.sin(lo) * math.cos(la), TARGET[1] - dist * math.sin(la),
           TARGET[2] - dist * math.cos(lo) * math.cos(la))
    return [f"{v:.2f}" for v in (*pos, *TARGET, 0, -1, 0)]


def render(f):
    ldr, png = os.path.join(OUT, f"f{f:04d}.ldr"), os.path.join(OUT, f"f{f:04d}.png")
    with open(ldr, "w") as fh:
        fh.write("0 Gable house, speedrun frame\n" + "\n".join(lines[:count(f)]) + "\n")
    cmd = ["xvfb-run", "-a", "-s", "-screen 0 1600x1600x24", "leocad", "-l", bt.LDRAW, ldr, "-i", png,
           "-w", str(SIZE), "-h", str(SIZE), "--camera-position-ldraw", *camera(f), "--fov", str(FOV),
           "--zplanes", "100", "20000", "--aa-samples", "8", "--line-width", "1.5", "-ss", "5"]
    for _ in range(4):
        r = subprocess.run(cmd, capture_output=True, text=True)
        if os.path.exists(png) and "Saved" in r.stdout + r.stderr:
            os.remove(ldr)
            return f
    raise RuntimeError(f"leocad failed on frame {f}\n" + r.stdout + r.stderr)


total = PRE + BUILD + HOLD
todo = [int(a) for a in sys.argv[1:]] or list(range(total))
with ThreadPoolExecutor(6) as pool:
    for i, f in enumerate(pool.map(render, todo)):
        if i % 60 == 0:
            print("frame", f, flush=True)

# when each split is reached: the first frame whose part count gets there
splits = []
for name, n in SPLITS:
    f = next(f for f in range(total) if count(f) >= n)
    splits.append({"name": name, "parts": n, "frame": f})
with open(os.path.join(OUT, "run.js"), "w") as fh:
    fh.write("window.RUN = " + json.dumps({"fps": FPS, "pre": PRE, "build": BUILD, "hold": HOLD, "parts": N,
                                           "counts": [count(f) for f in range(total)], "splits": splits}) + ";\n")
print(len(todo), "frames ->", OUT)
