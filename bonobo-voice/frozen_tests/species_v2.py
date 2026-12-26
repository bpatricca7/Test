"""Does a fight-vs-ordinary model trained on bonobos alone rank negative above positive calls of other mammals?
python species_v2.py <bonobo_search.parquet> <other_species_labelled.parquet>
v2 (skeptic's corrections, all fixed before any label was seen): the Pig set is ~97% the SAME recordings as part of SoundwelPig -> copies are dropped from SoundwelPig and
the two pig sets count as ONE species in the mean; own p-values for the model without call length and for a model freed of bonobo background/loudness; energy-based length as a
second length control; situations-as-units p; verdict no longer calls a small but real effect "against"."""
import sys, json, re, warnings; warnings.filterwarnings("ignore")
import numpy as np, pandas as pd
from scipy.spatial import cKDTree
from scipy.stats import rankdata, norm, ttest_1samp, binomtest
ORD = ["Foraging", "Pre-feeding", "Contact", "Grooming", "Nesting", "Play", "Room_shift", "Infant_Begging_to_mother"]
FAM = {"Pig": "suid", "SoundwelPig": "suid", "WildBoar": "suid", "Horse": "equid", "PrzewalskiHorse": "equid", "Cow": "bovid", "Goat": "bovid", "Sheep": "bovid"}
UNIT = {"SoundwelPig": "Pig"}; COPY = .3  # one species; distance (in SD over all calls) under which two calls of different sets are the same recording
LAM, NPERM, CAP, MINB = 1.0, 2000, 5, 5
SPEC = ["bright", "bw", "spread_rel", "ent_rel", "move_cent", "move_ent"]; TIME = ["depth", "dur", "center", "width"]; FULL = SPEC + TIME
rng = np.random.default_rng(20261226)

def feats(d, t="V_"):
    f = pd.DataFrame(index=d.index); g = lambda c: pd.to_numeric(d[c], errors="coerce") if c in d else pd.Series(np.nan, d.index)
    c = g(t + "cent_m"); f["bright"] = c; f["bw"] = g(t + "q75_m") - g(t + "q25_m"); f["spread_rel"] = g(t + "spread_m") - c
    f["ent_rel"] = g(t + "entropy_m") * np.log2(369) + np.log2(44100 / 1024) - c
    f["move_cent"] = np.log(g(t + "cent_sd") + 1e-3); f["move_ent"] = np.log(g(t + "entropy_sd") + 1e-4)
    f["depth"] = g("R_depth"); f["dur"] = g("D_dur"); f["center"] = g("D_center"); f["width"] = g("D_width"); return f
def nscore(f):  # normal scores inside one species, label free, missing -> middle
    o = np.zeros(f.shape)
    for j, c in enumerate(f):
        v = f[c].values.astype(float); k = np.isfinite(v)
        if k.sum() > 2 and np.ptp(v[k]) > 0: o[k, j] = norm.ppf((rankdata(v[k]) - .5) / k.sum())
    return o
def moments(X, y, unit, seq):
    """per unit (animal): class- and sequence-balanced covariance and class difference; y in {0,1} per row"""
    out = []
    for u in range(unit.max() + 1):
        i = np.flatnonzero(unit == u); yy = y[i]
        if yy.min() == yy.max(): out.append(None); continue
        s = seq[i]; w = 1 / np.bincount(s)[s]; w[yy == 1] /= 2 * w[yy == 1].sum(); w[yy == 0] /= 2 * w[yy == 0].sum()
        Z = X[i] - w @ X[i]; out.append(((Z * w[:, None]).T @ Z, Z.T @ (w * (2 * yy - 1))))
    return out
def solve(M, skip=None):
    M = [m for i, m in enumerate(M) if m is not None and i != skip]
    return np.linalg.solve(sum(m[0] for m in M) / len(M) + LAM * np.eye(len(M[0][1])), sum(m[1] for m in M) / len(M))
