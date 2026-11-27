"""Sound for the "choose your build" reel: a blip each time the cursor moves,
a jingle on the pick, key taps, and a slow chiptune loop underneath.
    python3 src/audio4.py   ->   build/audio-reel4.wav
"""
import json
import os

import sfx
from sfx import hz, noise, square, tri

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ev = json.load(open(os.path.join(ROOT, "build", "events-reel4.json")))
DUR, M = ev["DUR"], ev["MARKS"]
fx, music = sfx.Mix(DUR), sfx.Mix(DUR)

for e in ev["EVENTS"]:
    t, kind, p = e["t"], e["type"], e.get("p", 0)
    if kind == "move":
        fx.put(square(hz(("C5", "D5", "E5", "G5")[round(p * 3)]), 0.09, 0.25), t, 0.22)
        fx.put(square(hz(("C6", "D6", "E6", "G6")[round(p * 3)]), 0.07, 0.25), t + 0.06, 0.14)
    elif kind == "pick":
        for k, n in enumerate(("C5", "E5", "G5", "C6", "E6", "G6")):
            fx.put(square(hz(n), 0.1, 0.25), t + 0.07 * k, 0.2)
        for n in ("C5", "E5", "G5", "C6"):
            fx.put(square(hz(n), 0.9, 0.5, tau=0.35), t + 0.44, 0.1)
        fx.put(sfx.sweep(115, 40, 0.6, 0.22), t, 0.8)
    elif kind == "whoosh":
        fx.put(sfx.whoosh(0.3), t - 0.08, 0.9)
    elif kind == "key":
        fx.put(sfx.tone(2100 + 500 * sfx.rng.random(), 0.03, 0.005), t, 0.1)
        fx.put(noise(0.012, 0.0025), t, 0.12)
    elif kind == "pop":
        fx.put(sfx.click(0.8), t, 0.7)
        fx.put(square(hz("G6"), 0.12, 0.25, tau=0.07), t, 0.16)
    elif kind == "chord":
        for k, n in enumerate(("C5", "E5", "G5", "B5", "D6")):
            fx.put(sfx.bell(hz(n)), t + 0.028 * k, 0.1)

# a relaxed menu loop: 120 BPM, eighth-note plucks over a triangle bass
S = 0.25
PROG = [("C3", ("E5", "G5", "C6", "G5")), ("A2", ("E5", "A5", "C6", "A5")),
        ("F2", ("F5", "A5", "C6", "A5")), ("G2", ("G5", "B5", "D6", "B5"))]
t, step = 0.0, 0
while t < DUR - 0.4:
    root, chord = PROG[(step // 8) % 4]
    quiet = M["pick"] <= t < M["pick"] + 1.3                     # leave room for the pick jingle
    music.put(square(hz(chord[step % 4]), S * 0.9, 0.25, tau=0.1), t, 0.02 if quiet else 0.06)
    if step % 4 == 0:
        music.put(tri(hz(root), S * 3.6), t, 0.1 if quiet else 0.24)
    if step % 2 == 0:
        music.put(noise(0.03, 0.008), t, 0.035)
    if step % 8 == 4:
        music.put(noise(0.1, 0.03), t, 0.08)
    step, t = step + 1, t + S

out = sfx.Mix(DUR)
out.buf += fx.buf + music.buf
print(f"audio {DUR}s, rms {out.finish(os.path.join(ROOT, 'build', 'audio-reel4.wav')):.3f}")
