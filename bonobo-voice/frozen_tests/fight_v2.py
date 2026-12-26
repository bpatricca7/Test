"""FROZEN v2 (skeptic). python fight_v2.py train.parquet test.parquet -> does the VOICE separate fight calls from ordinary calls within bonobos never heard before?
Main model, main effect and main p are the explorer's, unchanged: logistic regression on 5 measures (median pitch, top pitch, spectral entropy, harmonicity, length), centred within animal; score = mean over a sequence;
AUC within animal, animals combined with weights n1*n0/(n1+n0+1); p = labels shuffled between whole sequences, and again by whole dates, larger p kept.
Changed: the CONTROLS. N_ is digital silence here, so it is reported as null. The explorer's stand-in (V_mel00-03) is measured relative to the call, so a strong or high call lowers it: it is partly voice.
v2 puts those bands back on an absolute dB scale, and adds: pairs matched for loudness and low-band level, a pitch-only model, well-tracked calls only, and intervals that resample dates or animals."""
import sys, json, zlib, warnings; warnings.filterwarnings("ignore")
import numpy as np, pandas as pd
from scipy.stats import wilcoxon
from sklearn.linear_model import LogisticRegression
FIGHT = ["Agonistic_victim", "Agonistic_aggressor", "Agonistic_third-party"]
ORD = ["Foraging", "Pre-feeding", "Contact", "Grooming", "Nesting", "Play", "Room_shift", "Infant_Begging_to_mother"]
VOICE = ["P_med", "P_max", "V_entropy_m", "R_hnr_m", "D_dur"]; FLOOR = [f"V_mel{i:02d}" for i in range(4)]; LOW = [f"A_low{i}" for i in range(4)]; LOUD2 = ["L_call", "L_peak"]
C, NPERM, NBOOT, TOL = .03, 4000, 1000, 3.
def add_low(d):  # absolute level (dB) of the four lowest bands: the relative spectrum shape put back on the call's own level
    mel = lambda f: 2595 * np.log10(1 + f / 700); e = 700 * (10 ** (np.linspace(mel(100), mel(16000), 22) / 2595) - 1); M = d[[f"V_mel{i:02d}" for i in range(20)]].values.astype(float)
    off = np.log((np.exp(M) * (e[2:] - e[:-2]) / 2).sum(1)); return d.assign(**{n: 10 / np.log(10) * (M[:, i] - off) + d.L_call for i, n in enumerate(LOW)})
def center(X, a): X = X.astype(float).replace([np.inf, -np.inf], np.nan); return (X - X.groupby(a).transform("median")).fillna(0.)
def weights(t):  # every sequence equal; fight and ordinary equal within each animal
    w = 1 / t.groupby("Sequence")["Sequence"].transform("size"); g = w.groupby([t.Individual, t.y]).transform("sum"); w = w / g * w.groupby(t.Individual).transform("sum"); return (w / w.mean()).values
def model(tr, te, f, remove=None):
    f = [c for c in f if c in tr and c in te and tr[c].std() > 1e-6]  # rounding noise is not a feature
    if not f: return None
    A, B, w = center(tr[f], tr.Individual), center(te[f], te.Individual), weights(tr)
    if remove:  # coefficients from train only
        Z, Y = (np.c_[center(q[remove], q.Individual).values, np.ones(len(q))] for q in (tr, te)); s = np.sqrt(w)[:, None]; b = np.linalg.lstsq(Z * s, A.values * s, rcond=None)[0]; A, B = A - Z @ b, B - Y @ b
    sd = A.std(); return LogisticRegression(C=C, max_iter=2000).fit((A / sd).clip(-5, 5).values, tr.y, w).decision_function((B / sd).clip(-5, 5).values)
rank = lambda s: pd.Series(s).rank().values
W = lambda y: y.sum() * (~y).sum() / (len(y) + 1)
def auc_rows(R, y): n = y.sum(); return (R[:, y].sum(1) - n * (n + 1) / 2) / (n * (~y).sum())
def table(s, d): return d.assign(s=s).groupby("Sequence").agg(s=("s", "mean"), L=("L_call", "mean"), B=("A_low0", "mean"), **{c: (c, "first") for c in ("Context", "Individual", "Date", "day", "place", "zd")}).reset_index()
def groups(q, hi, lo, by):
    q = q[q.Context.isin(hi + lo)].sort_values(["Date", "Sequence"], kind="stable"); out = []
    for k, g in q.groupby(by):
        y = g.Context.isin(hi).values
        if 0 < y.sum() < len(y): out.append((k, g.reset_index(drop=True), y))
    return out
