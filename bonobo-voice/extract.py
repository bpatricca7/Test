"""Measure every call. Usage: python extract.py bonobo bv.zip out_dir | python extract.py pig pigs.zip key.xlsx out_dir | python extract.py ungulate ung.zip out_dir
V_ tone (spectrum shape)   R_ roughness   P_ pitch (bonobo: the authors' f0 tracks; others: autocorrelation)   D_ length and loudness shape over time
T_ timing around the call  L_ loudness    N_ BACKGROUND only: the quietest half of the half-second before and after the call (bonobo only)"""
import sys, io, re, zipfile, warnings; warnings.filterwarnings("ignore")
import numpy as np, pandas as pd
from multiprocessing import Pool
from scipy.signal import resample_poly
from scipy.io import wavfile
SR, NF, HOP = 44100, 1024, 220; F = np.fft.rfftfreq(NF, 1 / SR); W = np.hanning(NF); EPS = 1e-12
mel = lambda f: 2595 * np.log10(1 + f / 700); ed = 700 * (10 ** (np.linspace(mel(100), mel(16000), 22) / 2595) - 1)
FB = np.array([np.clip(np.minimum((F - a) / (b - a), (c - F) / (c - b)), 0, None) for a, b, c in zip(ed, ed[1:], ed[2:])]); FB /= FB.sum(1, keepdims=True)
def load(b):
    sr, x = wavfile.read(io.BytesIO(b)); x = x.astype(float) / (np.iinfo(x.dtype).max if x.dtype.kind == "i" else 1); x = x.mean(1) if x.ndim > 1 else x
    if sr != SR: g = np.gcd(sr, SR); x = resample_poly(x, SR // g, sr // g)
    return x, sr
def frames(x):
    if len(x) < NF: x = np.pad(x, (0, NF - len(x)))
    return np.lib.stride_tricks.sliding_window_view(x, NF)[::HOP]
def shape(fr, tag):
    S = np.abs(np.fft.rfft((fr - fr.mean(1, keepdims=True)) * W, axis=1)) ** 2 + EPS; k = (F >= 100) & (F <= 16000); s = S[:, k]; f = F[k]; p = s / s.sum(1, keepdims=True); c = np.cumsum(p, 1)
    cen = p @ f; m = np.log(S @ FB.T + EPS); m = m - m.mean(1, keepdims=True)
    q = {"cent": cen, "spread": np.sqrt((p * (f - cen[:, None]) ** 2).sum(1)), "flat": np.exp(np.log(s).mean(1)) / s.mean(1), "entropy": -(p * np.log(p)).sum(1) / np.log(len(f)),
         "q25": f[(c < .25).sum(1).clip(0, len(f) - 1)], "q50": f[(c < .5).sum(1).clip(0, len(f) - 1)], "q75": f[(c < .75).sum(1).clip(0, len(f) - 1)], "peak": f[s.argmax(1)]}
    for h in ("cent", "spread", "q25", "q50", "q75", "peak"): q[h] = np.log2(q[h].clip(50))
    o = {f"{tag}{a}_m": v.mean() for a, v in q.items()}; o |= {f"{tag}{a}_sd": v.std() for a, v in q.items()}; o |= {f"{tag}mel{i:02d}": v for i, v in enumerate(m.mean(0))}; return o
def acorr(fr, lo=80, hi=6000):
    z = (fr - fr.mean(1, keepdims=True)) * W; n = 2 * NF; r = np.fft.irfft(np.abs(np.fft.rfft(z, n, axis=1)) ** 2, axis=1); w = np.fft.irfft(np.abs(np.fft.rfft(W, n)) ** 2)
    a, b = int(SR / hi), int(SR / lo); r = r[:, a:b] / (r[:, :1] + EPS) / (w[a:b] / w[0]); r[:, 1:-1][~((r[:, 1:-1] > r[:, :-2]) & (r[:, 1:-1] >= r[:, 2:]))] = -1
    top = r.max(1); first = (r > .85 * top[:, None]).argmax(1); return top.clip(0, .999), SR / (first + a)
def track(f0, tag="P_"):
    if len(f0) < 3: return {}
    l = np.log2(f0); n = len(l); t = np.linspace(0, 1, n); d = np.abs(np.diff(l)); return {tag + "med": np.median(l), tag + "max": np.percentile(l, 95), tag + "min": np.percentile(l, 5), tag + "range": np.percentile(l, 95) - np.percentile(l, 5),
        tag + "start": l[:max(1, n // 4)].mean(), tag + "end": l[-max(1, n // 4):].mean(), tag + "slope": np.polyfit(t, l, 1)[0], tag + "bend": np.polyfit(t, l, 2)[0], tag + "jit": np.median(d), tag + "jump": (d > .15).mean()}
def measure(x, a, b, f0=None):
    c = x[a:b]; fr = frames(c); e = (fr ** 2).mean(1); fr = fr[e > e.max() * 10 ** -2.5]; o = shape(fr, "V_"); h, fa = acorr(fr); g = h > .5
    o |= {"R_hnr_m": (10 * np.log10(h.clip(.01) / (1 - h.clip(.01)))).mean(), "R_harm_sd": h.std(), "R_noisy": (h < .5).mean()}
    n = 88; env = np.sqrt((c[:len(c) // n * n].reshape(-1, n) ** 2).mean(1)); env = env / (env.mean() + EPS); E = np.abs(np.fft.rfft((env - env.mean()) * np.hanning(len(env)), 1024)) ** 2; mf = np.fft.rfftfreq(1024, n / SR); tot = E[(mf > 2) & (mf < 250)].sum() + EPS
    o |= {"R_am_slow": E[(mf > 2) & (mf < 20)].sum() / tot, "R_am_mid": E[(mf >= 20) & (mf < 70)].sum() / tot, "R_am_rough": E[(mf >= 70) & (mf < 200)].sum() / tot, "R_depth": env.std()}
    t = np.linspace(0, 1, len(env)); w = env ** 2 / ((env ** 2).sum() + EPS); tc = (w * t).sum(); o |= {"D_dur": np.log2(len(c) / SR), "D_center": tc, "D_width": np.sqrt((w * (t - tc) ** 2).sum()), "D_peak": t[env.argmax()]}
    o |= track(fa[g] if f0 is None else f0); o["L_call"] = 10 * np.log10((c ** 2).mean() + EPS); o["L_peak"] = 20 * np.log10(np.abs(c).max() + EPS); o["L_clip"] = (np.abs(c) > .985).mean(); return o
def bonobo(k):
    z = zipfile.ZipFile(sys.argv[2]); x, _ = load(z.read(f"calls/{k}.wav")); tg = z.read(f"calls/{k}.TextGrid").decode("utf-8", "replace").split(); i = tg.index(f'"{k}"'); a, b = float(tg[i - 2]), float(tg[i - 1]); f0 = np.array([])
    try: q = pd.read_csv(io.BytesIO(z.read(f"f0/{k}_f0.csv"))); q = q[(q.time >= a) & (q.time <= b)]; f0 = q.f0[q.confidence > max(.05, .25 * q.confidence.max())].values if len(q) else f0
    except KeyError: pass
    A, B = int(a * SR), int(b * SR); o = {"Call": k, "P_voiced": len(f0) / max(1, (b - a) / .005)} | measure(x, A, B, f0); gap = int(.02 * SR); sides = [s for s in (x[:max(0, A - gap)], x[B + gap:]) if len(s) > NF]
    if sides:
        fr = np.vstack([frames(s) for s in sides]); e = (fr ** 2).mean(1); q = fr[e <= np.median(e)]; o |= shape(q, "N_"); fl = 10 * np.log10((q ** 2).mean() + EPS); o |= {"L_bg": fl, "L_snr": o["L_call"] - fl, "T_around": 10 * np.log10(e.max() + EPS) - fl, "T_busy": (e > np.median(e) * 10).mean()}
    return o
def other(k):
    try: x, sr = load(zipfile.ZipFile(sys.argv[2]).read(k)); return {"file": k.split("/")[-1], "sr": sr} | measure(x, 0, len(x))
    except Exception as ex: return {"file": k.split("/")[-1], "error": repr(ex)[:80]}
if __name__ == "__main__":
    kind = sys.argv[1]; out = sys.argv[-1]; z = zipfile.ZipFile(sys.argv[2])
    if kind == "bonobo":
        m = pd.read_csv(io.BytesIO(z.read("00_corpus_description.csv")), sep="\t"); D = pd.DataFrame(Pool(4).map(bonobo, m.Call, chunksize=20)); d = m[["Call", "Sequence", "Date", "Labels", "Location", "Context", "Zoo", "Individual", "Sex", "Age", "f0DetectionRating"]].merge(D, on="Call")
        SEEN = ["Bolombo", "Hortense", "Jill", "Kumbuka", "Zamba", "Zuani", "Busira", "Djanoa", "Lina", "Vifijo"]; s = d.Individual.isin(SEEN); d[s].to_parquet(out + "/search.parquet"); d[~s].to_parquet(out + "/sealed.parquet"); print(s.sum(), "calls from 10 known bonobos;", (~s).sum(), "from", d[~s].Individual.nunique(), "sealed bonobos")
    else:
        D = pd.DataFrame(Pool(4).map(other, [n for n in z.namelist() if n.lower().endswith(".wav") and "__MACOSX" not in n], chunksize=20)); D.to_parquet(f"{out}/{kind}_sounds.parquet"); print(kind, len(D), "files", D.get("error", pd.Series(dtype=str)).notna().sum(), "unreadable", D.sr.value_counts().to_dict())
    print("empty cells:", D.isna().sum()[lambda v: v > 0].to_dict())
