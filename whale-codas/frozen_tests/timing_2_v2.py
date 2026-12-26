"""TIMING claim 2, version 2: pooled over bouts, the lag between two whales' coda onsets peaks at zero, not at a reply delay.
Effect unchanged from v1: density of onset pairs at |lag| 0.01-0.15 s / density at 0.25-0.75 s (tagged whale versus every other caller).
Changes: (i) duplicates of one coda under two labels (all intervals equal within 6 ms, onsets < 0.25 s apart) are dropped - v1 only dropped
lags < 0.01 s and let one cross-tag duplicate through; (ii) a third null: the other whales' train is circularly shifted (>= 5 s) in the bout.
p = max(offset-null p, bout-bootstrap P(ratio <= 1), shifted-train p)."""
import sys, json, numpy as np, pandas as pd
A0, A1, B0, B1, MINSELF, MINOTHER, MINDUR, MINSHIFT, NS, SEED = 0.01, 0.15, 0.25, 0.75, 4, 3, 20.0, 5.0, 4000, 20240612
DUPT, DUPI = 0.25, 0.006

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
    return d[~kill], int(kill.sum())

def count(L):
    a = np.abs(L); return np.stack([((a >= A0) & (a < A1)).sum(-1), ((a >= B0) & (a < B1)).sum(-1)], -1).astype(float)
def ratio(c): return ((c[..., 0] + .5) / (A1 - A0)) / ((c[..., 1] + .5) / (B1 - B0))

def main(path):
    rng = np.random.default_rng(SEED); d, nd = load(path); U = []
    for b, x in d.groupby('bout', sort=True):
        T0, L = x.t.min(), x.t.max() - x.t.min(); done = []; C = np.zeros(2); Z = np.zeros((NS, 2)); S = np.zeros((NS, 2)); any_ = False
        off = rng.uniform(B0, B1, NS) * rng.choice([-1, 1], NS); sh = rng.uniform(MINSHIFT, max(L - MINSHIFT, MINSHIFT + 1), NS)
        for w in sorted(x.whale_id[x.focal].dropna().unique()):
            m = (x.focal & (x.whale_id == w)).values; o = ~m & ~(x.focal & x.whale_id.isin(done)).values
            done.append(w); f, p = x.t.values[m], x.t.values[o]
            if len(f) < MINSELF or len(p) < MINOTHER: continue
            any_ = True; q = (p[:, None] - f[None]).ravel(); C += count(q); q = q[np.abs(q) < 3]; Z += count(q[None] + off[:, None])
            for k0 in range(0, NS, 500):
                pp = T0 + (p[None] - T0 + sh[k0:k0 + 500, None]) % L if L >= MINDUR else np.repeat(p[None], len(sh[k0:k0 + 500]), 0)
                S[k0:k0 + 500] += count((pp[:, :, None] - f[None, None]).reshape(len(pp), -1))
        if any_: U.append((x.day.iloc[0], C, Z, S))
    if not U: print(json.dumps(dict(id='timing_2', effect=None, effect_name='no usable bouts', p_one_sided=1.0, n=0, n_bouts=0, n_days=0, per_day={}))); return
    C = np.array([u[1] for u in U]); day = np.array([u[0] for u in U]); e = ratio(C.sum(0)); z = ratio(sum(u[2] for u in U)); s = ratio(sum(u[3] for u in U))
    p_off = (1 + np.sum(z >= e)) / (NS + 1); p_sh = (1 + np.sum(s >= e)) / (NS + 1)
    bt = ratio(C[rng.integers(0, len(C), (NS, len(C)))].sum(1)); p_bt = (1 + np.sum(bt <= 1)) / (NS + 1)
    print('duplicates dropped', nd, 'counts', C.sum(0), 'offset-null %.2f p %.5f, shifted-train null %.2f p %.5f, p_boot %.5f, boot 95%% CI %.2f-%.2f' % (z.mean(), p_off, s.mean(), p_sh, p_bt, *np.percentile(bt, [2.5, 97.5])))
    print(json.dumps(dict(id='timing_2', effect=round(float(e), 3), effect_name='onset-lag density at |lag| 0.01-0.15 s / density at 0.25-0.75 s (1 = no zero-lag peak)',
        p_one_sided=float(max(p_off, p_sh, p_bt)), n=int(C.sum()), n_bouts=int((C.sum(1) > 0).sum()), n_days=len(set(day)),
        per_day={D: round(float(ratio(C[day == D].sum(0))), 3) for D in sorted(set(day))})))
main(sys.argv[1])