txt = lambda s: pd.Series([("na" if v is None or v != v else str(v)) for v in np.asarray(s, dtype=object)], index=getattr(s, "index", None), dtype=object)
code = lambda s: pd.factorize(txt(s))[0]

# ---------- bonobos
def loadb(p):
    b = pd.read_parquet(p); b = b[b.Context.str.startswith("Agonistic") | b.Context.isin(ORD)].reset_index(drop=True); b["y"] = b.Context.str.startswith("Agonistic").astype(int)
    b = b.sort_values(["Individual", "Date", "Sequence"], kind="stable").reset_index(drop=True); b["key"] = b.Individual.astype(str) + "|" + b.Sequence.astype(str) + "|" + b.y.astype(str); return b
class Bon:
    def __init__(s, b):
        s.b = b; s.an = code(b.Individual); s.sq = code(b.key); s.y = b.y.values; g = b.groupby("key", sort=False).agg(a=("Individual", "first"), d=("Date", "first"), y=("y", "first"))
        s.sy = g.y.values; s.ga = code(g.a); s.gd = np.asarray(g.d.astype(str))
    def shuffle(s, dates):
        o = s.sy.copy()
        for a in range(s.ga.max() + 1):
            i = np.flatnonzero(s.ga == a)
            if not dates: o[i] = s.sy[rng.permutation(i)]; continue
            ds = pd.unique(s.gd[i]); j = np.concatenate([i[s.gd[i] == d] for d in rng.permutation(ds)]); k = rng.integers(len(i)); o[j] = np.roll(s.sy[i], k)  # label run laid over re-ordered whole dates
        return o
def loao(B, X, nperm=300):
    ns = len(B.sy); cnt = np.bincount(B.sq, minlength=ns); XS = np.stack([np.bincount(B.sq, X[:, j], ns) for j in range(X.shape[1])], 1) / cnt[:, None]
    def run(sy):
        M = moments(X, sy[B.sq], B.an, B.sq); r = {}
        for a in range(B.an.max() + 1):
            i = B.ga == a
            if M[a] is None: continue
            r[a] = auc1(XS[i] @ solve(M, a), sy[i])
        return r
    r = run(B.sy); e = np.mean(list(r.values())); names = pd.unique(B.b.Individual)
    p = [(1 + sum(np.mean(list(run(B.shuffle(d)).values())) >= e for _ in range(nperm))) / (nperm + 1) for d in (False, True)] if nperm else [np.nan]
    return e, max(p), {names[a]: round(v, 3) for a, v in r.items()}
