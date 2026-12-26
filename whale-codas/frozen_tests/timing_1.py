"""TIMING claim 1: whales sharing a bout call IN PHASE, not in alternation.
For every interval between two successive codas of one tagged whale (2-8 s) take the onset phase (0..1) of every coda
another whale starts inside it.  Effect = mean cos(2*pi*phase): +1 = simultaneous, 0 = unrelated, -1 = alternating.
Null: the other whales' whole train is circularly shifted (>=5 s) inside the bout, so both rhythms survive intact.
p = max(shift-surrogate p, one-sided Wilcoxon over bouts)."""
import sys, json, numpy as np, pandas as pd
from scipy.stats import wilcoxon
LO, HI, MINSELF, MINOTHER, MINDUR, MINSHIFT, MINEV, NS, SEED = 2.0, 8.0, 4, 3, 20.0, 5.0, 3, 2000, 20240601

def load(path):
    d = pd.read_csv(path, dtype={'day': str, 'whale_id': str}).sort_values(['conv', 't'], kind='stable')
    b = lambda s: s.astype(str).str.lower().isin(['true', '1', '1.0'])
    return d[~b(d.conflict) & ~b(d.echo_flag)].assign(focal=lambda x: b(x.focal))

def cosines(f, p):
    i = np.searchsorted(f, p, side='right') - 1
    ok = (i >= 0) & (i < len(f) - 1); p, i = p[ok], i[ok]
    io = f[i + 1] - f[i]; g = (io > LO) & (io < HI)
    return np.cos(2 * np.pi * (p[g] - f[i][g]) / io[g])

def main(path):
    rng = np.random.default_rng(SEED); d = load(path); units = []
    for b, x in d.groupby('bout', sort=True):
        T0, L = x.t.min(), x.t.max() - x.t.min()
        if L < MINDUR: continue
        for w in sorted(x.whale_id[x.focal].dropna().unique()):
            m = (x.focal & (x.whale_id == w)).values
            f, p = np.sort(x.t.values[m]), np.sort(x.t.values[~m])
            if len(f) < MINSELF or len(p) < MINOTHER: continue
            o = cosines(f, p); s = np.zeros((NS, 2))
            for k in range(NS):
                c = cosines(f, T0 + (p - T0 + rng.uniform(MINSHIFT, L - MINSHIFT)) % L); s[k] = c.sum(), len(c)
            units.append((x.day.iloc[0], b, w, o, s))
    def eff(U):
        o = np.concatenate([u[3] for u in U]); s = sum(u[4] for u in U); s = s[:, 0] / np.maximum(s[:, 1], 1)
        return o.mean() - s.mean(), (1 + np.sum(s >= o.mean())) / (NS + 1), len(o)
    e, p_sh, n = eff(units); bouts = {}
    for u in units: bouts.setdefault(u[1], []).append(u)
    v = np.array([eff(U)[0] for U in bouts.values() if sum(len(u[3]) for u in U) >= MINEV])
    p_b = wilcoxon(v, alternative='greater').pvalue if len(v) >= 5 else 1.0
    days = sorted({u[0] for u in units})
    per = {D: round(float(eff([u for u in units if u[0] == D and True])[0]), 3) for D in days if sum(len(u[3]) for u in units if u[0] == D)}
    for w in sorted({u[2] for u in units}):
        U = [u for u in units if u[2] == w]
        if sum(len(u[3]) for u in U): print('whale', w, 'effect %.3f p_shift %.4f n %d' % eff(U))
    print('bouts positive: %d/%d, median bout effect %.3f, p_shift %.5f, p_bout %.5f' % ((v > 0).sum(), len(v), np.median(v), p_sh, p_b))
    print(json.dumps(dict(id='timing_1', effect=round(float(e), 4), effect_name='mean cos(onset phase of other whales in tagged whale\'s inter-coda interval) minus shifted-train mean',
        p_one_sided=float(max(p_sh, p_b)), n=int(n), n_bouts=len(v), n_days=len(days), per_day=per)))
main(sys.argv[1])