def perms(n, dt, rng): return np.argsort(rng.random((NPERM, n)), 1), np.argsort(rng.random((NPERM, dt.max() + 1))[:, dt], axis=1, kind="stable")
def compare(s, d, hi, lo, name, by="Individual", full=True):
    e = {"auc": None, "p": None, "n_animals": 0, "n_hi": 0, "n_lo": 0}
    if s is None: return e | {"void": True}
    G = groups(table(s, d), hi, lo, by)
    if not G: return e
    w = np.array([W(y) for *_, y in G]); w = w / w.sum(); each = np.array([auc_rows(rank(g.s)[None], y)[0] for _, g, y in G]); obs = float(w @ each)
    o = {"auc": obs, "n_animals": len({g.Individual[0] for _, g, _ in G}), "n_hi": int(sum(y.sum() for *_, y in G)), "n_lo": int(sum((~y).sum() for *_, y in G)), "each": {k: [round(float(a), 3), int(y.sum()), int((~y).sum())] for (k, _, y), a in zip(G, each)}}
    if not full: return o
    rng = np.random.default_rng(zlib.crc32(name.encode())); T = np.zeros((2, NPERM))
    for wi, (_, g, y) in zip(w, G):
        r = rank(g.s)
        for i, ix in enumerate(perms(len(y), pd.factorize(g.Date)[0], rng)): T[i] += wi * auc_rows(r[ix], y)
    p1 = [(1 + (t >= obs - 1e-9).sum()) / (NPERM + 1) for t in T]; p2 = [(1 + (abs(t - .5) >= abs(obs - .5) - 1e-9).sum()) / (NPERM + 1) for t in T]
    return o | {"p": max(p1), "p_sequences": p1[0], "p_dates": p1[1], "p_two_sided": max(p2), "p2_sequences": p2[0], "p2_dates": p2[1]}
def matched(s, d, hi, lo, name, cols, two=False):  # only pairs of sequences of one animal that lie within TOL dB of each other on every column in cols
    G = groups(table(s, d), hi, lo, "Individual"); N, K_ = np.zeros((3, NPERM)), np.zeros((3, NPERM)); n_pairs = 0; rng = np.random.default_rng(zlib.crc32(("m" + name).encode()))
    for _, g, y in G:
        v = g.s.values; K = np.all([abs(g[c].values[:, None] - g[c].values) < TOL for c in cols], axis=0) * 1.; M = K * ((v[:, None] > v) + .5 * (v[:, None] == v)); c = 1 / (len(y) + 1); n_pairs += int(K[np.ix_(y, ~y)].sum())
        for i, ix in enumerate((np.arange(len(y))[None], *perms(len(y), pd.factorize(g.Date)[0], rng))): Y = y[ix] * 1.; N[i] += c * ((Y @ M) * (1 - Y)).sum(1); K_[i] += c * ((Y @ K) * (1 - Y)).sum(1)
    if not n_pairs: return {"auc": None, "p": None, "pairs": 0}
    R = np.divide(N, K_, out=np.full_like(N, .5), where=K_ > 0); ob = R[0, 0]; f = (lambda t: abs(t - .5)) if two else (lambda t: t); return {"auc": round(float(ob), 4), "p": round(float(max((1 + (f(t) >= f(ob) - 1e-9).sum()) / (NPERM + 1) for t in R[1:])), 4), "pairs": n_pairs}
