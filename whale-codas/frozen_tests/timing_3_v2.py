"""TIMING claim 3, version 2: chorusing whales stretch and shrink the SAME gap together, beyond (a) phase locking itself and (b) shared tempo drift.
Statistic unchanged from v1: cycle = tagged whale's coda within 1 s of another caller's coda, plus each whale's own next interval (both 2-6 s);
intervals are expressed relative to the median of up to 4 neighbouring cycles; effect = pooled Spearman correlation of the residuals.
NEW NULL ("shared beat"): both whales keep to one common, slowly drifting beat (tagged whale's intervals smoothed with a Gaussian, SD 2 cycles)
but make INDEPENDENT timing errors.  Error variance = half the observed onset-lag variance; error persistence (grid RGRID) is the value that best
reproduces the observed spread of the residual intervals.  Phase locking, slow drift, each whale's own interval variability, skipped cycles and
all selection steps are therefore kept; only same-cycle sharing is removed.
Cross-tag/echo duplicates (all intervals equal within 6 ms, onsets < 0.25 s apart) are dropped.
p = max(shared-beat p, rolled-cycle p, Wilcoxon over bouts of observed minus mean shared-beat correlation).
effect = observed rho minus mean shared-beat rho; the raw rho is printed."""
import sys, json, numpy as np, pandas as pd
from scipy.stats import rankdata, wilcoxon
LO, HI, W, MINT, MINCYC, NS, SEED = 2.0, 6.0, 1.0, 4, 4, 1000, 20240613
DUPT, DUPI, SM, RGRID, NCAL = 0.25, 0.006, 2.0, (0.0, 0.15, 0.3, 0.45, 0.6, 0.75), 40

def load(path):
    d = pd.read_csv(path, dtype={'day': str, 'whale_id': str}, low_memory=False).sort_values(['conv', 't'], kind='stable')
    b = lambda s: s.astype(str).str.lower().isin(['true', '1', '1.0'])
    d = d[~b(d.conflict) & ~b(d.echo_flag)].assign(focal=lambda x: b(x.focal)).reset_index(drop=True)
    I = d[[c for c in d.columns if c.startswith('ICI')]].fillna(0).values; n = d.nClicks.values; t = d.t.values; c = d.conv.values; F = d.focal.values; kill = np.zeros(len(d), bool)
    for i in range(len(d)):
        j = i + 1
        while j < len(d) and c[j] == c[i] and t[j] - t[i] < DUPT:
            m = int(min(n[i], n[j])) - 1
            if m >= 3 and not (F[i] and F[j]) and np.max(np.abs(I[i, :m] - I[j, :m])) < DUPI: kill[i if F[j] else j] = True
            j += 1
    return d[~kill]

def resid(z):
    n = len(z); return np.array([z[i] - np.median([z[j] for j in range(max(0, i - 2), min(n, i + 3)) if j != i]) for i in range(n)])

def cycles(f, p):
    if len(f) < MINT or len(p) < MINT: return None
    a, q = np.diff(f), np.diff(p); j = np.argmin(np.abs(f[:-1, None] - p[None]), 1); ok = j < len(q)
    i = np.arange(len(a))[ok]; j = j[ok]; g = (np.abs(p[j] - f[i]) <= W) & (a[i] > LO) & (a[i] < HI) & (q[j] > LO) & (q[j] < HI); i, j = i[g], j[g]
    return (a[i], q[j], p[j] - f[i], i) if len(i) >= MINCYC else None

def rho(U):
    a, b = (rankdata(np.concatenate([u[k] for u in U])) for k in (0, 1)); return float(np.corrcoef(a, b)[0, 1]) if len(a) > 2 and a.std() > 0 and b.std() > 0 else np.nan

def beat(f):
    a = np.diff(f); ok = (a > LO) & (a < HI); B = f.copy()
    for i in range(len(a)):
        k = np.exp(-.5 * ((np.arange(len(a)) - i) / SM) ** 2) * ok
        B[i + 1] = B[i] + (k * a).sum() / k.sum() if ok[i] else f[i + 1]
    return B

def ar(rng, n, s, r):
    z = rng.normal(0, s, n); e = z.copy()
    for i in range(1, n): e[i] = r * e[i - 1] + np.sqrt(1 - r * r) * z[i]
    return e

