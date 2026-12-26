"""Wild bonobos (figshare 26217803: 735 utterances, 30 callers, 3 groups). Design fixed before any call-behaviour link was looked at.
Does the TYPE of call carry over to a wild group never used in training?
 NOW      what the caller is doing / what is happening when it calls
 NEXT     what caller and audience start or stop afterwards, beyond everything in NOW and the length of the observation
 CONFLICT do call types that go with conflict in zoos go with any aggression in the wild?
Leave-one-group-out ridge on 7 call types + 'combination'. Everything is compared within caller. Null: each caller's sequence of call
types is rotated in time (keeps runs of similar calls and runs of similar behaviour), models refitted. Holm over the 3 tests.
Outcomes are chosen by how common they are, never by their link to calls: >= 30 yes, >= 30 no, >= 5 yes in every group.
Usage: python bonobo_wild_test.py final.xlsx dataset_raw.txt [calibration seed]"""
import sys, warnings; warnings.filterwarnings("ignore")
import numpy as np, pandas as pd
d = pd.read_excel(sys.argv[1], sheet_name="xdata"); CAL = len(sys.argv) > 3; TY = ["gr", "hh", "lh", "pe", "py", "wi", "ye"]
d["Combination"] = d.Combination.str.lower().str.strip(); d["day"] = d.Recording.str[:8]; d = d.sort_values(["Caller", "Recording"]).reset_index(drop=True)
parts = d.Combination.str.split("-"); assert set(sum(parts, [])) <= set(TY)
X0 = np.array([[t in p for t in TY] + [len(p) > 1] for p in parts], float)
A = [c for c in d if c.startswith(("Behaviour_", "External_", "X30"))]; Y = d[A].apply(lambda s: s.map({"yes": 1., "no": 0.}))
agg = [c for c in A if any(k in c.lower() for k in ("agonism", "aggression", "agression"))]
skip = lambda c: c in agg or c.endswith(("_Starts_Starts", "_Stops_Stops")) or "_Keeps_" in c or c == "Behaviour_caller_2_min_Starts_Vocalization"
grp = d.Group.values
common = lambda c: Y[c].sum() >= 30 and (Y[c] == 0).sum() >= 30 and all(Y.loc[grp == g, c].sum() >= 5 for g in np.unique(grp))
NOW = [c for c in A if c.startswith(("Behaviour_caller_time", "External_")) and not skip(c) and common(c)]
NEXT = [c for c in A if c.startswith(("Behaviour_caller_2", "Behaviour_audience_2", "X30")) and not skip(c) and common(c)]
cal = pd.get_dummies(d.Caller).values.astype(float); cday = pd.get_dummies(d.Caller + d.day).values.astype(float)
nowcov = Y[[c for c in A if c.startswith(("Behaviour_caller_time", "External_")) and Y[c].sum() >= 10]].fillna(0).values
extra = np.c_[nowcov, np.log1p(pd.to_numeric(d.Duration_focal_sec, errors="coerce").fillna(120).values)]
def basis(Z): u, s, _ = np.linalg.svd(Z, full_matrices=False); return u[:, s > 1e-8 * s[0]]
def prep(cols, Z):  # outcomes that share the same visible rows are handled together
    memo = {}
    for j, c in enumerate(cols): memo.setdefault(Y[c].notna().values.tobytes(), []).append(j)
    out = []
    for k, js in memo.items():
        ok = np.frombuffer(k, bool); Q = basis(Z[ok]); y = Y[[cols[j] for j in js]].values[ok]; g = grp[ok]
        out.append((ok, Q, y - Q @ (Q.T @ y), js, [(g != t, g == t) for t in np.unique(g)]))
    return out, len(cols)
def stat(X, pr, lam=20.):
    out, n = pr; R = np.empty(n)
    for ok, Q, y, js, folds in out:
        x = X[ok]; x = x - Q @ (Q.T @ x); p = np.empty_like(y)
        for a, b in folds: p[b] = x[b] @ np.linalg.solve(x[a].T @ x[a] + lam * np.eye(x.shape[1]), x[a].T @ y[a])
        R[js] = (p * y).sum(0) / (np.sqrt((p * p).sum(0) * (y * y).sum(0)) + 1e-12)
    return R
rows = [np.where(d.Caller.values == c)[0] for c in d.Caller.unique()]
def rotate(rng): ix = np.arange(len(d)); [ix.__setitem__(r, np.roll(r, rng.integers(len(r)))) for r in rows]; return ix
def borrow(rng):  # calibration: every caller gets another caller's real call sequence, so any link to behaviour is false
    ix = np.arange(len(d)); q = rng.permutation(len(rows))
    for i, r in enumerate(rows): s = rows[q[i]] if q[i] != i else rows[q[i - 1]]; ix[r] = np.resize(np.roll(s, rng.integers(len(s))), len(r))
    return ix
