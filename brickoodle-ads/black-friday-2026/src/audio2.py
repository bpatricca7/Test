"""Sound for the museum reel: a quiet room hum, the crate lifting, brick clicks
as the dog goes up, "sold out" stamps, and a light beat under the last lines.
If build/vo/vo.wav exists (the narration, 44.1 kHz 16-bit) it is laid on top
and the music is turned down under it.
    python3 src/audio2.py   ->   build/audio-reel2.wav
"""
import json
import os
import wave

import numpy as np

import sfx
from sfx import SR, bell, click, noise, pluck, sweep, tone, whoosh

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ev = json.load(open(os.path.join(ROOT, "build", "events-reel2.json")))
DUR, MARKS = ev["DUR"], ev["MARKS"]
fx, music = sfx.Mix(DUR), sfx.Mix(DUR)
PENTA = [523.25, 659.25, 783.99]

for e in ev["EVENTS"]:
    t, kind, p = e["t"], e["type"], e.get("p", 0)
    if kind == "hum":                                   # the room before the lights come on
        d = MARKS["reveal"] - t
        tt = sfx.t_(d)
        env = np.minimum(1, tt / 1.0) * np.minimum(1, (d - tt) / 0.15)
        music.put((np.sin(2 * np.pi * 55 * tt) + 0.6 * np.sin(2 * np.pi * 82.4 * tt) + 0.3 * np.sin(2 * np.pi * 110.3 * tt))
                  * env * (0.8 + 0.2 * np.sin(2 * np.pi * 0.7 * tt)), t, 0.09)
    elif kind == "tick":
        fx.put(tone(1760, 0.25, 0.05), t, 0.12)
    elif kind == "lights":                              # crate up, lights on
        fx.put(whoosh(0.45), t - 0.05, 1.3)
        fx.put(sweep(110, 44, 0.6, 0.22), t + 0.05, 0.8)
        fx.put(noise(0.05, 0.012), t + 0.05, 0.35)
        for f in (261.63, 329.63, 392.0, 523.25):
            fx.put(tone(f, 1.6, 0.5, (1, 0.5, 0.33, 0.25)), t + 0.08, 0.06)
        fx.put(bell(1046.5), t + 0.1, 0.16)
    elif kind == "ding":
        fx.put(bell(880), t, 0.22)
    elif kind == "ding2":
        fx.put(bell(1318.51), t, 0.15)
    elif kind == "pop":
        fx.put(sweep(520, 190, 0.12, 0.045), t, 0.5)
    elif kind == "key":
        fx.put(tone(2100 + 500 * sfx.rng.random(), 0.03, 0.005), t, 0.1)
        fx.put(noise(0.012, 0.0025), t, 0.12)
    elif kind == "click":
        fx.put(click(p), t, 0.7)
    elif kind == "whoosh":
        fx.put(whoosh(0.3), t - 0.08, 0.9)
    elif kind == "stamp":
        fx.put(sweep(150, 70, 0.12, 0.04), t, 0.55)
        fx.put(noise(0.05, 0.012, bright=False), t, 0.6)
    elif kind == "pop2":
        fx.put(pluck(PENTA[round(p * 2)] * 1.0), t, 0.45)
        fx.put(noise(0.015, 0.003), t, 0.18)
    elif kind == "chord":
        for k, f in enumerate((523.25, 659.25, 783.99, 1046.5, 1174.66)):
            fx.put(bell(f), t + 0.028 * k, 0.11)

# ---- music: soft plucks once the lights are on, a beat from "make the one nobody does" ----
BEAT = 0.5
ROOTS = {"C": 65.41, "Am": 55.0, "F": 87.31, "G": 98.0}
ARPS = {"C": (523.25, 659.25, 783.99, 659.25), "Am": (440.0, 523.25, 659.25, 523.25),
        "F": (349.23, 440.0, 523.25, 440.0), "G": (392.0, 493.88, 587.33, 493.88)}
start = MARKS["reveal"] + 0.6
n = 0
while start + n * BEAT < DUR - 0.3:
    t = start + n * BEAT
    chord = ("C", "Am", "F", "G")[(n // 4) % 4]
    full = t >= MARKS["gallery"] - 0.05
    for j in range(2):
        music.put(pluck(ARPS[chord][(2 * n + j) % 4]), t + j * BEAT / 2, 0.075 if full else 0.05)
    music.put(tone(ROOTS[chord], 0.4, 0.2, (1, 0.5, 0.25)), t, 0.2 if full else 0.1)
    if full:
        music.put(sweep(125, 46, 0.26, 0.1), t, 0.5)
        music.put(noise(0.05, 0.014), t + BEAT / 2, 0.05)
    n += 1

# ---- the narration, when there is one ----
vo_path = os.path.join(ROOT, "build", "vo", "vo.wav")
has_vo = os.path.exists(vo_path)
if has_vo:
    with wave.open(vo_path) as w:
        assert w.getframerate() == SR and w.getsampwidth() == 2
        raw = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(float) / 32768
        vo = raw.reshape(-1, w.getnchannels()).mean(axis=1)
    vo *= 0.8 / np.max(np.abs(vo))
    for a, b in MARKS["lines"]:
        music.gain(a - 0.1, b + 0.1, 0.45)
        fx.gain(a - 0.1, b + 0.1, 0.7)

out = sfx.Mix(DUR)
out.buf += fx.buf + music.buf
if has_vo:
    out.put(vo, 0.0, 1.5)
rms = out.finish(os.path.join(ROOT, "build", "audio-reel2.wav"))
print(f"audio {DUR}s, rms {rms:.3f}, narration: {'yes' if has_vo else 'no'}")
