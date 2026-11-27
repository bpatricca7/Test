"""Sound for the speedrun reel: countdown beeps, brick ticks that climb in
pitch, a ding on every split, and a chiptune loop (square waves and noise)
that runs for exactly as long as the build, then a short victory jingle.
    python3 src/audio3.py   ->   build/audio-reel3.wav
"""
import json
import os


import sfx
from sfx import hz, noise, square, tri

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ev = json.load(open(os.path.join(ROOT, "build", "events-reel3.json")))
DUR, M = ev["DUR"], ev["MARKS"]
fx, music = sfx.Mix(DUR), sfx.Mix(DUR)


for e in ev["EVENTS"]:
    t, kind, p = e["t"], e["type"], e.get("p", 0)
    if kind == "ready":
        fx.put(square(hz("A4"), 0.12), t, 0.22)
    elif kind == "go":
        fx.put(square(hz("A5"), 0.4, tau=0.25), t, 0.3)
        fx.put(sfx.sweep(120, 45, 0.4, 0.14), t, 0.7)
    elif kind == "click":
        fx.put(sfx.click(p), t, 0.5)
    elif kind == "split":
        for k, n in enumerate(("E6", "A6")):
            fx.put(square(hz(n), 0.09, 0.25), t + 0.07 * k, 0.16)
    elif kind == "finish":
        for k, n in enumerate(("C5", "E5", "G5", "C6", "E6", "G6")):          # the victory run-up
            music.put(square(hz(n), 0.11, 0.25), t + 0.085 * k, 0.2)
        for n in ("C5", "E5", "G5", "C6"):
            music.put(square(hz(n), 1.3, 0.5, tau=0.5), t + 0.52, 0.12)
        fx.put(sfx.sweep(115, 40, 0.7, 0.26), t, 0.9)
        fx.put(noise(0.9, 0.3), t + 0.52, 0.18)
    elif kind == "check":
        fx.put(square(hz(("C6", "E6", "G6")[round(p * 2)]), 0.14, 0.25, tau=0.08), t, 0.2)
        fx.put(noise(0.02, 0.004), t, 0.2)
    elif kind == "chord":
        for k, n in enumerate(("C5", "E5", "G5", "B5", "D6")):
            fx.put(sfx.bell(hz(n)), t + 0.028 * k, 0.1)

# ---- the run: 160 BPM, a bar per chord, sixteenth-note arpeggios ----
BEAT = 60 / 160
S = BEAT / 4
PROG = [("A2", ("A4", "C5", "E5", "A5")), ("F2", ("F4", "A4", "C5", "F5")),
        ("C3", ("G4", "C5", "E5", "G5")), ("G2", ("G4", "B4", "D5", "G5"))]
ARP = (0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 3, 1, 2)
step, t = 0, M["go"]
while t < M["done"] - 0.02:
    bar, pos = (step // 16) % 4, step % 16
    root, chord = PROG[bar]
    music.put(square(hz(chord[ARP[pos]]) * 2, S * 0.9, 0.25), t, 0.085)                 # lead
    if pos % 2 == 0:
        music.put(tri(hz(root) * (2 if pos % 4 == 2 else 1), S * 1.8), t, 0.3)       # bass
        music.put(noise(0.03, 0.008), t, 0.05)                                       # hat
    if pos % 8 == 0:
        music.put(sfx.sweep(130, 48, 0.2, 0.07), t, 0.5)                             # kick
    if pos % 8 == 4:
        music.put(noise(0.12, 0.035), t, 0.13)                                       # snare
    step, t = step + 1, t + S

# ---- after the finish: a calm half-time loop under the last lines ----
t, step = M["done"] + 1.9, 0
OUT = [("C3", ("E5", "G5", "C6")), ("F2", ("F5", "A5", "C6")), ("G2", ("G5", "B5", "D6")), ("C3", ("E5", "G5", "C6"))]
while t < DUR - 0.4:
    root, chord = OUT[(step // 8) % 4]
    music.put(square(hz(chord[step % 3]), S * 1.8, 0.25, tau=0.12), t, 0.06)
    if step % 4 == 0:
        music.put(tri(hz(root), S * 3.6), t, 0.22)
    step, t = step + 1, t + 2 * S

out = sfx.Mix(DUR)
out.buf += fx.buf + music.buf
print(f"audio {DUR}s, rms {out.finish(os.path.join(ROOT, 'build', 'audio-reel3.wav')):.3f}")
