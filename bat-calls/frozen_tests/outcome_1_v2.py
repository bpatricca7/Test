"""Claim: within one caller and one microphone, in the 'general' (unspecified) context, calls with a higher
spectral centre of gravity (V_cent_m) are followed more often by the LISTENER leaving (a_post 2 or 4) than staying (3),
beyond pre-call actions, call count, total duration AND a separate linear calendar trend in every caller x treat x mic
stratum (v2: slow drift in both voice and departures inflated the false-positive rate of v1).
usage: python outcome_1_v2.py train.parquet test.parquet
The direction (+) is hard-coded. The train file is used only to fit the background and loudness control models."""
import sys, json
import numpy as np, pandas as pd
FEATURE, CONTEXT, NPERM, SEED = 'V_cent_m', 'general', 5000, 20261
def load(p):
    d = pd.read_parquet(p); d = d[(d.context == CONTEXT) & d.a_post.isin([2, 3, 4])].copy()
    d['date'] = d.time.astype(str).str[:10]; d['y'] = d.a_post.isin([2, 4]).astype(float)
    d = d.sort_values(['emitter', 'treat', 'chan', 'time', 'fid'], kind='stable').reset_index(drop=True)
    d['nall'] = len(d); d['base'] = d.y.mean()
    k = d.groupby(['emitter', 'treat', 'chan']).y.transform(lambda v: 0 < v.sum() < len(v))   # strata with both outcomes
    d = d[k].reset_index(drop=True); d['g'] = d.groupby(['emitter', 'treat', 'chan']).ngroup(); return d
def dm(X, g):
    n = np.bincount(g); return X - (np.column_stack([np.bincount(g, X[:, j]) for j in range(X.shape[1])]) / n[:, None])[g]
def base(d):
    lt, ln = np.log(d.T_total), np.log(d.T_n); t = pd.to_datetime(d.time.astype(str)); t = ((t - t.min()).dt.total_seconds() / 86400).values
    g = d.g.values; t = t - (np.bincount(g, t) / np.bincount(g))[g]; sd = np.sqrt(np.bincount(g, t**2) / np.bincount(g))[g]; t = t / np.maximum(sd, 1e-3)
    TT = (g[:, None] == np.arange(g.max() + 1)) * t[:, None]   # one linear time slope per stratum
    return np.column_stack([lt, ln, lt**2, ln**2] + [(d[c] == k).astype(float) for c in ('e_pre', 'a_pre') for k in (0, 1, 3)] + [TT])
def resid(X, d, extra=None):
    g = d.g.values; B = base(d) if extra is None else np.column_stack([base(d), extra]); B = dm(B, g)
    X = dm(np.asarray(X, float).reshape(len(d), -1), g); return X - B @ np.linalg.lstsq(B, X, rcond=None)[0]
def ranks(s, g): return pd.Series(np.round(s, 12)).groupby(g).rank().values
def auc(r, y, g):   # pooled within-stratum AUC (leave vs stay pairs from the same stratum)
    n1 = np.bincount(g, y); n0 = np.bincount(g) - n1; return ((r * y).sum() - (n1 * (n1 + 1) / 2).sum()) / (n1 * n0).sum()
def score(s, d): return auc(ranks(s, d.g.values), d.y.values, d.g.values)
def pvals(x, d, rng, n):   # same date-block shuffles, two statistics: AUC of x against y, and sum(x * residual of y). The reported p is the
    # LARGER of the two: the second is centred on zero when departures depend on controls or on a slow drift, the first is not quite.
    g = d.g.values; r = ranks(x, g); y = d.y.values; yr = resid(y, d)[:, 0]; date = d.date.values; S = []
    for k in np.unique(g):
        i = np.where(g == k)[0]; S.append(np.split(i, np.where(date[i][1:] != date[i][:-1])[0] + 1))
    a0, c0 = auc(r, y, g), x @ yr; na = nc = 0
    for _ in range(n):
        q = np.concatenate([b[j] for b in S for j in rng.permutation(len(b))]); na += auc(r, y[q], g) >= a0 - 1e-12; nc += x @ yr[q] >= c0 - 1e-12
    return a0, (1 + na) / (n + 1), (1 + nc) / (n + 1)
def ridge_control(cols, tr, te):   # control model fitted on the training bats, applied to the test bats
    A, Z = resid(tr[cols].values, tr), resid(te[cols].values, te); m = A.std(0) + 1e-9; A, Z = A / m, Z / m
    b = np.linalg.solve(A.T @ A + 0.03 * len(A) * A.shape[1] * np.eye(A.shape[1]), A.T @ resid(tr.y.values, tr)[:, 0]); return Z @ b
def main():
    rng = np.random.default_rng(SEED); tr, te = load(sys.argv[1]), load(sys.argv[2]); g = te.g.values
    x = resid(te[FEATURE].values, te)[:, 0]; eff, pa, pc = pvals(x, te, rng, NPERM)
    N = [c for c in te if c.startswith('N_')]; L = ['L_voice', 'L_snr']
    cb, cl = score(ridge_control(N, tr, te), te), score(ridge_control(L, tr, te), te)
    nm = [f'N_m{i}' for i in range(40)]; W = np.exp(te[nm].values - te[nm].values.max(1, keepdims=True)); cen = (W * np.arange(40)).sum(1) / W.sum(1); cd = score(resid(cen, te)[:, 0], te)
    Zn = dm(te[N].values.astype(float), g); Zn = Zn / (Zn.std(0) + 1e-9); U, s, _ = np.linalg.svd(Zn, full_matrices=False)
    adj = resid(te[FEATURE].values, te, np.column_stack([U[:, :8], te[L].values]))[:, 0]; ea, qa, qc = pvals(adj, te, rng, NPERM)
    c = pd.factorize(te.emitter.astype(str) + te.date)[0]; yr = resid(te.y.values, te)[:, 0]; z = (x * yr).sum() / np.sqrt((np.bincount(c, x * yr)**2).sum())
    per = {str(e): round(float(score(x[i], te[i].assign(g=pd.factorize(te.g[i])[0]))), 3) for e in sorted(te.emitter.unique()) for i in [(te.emitter == e).values]}
    f = lambda v: round(float(v), 4)
    print(json.dumps(dict(id='outcome_1', effect=f(eff), effect_name='within caller x treat x mic AUC (0.5 = none), own time slope removed: higher V_cent_m -> listener leaves, general context',
        control_background=f(cb), control_loudness=f(cl), p_one_sided=f(max(pa, pc)), p_auc=f(pa), p_partial_cov=f(pc), n=len(te), n_bats=int(te.emitter.nunique()), per_bat=per,
        effect_adjusted_background_and_loudness=f(ea), p_adjusted=f(max(qa, qc)), z_date_clustered=f(z),
        control_background_centroid=f(cd), n_leave=int(te.y.sum()), base_rate_all=f(te.base.iloc[0]), n_general_all=int(te.nall.iloc[0]), events_per_bat={str(k): int(v) for k, v in te.groupby('emitter').y.sum().items()})))
main()
