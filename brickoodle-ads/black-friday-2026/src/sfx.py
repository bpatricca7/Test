"""Small synthesiser for the reels' sound: a mono mix buffer and a few brick-ish sounds."""
import wave

import numpy as np

SR = 44100
rng = np.random.default_rng(27)


def t_(d):
    return np.arange(int(SR * d)) / SR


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


def bell(f):
    parts = ((1.0, 1.0, 0.55), (2.76, 0.45, 0.3), (5.4, 0.22, 0.18), (8.93, 0.1, 0.1))
    return sum(a * tone(f * r, 1.6, tau) for r, a, tau in parts)


def whoosh(d=0.24):
    n = np.convolve(rng.standard_normal(int(SR * d)), np.ones(9) / 9, mode="same")
    return np.diff(n, prepend=0) * np.sin(np.pi * t_(d) / d) ** 2


def square(f, d, duty=0.5, tau=None):
    """A soft-edged square wave note."""
    t = t_(d)
    w = np.where((t * f) % 1.0 < duty, 1.0, -1.0)
    w = np.convolve(w, np.ones(5) / 5, mode="same")
    env = np.minimum(1, t / 0.004) * (np.exp(-t / tau) if tau else np.minimum(1, (d - t) / 0.01))
    return w * env


def tri(f, d):
    t = t_(d)
    return (2 * np.abs(2 * ((t * f) % 1.0) - 1) - 1) * np.minimum(1, t / 0.004) * np.minimum(1, (d - t) / 0.015)


NOTE = {n: 440 * 2 ** ((i - 9) / 12) for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}


def hz(name):                                    # "A4", "C#5"
    return NOTE[name[:-1]] * 2 ** (int(name[-1]) - 4)


class Mix:
    def __init__(self, dur):
        self.dur = dur
        self.buf = np.zeros(int(SR * (dur + 1.0)))

    def put(self, sig, at, amp=1.0):
        i = int(at * SR)
        if 0 <= i < len(self.buf):
            sig = sig[: len(self.buf) - i]
            self.buf[i:i + len(sig)] += amp * sig

    def gain(self, t0, t1, g, ramp=0.15):
        """Scale the mix between t0 and t1 (used to duck the music under a voice)."""
        env = np.ones(len(self.buf))
        a, b, r = int(t0 * SR), int(t1 * SR), int(ramp * SR)
        env[a:b] = g
        env[max(0, a - r):a] = np.linspace(1, g, a - max(0, a - r))
        env[b:b + r] = np.linspace(g, 1, len(env[b:b + r]))
        self.buf *= env

    def finish(self, path, peak=0.89):
        m = self.buf[: int(SR * self.dur)]
        fade = int(SR * 0.3)
        m[-fade:] *= np.linspace(1, 0, fade)
        m = np.tanh(m * 1.15)
        m *= peak / np.max(np.abs(m))
        pcm = (np.stack([m, m], axis=1) * 32767).astype("<i2")
        with wave.open(path, "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes(pcm.tobytes())
        return float(np.sqrt(np.mean(m ** 2)))
