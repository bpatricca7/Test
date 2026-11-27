"""Sound for the reel: brick clicks and pops on the cues the page lists
(build/events.json), and a light 120 BPM beat from the moment the screen goes
black.  Everything is synthesised here; nothing is sampled.
    python3 src/audio.py   ->   build/audio.wav
"""
import json
import os
import wave

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 44100
ev = json.load(open(os.path.join(ROOT, "build", "events.json")))
DUR = ev["DUR"]
mix = np.zeros(int(SR * (DUR + 1.0)))
rng = np.random.default_rng(27)


def t_(d):
    return np.arange(int(SR * d)) / SR


def put(sig, at, amp=1.0):
    i = int(at * SR)
    if i < 0 or i >= len(mix):
        return
    sig = sig[: len(mix) - i]
    mix[i:i + len(sig)] += amp * sig


def tone(f, d, tau, harm=(1.0,)):
    t = t_(d)
    return sum(a * np.sin(2 * np.pi * f * (k + 1) * t) for k, a in enumerate(harm)) * np.exp(-t / tau)


def sweep(f0, f1, d, tau):
    t = t_(d)
    f = f0 * (f1 / f0) ** (t / d)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tau)


def noise(d, tau, bright=True):
    n = rng.standard_normal(int(SR * d))
    n = np.diff(n, prepend=0) if bright else np.convolve(n, np.ones(24) / 24, mode="same")
    return n * np.exp(-t_(d) / tau)


def click(p):                       # a brick snapping on; p 0..1 raises the pitch
    s = np.zeros(int(SR * 0.09))
    for sig, a in ((tone(1500 + 1500 * p, 0.06, 0.011), 0.45), (noise(0.02, 0.0035), 0.28),
                   (tone(330, 0.09, 0.02), 0.4)):
        s[: len(sig)] += a * sig
    return s


def pluck(f, tau=0.11):
    return tone(f, tau * 6, tau, (1.0, 0.4, 0.2))


def bell(f, amp=1.0):
    parts = ((1.0, 1.0, 0.55), (2.76, 0.45, 0.3), (5.4, 0.22, 0.18), (8.93, 0.1, 0.1))
    d = 1.6
    return amp * sum(a * tone(f * r, d, tau) for r, a, tau in parts)


PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98]
for e in ev["EVENTS"]:
    t, kind, p = e["t"], e["type"], e.get("p", 0)
    if kind == "click":
        put(click(p), t, 0.8)
    elif kind == "rattle":
        for k in range(7):
            put(click(0.1 + 0.1 * rng.random()), t + 0.04 * k + 0.01 * rng.random(), 0.3)
    elif kind == "pop":
        put(sweep(560 - 90 * p, 170, 0.14, 0.05), t, 0.7)
        put(noise(0.02, 0.004), t, 0.25)
    elif kind == "thud":
        put(sweep(100, 48, 0.22, 0.075), t, 0.55)
        put(noise(0.1, 0.03, bright=False), t, 0.5)
    elif kind == "ding":
        put(bell(880), t, 0.3)
        put(sweep(120, 55, 0.25, 0.09), t, 0.5)
    elif kind == "ding2":
        put(bell(1318.51), t, 0.16)
    elif kind == "pop2":
        put(pluck(PENTA[round(p * (len(PENTA) - 1))]), t, 0.42)
        put(noise(0.015, 0.003), t, 0.18)
    elif kind == "boom":
        put(sweep(115, 40, 0.7, 0.26), t, 0.95)
        put(noise(0.3, 0.1, bright=False), t, 1.2)
        for f in (261.63, 329.63, 392.0, 523.25):
            put(tone(f, 1.4, 0.45, (1, 0.5, 0.33, 0.25, 0.2)), t, 0.07)
    elif kind == "whoosh":
        d = 0.24
        n = np.convolve(rng.standard_normal(int(SR * d)), np.ones(9) / 9, mode="same")
        put(np.diff(n, prepend=0) * np.sin(np.pi * t_(d) / d) ** 2, t - 0.06, 0.9)
    elif kind == "key":
        put(tone(2100 + 500 * rng.random(), 0.03, 0.005), t, 0.1)
        put(noise(0.012, 0.0025), t, 0.12)
    elif kind == "chord":
        for k, f in enumerate((523.25, 659.25, 783.99, 1046.5, 1174.66)):
            put(bell(f), t + 0.028 * k, 0.11)

# ---- the beat: starts when the background goes black ----
start = next(e["t"] for e in ev["EVENTS"] if e["type"] == "boom")
BEAT = 0.5
ROOTS = {"C": 65.41, "Am": 55.0, "F": 87.31, "G": 98.0}
ARPS = {"C": (523.25, 659.25, 783.99, 659.25), "Am": (440.0, 523.25, 659.25, 523.25),
        "F": (349.23, 440.0, 523.25, 440.0), "G": (392.0, 493.88, 587.33, 493.88)}
n = 0
while start + n * BEAT < DUR - 0.3:
    t = start + n * BEAT
    chord = "C" if n < 4 else "Am" if n < 8 else "F" if n < 12 else "G" if n < 13 else "C"
    if n > 0:
        put(sweep(125, 46, 0.26, 0.1), t, 0.55)                    # kick
    put(noise(0.05, 0.014), t + BEAT / 2, 0.055)                    # hat
    if n % 2 == 1:
        put(noise(0.16, 0.05) * 0.5 + noise(0.16, 0.05, bright=False) * 3, t, 0.1)   # clap
    for j in range(2):                                              # bass, octave on the off-beat
        put(tone(ROOTS[chord] * (2 if j else 1), 0.24, 0.13, (1, 0.5, 0.25)), t + j * BEAT / 2, 0.26)
    if n >= 1:
        for j in range(2):
            put(pluck(ARPS[chord][(2 * n + j) % 4]), t + j * BEAT / 2, 0.085)
    n += 1

mix = mix[: int(SR * DUR)]
fade = int(SR * 0.3)
mix[-fade:] *= np.linspace(1, 0, fade)
mix = np.tanh(mix * 1.15)
mix *= 0.89 / np.max(np.abs(mix))
pcm = (np.stack([mix, mix], axis=1) * 32767).astype("<i2")
with wave.open(os.path.join(ROOT, "build", "audio.wav"), "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print(f"audio {DUR}s, rms {np.sqrt(np.mean(mix ** 2)):.3f}")