# zoo score per call type: log odds of conflict, one vote per sequence x type
z = pd.read_csv(sys.argv[2], sep="\t", encoding_errors="replace"); MAP = {"P": "pe", "PY": "py", "B": "hh", "SB": "hh", "SCB": "hh"}  # barks were merged into high-hoot by the wild team (PLoS One 0330250)
z["t"] = z.type.astype(str).str.upper().str.strip().map(MAP); zs = z.dropna(subset=["t"]).drop_duplicates(["sequence", "t"]); base = (z.drop_duplicates("sequence").context == "conflict").mean()
zoo = {t: np.log((g.context == "conflict").sum() + 5 * base) - np.log((g.context != "conflict").sum() + 5 * (1 - base)) for t, g in zs.groupby("t")}
use = np.array([all(t in zoo for t in p) for p in parts]); zscore = np.array([np.mean([zoo.get(t, np.nan) for t in p]) for p in parts]); conf = (Y[agg].fillna(0).sum(axis=1) > 0).values
def cstat(ix):
    s = np.where(use[ix], zscore[ix], np.nan); num = den = 0
    for r in rows:
        r = r[np.isfinite(s[r])]; a, b = s[r[conf[r]]], s[r[~conf[r]]]
        if len(a) and len(b): D = a[:, None] - b[None]; num += ((D > 0) + .5 * (D == 0)).sum() / len(b); den += len(a)
    return num / den if den else .5
FAM = {"NOW": prep(NOW, cal), "NEXT": prep(NEXT, np.c_[cal, extra])}
def run(X, n, seed):
    rng = np.random.default_rng(seed); obs = {k: stat(X, v) for k, v in FAM.items()}; nul = {k: np.empty((n, len(v))) for k, v in obs.items()}
    for i in range(n):
        ix = rotate(rng)
        for k, v in FAM.items(): nul[k][i] = stat(X[ix], v)
    return obs, nul, {k: (1 + (nul[k].mean(1) >= obs[k].mean() - 1e-12).sum()) / (n + 1) for k in obs}
if CAL:
    S = int(sys.argv[3]); rng = np.random.default_rng(S); P = pd.DataFrame([run(X0[borrow(rng)], 99, 1000 * S + i)[2] for i in range(75)])
    print(f"{len(NOW)} NOW and {len(NEXT)} NEXT outcomes; false alarms at .05 on 75 fake data sets:", (P <= .05).sum().to_dict()); sys.exit()
obs, nul, p = run(X0, 2000, 1); rng = np.random.default_rng(2); I = np.arange(len(d)); c0 = cstat(I); cn = np.array([cstat(rotate(rng)) for _ in range(2000)]); p["CONFLICT"] = (1 + (cn >= c0 - 1e-12).sum()) / 2001
o = sorted(p, key=p.get); h = {}; m = 0
for i, k in enumerate(o): m = max(m, min(1, p[k] * (3 - i))); h[k] = m
inf = sum(int(conf[r].sum()) for r in rows if conf[r].any() and (~conf[r]).any())
for k in FAM: print(f"{k}: mean cross-group r {obs[k].mean():+.3f} (null {nul[k].mean():+.3f}, sd {nul[k].mean(1).std():.3f}), p {p[k]:.4f}, Holm {h[k]:.4f}, {'PASS' if h[k] <= .05 else 'FAIL'}")
print(f"CONFLICT: within-caller AUC {c0:.3f} from {inf} calls with aggression (null sd {cn.std():.3f}; needs about {np.quantile(cn, .95):.2f} to reach p .05), p {p['CONFLICT']:.4f}, Holm {h['CONFLICT']:.4f}"); print("zoo log odds per type:", {k: round(v, 2) for k, v in zoo.items()})
for k, cols in (("NOW", NOW), ("NEXT", NEXT)):
    mx = nul[k].max(1); alt, _ = prep(cols, np.c_[cday, extra] if k == "NEXT" else cday); day = stat(X0, prep(cols, np.c_[cday, extra] if k == "NEXT" else cday))
    T = pd.DataFrame({"outcome": cols, "yes": Y[cols].sum().astype(int).values, "r": obs[k], "p_family": [(1 + (mx >= v).sum()) / (len(mx) + 1) for v in obs[k]], "r_same_day": day}).sort_values("r", ascending=False)
    print(T.round(3).to_string(index=False))