def boots(S, d, hi, lo):  # 90% intervals: resample whole zoo-dates, or whole animals; all scores share each resample, so differences are paired
    S = {k: v for k, v in S.items() if v is not None}; G = [groups(table(v, d), hi, lo, "Individual") for v in S.values()]
    if not G or not G[0]: return None
    rng = np.random.default_rng(7); days = sorted({z for _, g, _ in G[0] for z in g.zd}); ix = {z: i for i, z in enumerate(days)}; n = len(G[0]); out = {}
    for unit in ("dates", "animals"):
        cd = rng.multinomial(len(days), np.ones(len(days)) / len(days), NBOOT) if unit == "dates" else np.ones((NBOOT, len(days))); ca = rng.multinomial(n, np.ones(n) / n, NBOOT) if unit == "animals" else np.ones((NBOOT, n)); A = np.full((len(S), NBOOT), np.nan)
        for j, H in enumerate(G):
            num = den = 0.
            for a, (_, g, y) in enumerate(H):
                c = cd[:, [ix[z] for z in g.zd]].astype(float); v = g.s.values; M = (v[y][:, None] > v[~y]) + .5 * (v[y][:, None] == v[~y]); u = ca[:, a] / (c.sum(1) + 1); num = num + u * ((c[:, y] @ M) * c[:, ~y]).sum(1); den = den + u * c[:, y].sum(1) * c[:, ~y].sum(1)
            A[j] = np.divide(num, den, out=np.full(NBOOT, np.nan), where=den > 0)
        q = lambda x: [round(float(z), 3) for z in np.nanpercentile(x, [5, 95])]; k = list(S); out[unit] = {"voice": q(A[0])} | {f"voice_minus_{m}": q(A[0] - A[k.index(m)]) for m in k[1:]}
    return out
def one_call(s, d, hi, lo):  # AUC for one random call per sequence: immune to sequences of very unequal size
    num = den = 0.
    for _, c in d.assign(s=s).groupby("Individual"):
        n = (1 / c.groupby("Sequence").s.transform("size")).values; h, l = c.Context.isin(hi).values, c.Context.isin(lo).values; a, b, A, B = c.s.values[h], c.s.values[l], n[h], n[l]
        if h.any() and l.any(): num += A @ ((a[:, None] > b) + .5 * (a[:, None] == b)) @ B / (A.sum() + B.sum() + 1); den += A.sum() * B.sum() / (A.sum() + B.sum() + 1)
    return num / den if den else None
def shift(s, d, hi, sd):  # how far above the animal's own ordinary calls, in SD units; lets tantrum and fight be compared across animals that lack one of them
    q = table(s, d); out = {k: (g.s[g.Context.isin(hi)].mean() - g.s[g.Context.isin(ORD)].mean()) / sd for k, g in q.groupby("Individual")}; return {k: round(float(v), 2) for k, v in out.items() if v == v}
def tidy(d):
    d = d.copy(); t = lambda c: d[c].astype(object).where(d[c].notna(), "unknown").map(str); d["Individual"], d["Date"], d["Context"] = t("Individual"), t("Date"), t("Context"); d["Sequence"] = d.Individual + "|" + t("Sequence") + "|" + d.Context  # one unit = one animal, one excerpt, one context
    d["day"] = d.Individual + "|" + d.Date; d["place"] = d.Individual + "|" + t("Location"); d["zd"] = t("Zoo") + "|" + d.Date; d["y"] = d.Context.isin(FIGHT).astype(float); return add_low(d)