def auc1(s, y): n1 = y.sum(); n0 = len(y) - n1; return (rankdata(s)[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0) if n1 and n0 else np.nan

# ---------- other species
def loado(p):
    o = pd.read_parquet(p).reset_index(drop=True); o["y"] = o.valence.astype(str).str.lower().str.startswith("neg").astype(int); o = o[o.valence.notna()]
    fc = [c for c in o if c[:2] in ("V_", "R_", "D_", "P_")]; k = pd.util.hash_pandas_object(o[["species"] + fc], index=False); n0 = len(o)
    mixed = o.groupby(k.values).y.transform("nunique") > 1; o = o[~mixed.values & ~k.duplicated().values].reset_index(drop=True)
    fz = [c for c in fc if c[:2] != "P_"]; z = o[fz].apply(pd.to_numeric, errors="coerce"); z = ((z - z.mean()) / (z.std() + 1e-9)).fillna(0).values; sz = o.species.value_counts(); drop = np.zeros(len(o), bool); ncop, nconf = {}, 0
    for i, a in enumerate(sz.index):  # copies are removed from the larger set (SoundwelPig: no individual codes)
        for b in sz.index[i + 1:]:
            A, C = np.flatnonzero((o.species == a).values & ~drop), np.flatnonzero((o.species == b).values & ~drop)
            if not len(A) or not len(C): continue
            q, j = cKDTree(z[A]).query(z[C], distance_upper_bound=COPY); h = np.isfinite(q)
            if h.any(): ncop[f"{a} = {b}"] = int(h.sum()); bad = o.y.values[A[j[h]]] != o.y.values[C[h]]; nconf += int(bad.sum()); drop[A[j[h]]] = True; drop[C[h][bad]] = True
    o = o[~drop].reset_index(drop=True); o.attrs["copies"] = [ncop, nconf]
    for c in ("team", "date", "age", "calltype", "animal", "context"): o[c] = txt(o[c]) if c in o else "na"
    o["block"] = o.animal + "|" + o.context + "|" + o.date; return o, n0 - len(o), int(mixed.sum())
class Tab:
    """rows to be ranked inside strata; A maps call scores to rows (identity, or animal x valence means)"""
    def __init__(s, d, stratum, mode=None):
        st = d[stratum].values; both = d.groupby(stratum).y.nunique(); nb = int((both == 2).sum()); s.n = len(d)
        s.mode = mode or ("within" if nb >= MINB or nb >= len(both) / 2 else "between")  # inside animals if 5 animals, or half of them, have both kinds
        if s.mode == "between":
            u = code(d.animal + "|" + d.y.astype(str)); g = pd.DataFrame({"u": u, "y": d.y.values, "t": d.team.values}).groupby("u").first()
            if mode is None and min(g.y.sum(), (1 - g.y).sum()) < 3: s.mode = "weak"
            else: s.u, s.nu = u, len(g); s.st = code(g.t); s.y = g.y.values; s.bl = np.arange(len(g))
        if s.mode in ("within", "weak"): s.u = None; s.st = code(st if s.mode == "within" or nb else d.team); s.y = d.y.values; s.bl = code(d.block)
        s.S = [i for i in (np.flatnonzero(s.st == k) for k in range(s.st.max() + 1)) if 0 < s.y[i].sum() < len(i)]
    def rows(s, F): return F if s.u is None else np.stack([np.bincount(s.u, F[:, j], s.nu) for j in range(F.shape[1])], 1) / np.bincount(s.u)[:, None]
    def parts(s, F):
        R = s.rows(F); a, w = [], []
        for i in s.S:
            n1 = s.y[i].sum(); n0 = len(i) - n1; r = rankdata(R[i], axis=0); a.append((r[s.y[i] == 1].sum(0) - n1 * (n1 + 1) / 2) / (n1 * n0)); w.append(min(n1, n0, CAP))
        return np.array(a), np.array(w, float)
    def auc(s, F):
        if not s.S: return np.full(F.shape[1], np.nan)
        a, w = s.parts(F); return w @ a / w.sum()
    def shuffled(s, f, P):  # one score column, P label shuffles over blocks inside strata
        R = s.rows(f[:, None])[:, 0]; num = np.zeros(P); den = np.zeros(P)
        for i in s.S:
            r = rankdata(R[i]); bl = pd.factorize(s.bl[i])[0]; nb = bl.max() + 1; by = np.zeros(nb); by[bl] = s.y[i]; Z = by[np.argsort(rng.random((P, nb)), 1)]
            rb = np.bincount(bl, r); cb = np.bincount(bl); n1 = Z @ cb; n0 = len(i) - n1; w = np.minimum(np.minimum(n1, n0), CAP); num += w * ((Z @ rb) - n1 * (n1 + 1) / 2) / (n1 * n0); den += w
        return num / den
    def boot(s, F, P):  # animals drawn with replacement
        if s.mode == "within" and len(s.S) > 1:
            a, w = s.parts(F); W = rng.multinomial(len(w), np.ones(len(w)) / len(w), P) * w; return W @ a / W.sum(1, keepdims=True)
        R = s.rows(F); out = np.full((P, F.shape[1]), np.nan); blk = pd.factorize(s.bl)[0]; mem = [np.flatnonzero(blk == k) for k in range(blk.max() + 1)] if s.mode == "weak" else None
        for p in range(min(P, 300)):
            i = np.concatenate([mem[k] for k in rng.integers(len(mem), size=len(mem))]) if mem else rng.integers(len(R), size=len(R)); q = np.zeros(F.shape[1]); W = 0
            for t in np.unique(s.st[i]):
                j = i[s.st[i] == t]; n1 = s.y[j].sum(); n0 = len(j) - n1
                if n1 and n0: w = min(n1, n0, CAP); q += w * (rankdata(R[j], axis=0)[s.y[j] == 1].sum(0) - n1 * (n1 + 1) / 2) / (n1 * n0); W += w
            if W: out[p] = q / W
        if P > 300: out[300:] = out[rng.integers(300, size=P - 300)]
        return out
def cleaned(b, F, C, tr=None, lam=5.):
    """remove background, loudness and surround (N_ L_ T_) from the voice features inside animals; ridge fitted on training rows only, no labels"""
    an = code(b.Individual); cen = lambda A: A - (np.stack([np.bincount(an, A[:, j]) for j in range(A.shape[1])], 1) / np.bincount(an)[:, None])[an]
    F, C = cen(F), cen(C); t = np.ones(len(F), bool) if tr is None else tr; return F - C @ np.linalg.solve(C[t].T @ C[t] + lam * np.eye(C.shape[1]), C[t].T @ F[t])
def loao_clean(B, X, C, group, nperm=0):
    ns = len(B.sy); cnt = np.bincount(B.sq, minlength=ns); K = []
    for h in pd.unique(group):
        tr = group != h
        if not tr.any(): continue
        R = X if C is None else cleaned(B.b, X, C, tr); K.append((tr, R, np.stack([np.bincount(B.sq, R[:, j], ns) for j in range(R.shape[1])], 1) / cnt[:, None], np.unique(B.an[~tr])))
    def run(sy):
        r = []
        for tr, R, RS, te in K:
            be = solve([m for a, m in enumerate(moments(R, sy[B.sq], B.an, B.sq)) if m is not None and a not in te] or [(np.eye(R.shape[1]), np.zeros(R.shape[1]))])
            r += [auc1(RS[B.ga == a] @ be, sy[B.ga == a]) for a in te]
        return np.nanmean(r) if r else np.nan
    e = run(B.sy); return e, (max((1 + sum(run(B.shuffle(d)) >= e for _ in range(nperm))) / (nperm + 1) for d in (False, True)) if nperm else np.nan)
r3 = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 3)