def main(path):
    rng = np.random.default_rng(SEED); d = load(path); S = []
    for b, x in d.groupby('bout', sort=True):
        done = []
        for w in sorted(x.whale_id[x.focal].dropna().unique()):
            m = (x.focal & (x.whale_id == w)).values; done.append(w); f = np.sort(x.t.values[m]); y = x[~m & ~(x.focal & x.whale_id.isin(done)).values]
            ps = [np.sort(z.t.values) for _, z in y.groupby(np.where(y.focal, y.whale_id, y.caller), sort=True)]; ps = [p for p in ps if len(p) >= MINT]
            if len(f) >= MINT and ps:
                near = [np.argmin(np.abs(p[:, None] - f[None]), 1) for p in ps]; S.append((x.day.iloc[0], b, f, ps, near, beat(f)))
    def table(fs, pss):
        T = {}
        for u, f, ps in zip(S, fs, pss):
            for p in ps:
                c = cycles(f, p)
                if c is not None: T.setdefault(u[1], []).append((resid(c[0]), resid(c[1]), u[0], c[2], c[3]))
        return T
    T = table([u[2] for u in S], [u[3] for u in S]); P = [v for V in T.values() for v in V]
    if len(P) < 2: print(json.dumps(dict(id='timing_3', effect=None, effect_name='too few cycles', p_one_sided=1.0, n=0, n_bouts=0, n_days=0, per_day={}))); return
    e = rho(P)
    lag = [v[3] for v in P]; s = np.concatenate(lag).std() / np.sqrt(2)
    spread = lambda Q: float(np.sqrt(np.mean(np.concatenate([np.r_[v[0], v[1]] for v in Q]) ** 2))) if Q else np.nan
    def fake(r):
        fs, pss = [], []
        for D, b, f, ps, near, B in S:
            fs.append(np.sort(B + ar(rng, len(f), s, r)))
            pss.append([np.sort(np.where(np.abs(p - f[j]) < W, B[j] + ar(rng, len(p), s, r), p + B[j] - f[j])) for p, j in zip(ps, near)])
        return table(fs, pss)
    cal = [np.nanmean([spread([v for V in fake(r).values() for v in V]) for _ in range(NCAL)]) for r in RGRID]; sp = spread(P)
    r = RGRID[int(np.argmin(np.abs(np.array(cal) - sp)))]
    roll = np.array([rho([(v[0], np.roll(v[1], rng.integers(1, len(v[1])))) for v in P]) for _ in range(NS)])
    nul, nb = np.zeros(NS), {b: [] for b in T}; nd = {D: [] for D in sorted({v[2] for v in P})}
    for k in range(NS):
        Z = fake(r); Q = [v for V in Z.values() for v in V]; nul[k] = rho(Q)
        for b in T:
            if b in Z: nb[b].append(rho(Z[b]))
        for D in nd:
            q = [v for v in Q if v[2] == D]
            if q: nd[D].append(rho(q))
    nul = nul[np.isfinite(nul)]; m0 = nul.mean(); p_beat = (1 + np.sum(nul >= e)) / (len(nul) + 1); p_roll = (1 + np.sum(roll >= e)) / (NS + 1)
    v = np.array([rho(V) - (np.nanmean(nb[b]) if nb[b] else m0) for b, V in T.items()]); v = v[np.isfinite(v)]
    p_b = wilcoxon(v, alternative='greater').pvalue if len(v) >= 5 else 1.0
    print('residual spread observed %.3f, null by persistence' % sp, dict(zip(RGRID, np.round(cal, 3))))
    print('raw rho %.3f; shared-beat null mean %.3f sd %.3f p_beat %.5f (error SD %.2f s, persistence %.2f); p_roll %.5f; bouts above null %d/%d p_bout %.5f' % (e, m0, nul.std(), p_beat, s, r, p_roll, (v > 0).sum(), len(v), p_b))
    print('cycles per day', {D: sum(len(v[0]) for v in P if v[2] == D) for D in nd}, 'raw per day', {D: round(rho([v for v in P if v[2] == D]), 3) for D in nd})
    print(json.dumps(dict(id='timing_3', effect=round(e - m0, 4), effect_name="Spearman correlation of two chorusing whales' drift-removed same-cycle intervals, minus shared-beat null mean",
        p_one_sided=float(max(p_beat, p_roll, p_b)), n=int(sum(len(v[0]) for v in P)), n_bouts=len(T), n_days=len(nd),
        per_day={D: round(rho([v for v in P if v[2] == D]) - float(np.nanmean(nd[D])), 3) for D in nd})))
main(sys.argv[1])