def run(tr, te):
    tr, te = tidy(tr), tidy(te); tr = tr[tr.Context.isin(FIGHT + ORD)]; tr = tr[tr.groupby("Individual").y.transform("nunique") == 2].reset_index(drop=True); te = te[te.Context.isin(FIGHT + ORD + ["Tantrum"])].reset_index(drop=True)
    names = lambda p: [c for c in tr if c[:2] in p]; r3 = lambda v: None if v is None or v != v else round(float(v), 4)
    S = {"voice": model(tr, te, VOICE), "background": model(tr, te, names(("N_",))), "loudness": model(tr, te, names(("L_", "T_"))), "low_band_absolute": model(tr, te, LOW), "low_band_relative": model(tr, te, FLOOR),
         "pitch_only": model(tr, te, VOICE[:2]), "voice_minus_loudness_and_absolute_low_band": model(tr, te, VOICE, LOUD2 + LOW), "voice_minus_loudness_and_relative_low_band": model(tr, te, VOICE, LOUD2 + FLOOR)}
    T = ["Tantrum"]; Q = {"fight_vs_ordinary": (FIGHT, ORD), "victim_vs_ordinary": (FIGHT[:1], ORD), "aggressor_vs_ordinary": (FIGHT[1:2], ORD), "tantrum_vs_ordinary": (T, ORD), "fight_vs_tantrum": (FIGHT, T)}
    R = {k: {m: compare(s, te, *q, k + m) for m, s in S.items()} for k, q in Q.items()}; M = R["fight_vs_ordinary"]; v = M["voice"]; used = te[te.Individual.isin(v.get("each", {})) & te.Context.isin(FIGHT + ORD)]
    nsd = [float(te[c].std()) for c in names(("N_",)) if c in te] + [0.]; each = np.array([a[0] for a in v.get("each", {}).values()]) - .5
    o = {"id": "fight", "effect": r3(v["auc"]), "effect_name": "within-animal AUC, sequence level, fight above ordinary", "control_background": r3(M["background"]["auc"]), "control_loudness": r3(M["loudness"]["auc"]), "p_one_sided": r3(v["p"]),
         "n_calls": len(used), "n_sequences": int(used.Sequence.nunique()), "n_animals": v["n_animals"], "per_animal": v.get("each", {}),
         "control_background_status": "VOID: N_ is constant (digital silence) in train, nothing was controlled" if S["background"] is None else "usable", "N_max_sd_test": float(np.nanmax(nsd)), "L_bg_sd_test": r3(te.L_bg.std()) if "L_bg" in te else None,
         "p_sequences": r3(v.get("p_sequences")), "p_dates": r3(v.get("p_dates")), "p_across_animals": r3(wilcoxon(each, alternative="greater").pvalue) if (each != 0).sum() >= 5 else None, "animals_above_half": int((each > 0).sum()), "missing_pitch": round(float(te.P_med.isna().mean()), 4)}
    ok = (te.f0DetectionRating >= 2).values if "f0DetectionRating" in te else np.zeros(len(te), bool)
    for tag, by in (("same_animal_same_place", "place"), ("same_animal_same_day", "day")):
        for m in ("voice", "pitch_only", "loudness", "low_band_absolute"): c = compare(S[m], te, FIGHT, ORD, tag, by, False); o[f"{tag}_{m}"] = [r3(c["auc"]), c["n_hi"], c["n_lo"]]
    for k, (hi, lo) in Q.items():
        c = R[k]; a = c["voice"]; two = k == "fight_vs_tantrum"; pz = "p_two_sided" if two else "p"
        if k != "fight_vs_ordinary":
            o |= {f"{k}_auc": r3(a["auc"]), {"tantrum_vs_ordinary": "p_tantrum", "fight_vs_tantrum": "p_fight_vs_tantrum"}.get(k, "p_" + k): r3(a.get(pz)), f"{k}_n": {"animals": a["n_animals"], "sequences_first": a["n_hi"], "sequences_second": a["n_lo"]}, f"{k}_per_animal": a.get("each", {})}
            o[f"{k}_p_sequences_dates"] = [r3(a.get(z)) for z in (("p2_sequences", "p2_dates") if two else ("p_sequences", "p_dates"))]
        o[f"{k}_controls"] = {m: {"auc": r3(c[m]["auc"]), "p": r3(c[m].get(pz))} for m in S if m != "voice"}; o[f"{k}_one_call_auc"] = r3(one_call(S["voice"], te, hi, lo))
        o[f"{k}_matched"] = {"loudness": matched(S["voice"], te, hi, lo, k, ["L"], two), "loudness_and_low_band": matched(S["voice"], te, hi, lo, k, ["L", "B"], two)}  # pairs within 3 dB
        o[f"{k}_well_tracked"] = {m: {z: r3(g.get(z)) for z in ("auc", pz)} | {"n": [g["n_animals"], g["n_hi"], g["n_lo"]]} for m in ("voice", "pitch_only") for g in [compare(S[m][ok], te[ok].reset_index(drop=True), hi, lo, k + m + "ok") if ok.any() else {"n_animals": 0, "n_hi": 0, "n_lo": 0}]}  # pitch rating 2 or 3
        o[f"{k}_ci90"] = boots({m: S[m] for m in ("voice", "loudness", "low_band_absolute")}, te, hi, lo)
    q = table(S["voice"], te); q = q[q.Context.isin(ORD)]; sd = float(np.sqrt((q.s - q.groupby("Individual").s.transform("mean")).pow(2).sum() / max(1, len(q) - q.Individual.nunique()))); o["shift_in_sd"] = {"fight": shift(S["voice"], te, FIGHT, sd), "tantrum": shift(S["voice"], te, T, sd)}; return o
if __name__ == "__main__": print(json.dumps(run(pd.read_parquet(sys.argv[1]), pd.read_parquet(sys.argv[2]))))