def main(pb, po, nperm=NPERM, quick=False):
    b = loadb(pb); B = Bon(b); fb = feats(b); X = nscore(fb); beta = solve(moments(X, B.y, B.an, B.sq)); J = {c: i for i, c in enumerate(FULL)}
    o, ndup, nmix = loado(po); SP = sorted(o.species.unique()); G = {s: o[o.species == s].reset_index(drop=True) for s in SP}; Z = {s: nscore(feats(G[s])) for s in SP}; T = {s: Tab(G[s], "animal") for s in SP}
    SP = [s for s in SP if T[s].S]; un = lambda s: UNIT.get(s, s); US = sorted(set(map(un, SP))); W = np.array([1 / (len(US) * sum(un(t) == un(s) for t in SP)) for s in SP])  # every species once; two sets of one species share its weight
    wm = lambda L: np.tensordot(W, np.stack(L), 1); perU = lambda v: {u_: float(np.mean([v[i] for i, s in enumerate(SP) if un(s) == u_])) for u_ in US}
    ALT = {"full": FULL, "length_alone": ["dur"], "brightness_alone": ["bright"], "without_length": [c for c in FULL if c != "dur"], "spectrum_only": SPEC, "envelope_and_length_only": TIME}
    def dirn(cols, src=X): i = [J[c] for c in cols]; v = np.zeros(len(FULL)); v[i] = solve(moments(src[:, i], B.y, B.an, B.sq)); return v
    D = np.stack([dirn(c) for c in ALT.values()], 1); XN = nscore(feats(b, "N_")); D = np.c_[D, dirn(SPEC, XN)]; names = list(ALT) + ["trained_on_bonobo_background_spectrum"]
    Q = np.stack([T[s].auc(Z[s] @ D) for s in SP]); eff = float(W @ Q[:, 0]); mean = lambda d: float(W @ np.array([d[s] for s in SP]))
    # nulls
    NLT = nscore(b[[c for c in b if c[:2] in ("N_", "L_", "T_")]]); XC = cleaned(b, X, NLT); m2 = max(200, nperm // 2); rnd, p1s = {}, {}
    SH = {d: [B.shuffle(d) for _ in range(m2)] for d in (False, True)}
    def ptest(cols, src, keep=False):  # larger of: valence shuffled over animals/blocks; models refitted on shuffled bonobo labels (free, and whole dates together)
        i = [J[c] for c in cols]; be = np.zeros(len(FULL)); be[i] = solve(moments(src[:, i], B.y, B.an, B.sq)); sh = [T[s].shuffled(Z[s] @ be, nperm) for s in SP]; q = np.array([T[s].auc((Z[s] @ be)[:, None])[0] for s in SP]); e = float(W @ q); ps = [(1 + (wm(sh) >= e - 1e-12).sum()) / (nperm + 1)]
        for d in (False, True):
            BB = np.zeros((len(FULL), m2)); BB[i] = np.stack([solve(moments(src[:, i], sy[B.sq], B.an, B.sq)) for sy in SH[d]], 1); R = wm([T[s].auc(Z[s] @ BB) for s in SP]); ps.append((1 + (R >= e - 1e-12).sum()) / (m2 + 1))
            if keep: rnd[d] = R
        if keep: p1s.update({s: float((1 + (h >= x - 1e-12).sum()) / (nperm + 1)) for s, h, x in zip(SP, sh, q)})
        return e, ps
    _, (p1, p2, p3) = ptest(FULL, X, True); p = max(p1, p2, p3)
    if quick: return dict(effect=eff, p1=p1, p2=p2, p3=p3, p=p, sd_random=float(rnd[False].std()))
    var = {"without_length": ptest(ALT["without_length"], X), "voice_freed_of_bonobo_background_and_loudness": ptest(FULL, XC)}
    el = {s: nscore(pd.DataFrame({"e": pd.to_numeric(G[s].D_dur, errors="coerce") + np.log2(pd.to_numeric(G[s].D_width, errors="coerce").clip(1e-3))})) for s in SP}; elq = {s: float(T[s].auc(el[s])[0]) for s in SP}
    def situations(P=5000):  # situations (contexts), not animals, as units: mean score per situation, negative/positive shuffled between the situations of a species
        ob, nl = [], []
        for s in SP:
            d = G[s]; f = Z[s] @ beta; i = np.concatenate(T[s].S) if T[s].mode == "within" else np.arange(len(d)); q = pd.DataFrame({"f": f[i] / (f.std() + 1e-9), "g": T[s].st[i] if T[s].mode == "within" else code(d.team)[i], "a": d.animal.values[i], "c": d.context.values[i], "y": d.y.values[i]})
            q["f"] -= q.groupby("g").f.transform("mean"); k = q.groupby(["c", "y"]).f.transform("size") >= 3; q = q[k] if q[k].y.nunique() == 2 else q; g_ = q.groupby(["c", "y", "a"]).f.mean().groupby(level=[0, 1]).mean(); v, y = g_.values, g_.index.get_level_values(1).values
            dif = lambda Y: (Y @ v) / Y.sum(-1) - ((1 - Y) @ v) / (1 - Y).sum(-1); ob.append(dif(y[None])[0]); nl.append(dif(np.stack([rng.permutation(y) for _ in range(P)])))
        return (1 + (wm(nl) >= wm(ob) - 1e-12).sum()) / (P + 1)
    psit = situations()
    bt = wm([T[s].boot(np.c_[Z[s] @ D, el[s]], 1000) for s in SP]); ci = np.nanpercentile(bt[:, 0], [2.5, 97.5])
    # positive control: valence model trained on other animal families; and that general model turned back on bonobos
    MO = {s: moments(Z[s], G[s].y.values, code(G[s].animal) if T[s].mode == "within" else np.zeros(len(G[s]), int), code(G[s].block)) for s in SP}
    avg = {s: [(np.mean([m[0] for m in MO[s] if m], 0), np.mean([m[1] for m in MO[s] if m], 0))] for s in SP if any(MO[s])}; fam = lambda s: FAM.get(s, s)
    pc = {}
    for s in SP:
        tr = [avg[t][0] for t in SP if fam(t) != fam(s) and t in avg]
        if tr: pc[s] = float(T[s].auc((Z[s] @ solve(tr))[:, None])[0])
    g = solve([avg[t][0] for t in SP if t in avg]); ns = len(B.sy); gs = np.bincount(B.sq, X @ g, ns) / np.bincount(B.sq, minlength=ns)
    back = lambda sy: np.nanmean([auc1(gs[B.ga == a], sy[B.ga == a]) for a in range(B.ga.max() + 1)]); be = back(B.sy); bp = max((1 + sum(back(B.shuffle(d)) >= be for _ in range(500))) / 501 for d in (False, True))
    # contexts, fights
    ctx, fight, fvo = {}, {}, {}
    def versus(s, m):  # AUC restricted to calls m: inside animals if at least 3 have both, else animal means
        d = G[s][m].reset_index(drop=True); nb = (d.groupby("animal").y.nunique() == 2).sum(); t = Tab(d, "animal", "within" if nb >= 3 else "between"); return (t.auc((Z[s][m] @ beta)[:, None])[0], t.mode, d) if t.S else (np.nan, "none", d)
    isf = lambda c: bool(re.search("agon|fight", c, re.I))
    for s in SP:
        d = G[s]
        for c, q in d.groupby("context"):
            for yv in (1, 0):
                n = int((q.y == yv).sum())
                if n >= 5: a, md, _ = versus(s, ((d.y != yv) | (d.context == c)).values); ctx[f"{s}/{c}/{'neg' if yv else 'pos'}"] = [r3(a), n, int(q.animal[q.y == yv].nunique()), md]
        f = d.context.map(isf).values & (d.y.values == 1)
        if f.sum() >= 5:
            a, md, _ = versus(s, f | (d.y.values == 0)); fight[s] = [r3(a), int(f.sum()), md]; dd = d.copy(); dd["y"] = f.astype(int); m = d.y.values == 1; dd = dd[m].reset_index(drop=True)
            if 0 < dd.y.sum() < len(dd): nb = (dd.groupby("animal").y.nunique() == 2).sum(); t = Tab(dd, "animal", "within" if nb >= 3 else "between"); fvo[s] = [r3(t.auc((Z[s][m] @ beta)[:, None])[0]) if t.S else None, t.mode]
    sub = {}
    for s in SP:
        for c in ("calltype", "age"):
            d = G[s]
            if d[c].nunique() > 1: d = d.copy(); d["k"] = d.animal + "|" + d[c]; t = Tab(d, "k", "within"); sub[f"{s} inside same animal/day and {c}"] = [r3(t.auc((Z[s] @ beta)[:, None])[0]) if t.S else None, len(t.S)]
        if G[s].team.nunique() > 1: t = Tab(G[s], "animal", "between"); sub[f"{s} day means inside team"] = [r3(t.auc((Z[s] @ beta)[:, None])[0]) if t.S else None, len(t.S)]
    pit = {s: float(T[s].auc(pd.to_numeric(G[s].P_med, errors="coerce").fillna(G[s].P_med.median()).values[:, None])[0]) for s in SP}; edge = {s: r3((G[s].P_med > np.log2(6300) - .02).mean()) for s in SP}
    pb_ = pd.DataFrame({"P": b.P_med - b.groupby("Individual").P_med.transform("mean"), "y": B.y, "a": b.Individual}).dropna(); psign = 1 if pb_.groupby(["a", "y"]).P.mean().unstack().diff(axis=1)[1].mean() > 0 else -1
    # bonobo self checks
    BL = {k: loao(B, x, n) for k, x, n in (("same_10_features", X, 300), ("length_alone", X[:, [J["dur"]]], 0), ("brightness_alone", X[:, [J["bright"]]], 0), ("background_only_N", nscore(feats(b, "N_")[SPEC]), 300), ("loudness_and_surround_L_T", nscore(b[[c for c in b if c[:2] in ("L_", "T_")]]), 300))}
    vc = loao_clean(B, X, NLT, b.Individual.values, 100); BL["voice_after_removing_N_L_T"] = (vc[0], vc[1], {})
    if b.Zoo.nunique() > 1: BL["same_10_features_zoo_left_out"] = (loao_clean(B, X, None, b.Zoo.values)[0], np.nan, {})
    bad = Q[:, 0]; ab = {}; uq = perU(bad); uv = np.array(list(uq.values()))
    for f_ in sorted(set(map(fam, SP))): ab[f_] = r3(np.mean([bad[i] for i, s in enumerate(SP) if fam(s) == f_]))
    pcm = float(pd.Series(pc).groupby(un).mean().mean()) if pc else np.nan; up = ci[1]; nab = int((uv > .5).sum()); trivial = max(W @ Q[:, 1], W @ Q[:, 2], mean(elq)); pnl = max(var["without_length"][1])
    if eff >= .6 and p < .05 and nab >= .75 * len(US): v = "general upset supported" + (" but length or brightness alone does as well" if trivial >= eff - .01 else "") + ("" if pnl < .05 else "; not shown beyond call length")
    elif eff >= .6 and p < .05: v = "uneven: above chance on average, but not in most species"
    elif eff > .5 and p < .05: v = "small shared part: above chance but below the preset 0.60" + ("" if pnl < .05 else "; not shown beyond call length")
    elif BL["same_10_features"][0] >= .65 and pcm >= .6 and up < .6: v = "counts against general upset"
    else: v = "undecided"
    fm = np.nanmean([np.nan if x[0] is None else x[0] for x in fight.values()]) if fight else np.nan
    if np.isfinite(fm) and fm <= .5: v += "; real fights of other species do not score above positives (counts against)"
    for s, t in T.items(): print(f"{s:16s} {t.mode:8s} strata {len(t.S):4d}  " + "  ".join(f"{n} {q:.3f}" for n, q in zip(names, Q[SP.index(s)])) if s in SP else s + " unusable")
    print("direction:", {c: r3(x) for c, x in zip(FULL, beta)}); print("contexts [AUC negative above positive, calls, animals, how]:"); [print("  ", k, x) for k, x in ctx.items()]
    used = o[o.species.isin(SP)]
    return {"id": "species", "effect": r3(eff), "version": "v2", "effect_name": "mean over species (the two pig sets share one species weight; copied recordings removed) of within-species AUC (negative above positive) of the bonobo-trained fight score; 0.5 = chance",
        "control_background": r3(W @ Q[:, 6]), "control_background_note": "same test with the spectral model trained on bonobo BACKGROUND (N_) instead of voice; the other species have no background columns", "control_loudness": None, "control_loudness_note": "no loudness columns for other species",
        "p_one_sided": round(p, 5), "p_valence_shuffled_over_animals": round(p1, 5), "p_vs_models_from_shuffled_bonobo_labels": round(p2, 5), "p_vs_shuffled_bonobo_labels_dates_together": round(p3, 5), "random_model_auc_sd": r3(rnd[False].std()), "random_model_auc_95pct": r3(np.percentile(rnd[False], 95)),
        "ci95_animals_resampled": [r3(ci[0]), r3(ci[1])], "p_species_as_units_t": r3(ttest_1samp(uv, .5, alternative="greater").pvalue) if len(uv) > 1 else None, "p_situations_as_units": round(float(psit), 5), "species_above_half": f"{nab}/{len(US)}", "p_species_sign": r3(binomtest(nab, len(US), .5, alternative="greater").pvalue),
        "effect_eight_sets_equal_weight": r3(bad.mean()), "per_species_p_valence_shuffle": {k: round(x, 4) for k, x in p1s.items()}, "variants": {k: {"auc": r3(e_), "p": round(max(q_), 5), "p_valence": round(q_[0], 5), "p_bonobo_labels": round(q_[1], 5), "p_bonobo_dates": round(q_[2], 5)} for k, (e_, q_) in var.items()},
        "copied_recordings_between_sets_removed": o.attrs["copies"][0], "copied_recordings_with_conflicting_valence": o.attrs["copies"][1],
        "n_calls": int(len(used)), "n_sequences": int(sum(len(np.unique(np.concatenate([T[s].bl[i] for i in T[s].S]))) for s in SP)), "n_sequences_note": "animal x context x date blocks (or animal x valence units) actually compared", "n_animals": int(used.groupby("species").animal.nunique().sum()),
        "duplicates_removed": ndup, "duplicates_with_conflicting_labels": nmix, "per_animal": {s: r3(x) for s, x in zip(SP, bad)}, "per_species_how": {s: [T[s].mode, len(T[s].S), int(G[s].y.sum()), int((1 - G[s].y).sum())] for s in SP}, "per_family": ab,
        "trivial_and_alternatives_mean_auc": {n: r3(x) for n, x in zip(names, W @ Q)}, "energy_based_length_alone": {**{s: r3(x) for s, x in elq.items()}, "mean": r3(mean(elq))}, "full_minus_energy_length_ci95": [r3(x) for x in np.nanpercentile(bt[:, 0] - bt[:, -1], [2.5, 97.5])], "full_minus_brightness_ci95": [r3(x) for x in np.nanpercentile(bt[:, 0] - bt[:, 2], [2.5, 97.5])], "full_minus_length_ci95": [r3(x) for x in np.nanpercentile(bt[:, 0] - bt[:, 1], [2.5, 97.5])], "length_alone_per_species": {s: r3(x) for s, x in zip(SP, Q[:, 1])}, "brightness_alone_per_species": {s: r3(x) for s, x in zip(SP, Q[:, 2])},
        "pitch_alone_mean_auc_in_bonobo_direction": r3(mean(pit) if psign > 0 else 1 - mean(pit)), "pitch_direction_in_bonobo_fights": "higher" if psign > 0 else "lower", "pitch_higher_in_negative_per_species": {s: r3(x) for s, x in pit.items()}, "pitch_track_stuck_at_edge_share": edge,
        "fight_contexts_vs_positive": fight, "fight_mean_auc": r3(fm), "fight_contexts_vs_other_negative": fvo, "per_context": ctx, "sub_checks": sub,
        "positive_control_valence_model_from_other_families": {**{s: r3(x) for s, x in pc.items()}, "mean": r3(pcm)}, "general_model_on_bonobo_fights": {"auc": r3(be), "p": round(bp, 4)},
        "bonobo_leave_one_animal_out": {k: [r3(x[0]), r3(x[1])] for k, x in BL.items()}, "bonobo_per_animal": BL["same_10_features"][2], "bonobo_direction": {c: r3(x) for c, x in zip(FULL, beta)}, "verdict_by_preset_rule": v}
if __name__ == "__main__": print(json.dumps(main(sys.argv[1], sys.argv[2])))
