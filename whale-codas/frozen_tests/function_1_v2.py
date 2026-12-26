"""FUNCTION claim 1 v2 (closers): slow codas with extra clicks pile up in the last 6 codas of a bout.
slow-extra = 6-10 clicks AND Duration >= 0.55 s. Per bout with >= 12 codas: share in last 6 minus share in all earlier codas;
effect = mean over bouts. Changes from v1 (skeptic): (a) clicks closer than 15 ms count as one (double detections);
(b) a coda taped twice (all but at most one click align within 4 ms at one offset <= 60 ms) is kept once;
(c) third null that rotates the tagged whale's and the other whales' codas separately inside each bout (fixes who calls when).
p = max(p_shift, p_flip, p_side)."""
import sys, json, numpy as np, pandas as pd
LAST, MIN_CODAS, LO, HI, DUR, NPERM, SEED = 6, 12, 6, 10, 0.55, 5000, 20240601
MINICI, DUP_DT, DUP_OFF, DUP_TOL, DUP_MAXCL = 0.015, 2.5, 0.06, 0.004, 10
def truth(s): return s.astype(str).str.strip().str.lower().isin(['true', '1', '1.0'])
def load(path):
    d = pd.read_csv(path, dtype={'day': str, 'whale_id': str}, low_memory=False)
    d = d[~truth(d.echo_flag) & ~truth(d.conflict)].sort_values(['conv', 't'], kind='stable').reset_index(drop=True)
    d['foc'] = truth(d.focal)
    ici = d[[f'ICI{i}' for i in range(1, 29)]].fillna(0).to_numpy(float); n = d.nClicks.to_numpy(int); t = d.t.to_numpy(float); foc = d.foc.to_numpy()
    d['nc'] = [n[i] - int((ici[i, :max(n[i] - 1, 0)] < MINICI).sum()) for i in range(len(d))]
    ck = [np.r_[0, np.cumsum(ici[i, :max(n[i] - 1, 0)])] + t[i] for i in range(len(d))]; drop = np.zeros(len(d), bool)
    for v in d.groupby('conv', sort=False).indices.values():
        for a, i in enumerate(v):
            for j in v[a + 1:]:
                if t[j] - t[i] > DUP_DT: break
                m = min(n[i], n[j])
                if m < 4 or max(n[i], n[j]) > DUP_MAXCL or drop[i] or drop[j]: continue
                off = (ck[j][:, None] - ck[i][None, :]).ravel(); off = off[np.abs(off) <= DUP_OFF]
                if not len(off): continue
                best = max((np.abs(ck[j][:, None] - o - ck[i][None, :]).min(1) < DUP_TOL).sum() for o in off)
                if best >= max(4, m - 1): drop[j if (foc[i], n[i]) >= (foc[j], n[j]) else i] = True
    return d[~drop].reset_index(drop=True), int(drop.sum())
d, ndup = load(sys.argv[1])
d['x'] = (d.nc.between(LO, HI) & (d.Duration >= DUR)).astype(float)
F, S, day = [], [], []
for b, g in d.groupby('bout', sort=False):
    if len(g) >= MIN_CODAS: F.append(g.x.to_numpy()); S.append(g.foc.to_numpy()); day.append(g.day.iloc[0])
out = dict(id='function_1', effect=None, effect_name='share of slow extra-click codas: last 6 of bout minus earlier', p_one_sided=1.0, n=int(sum(map(len, F))), n_bouts=len(F), n_days=len(set(day)), per_day={})
if F:
    rng = np.random.default_rng(SEED); st = lambda last, tot, n: last / LAST - (tot - last) / (n - LAST)
    allrot = [np.array([st(np.roll(f, s)[-LAST:].sum(), f.sum(), len(f)) for s in range(len(f))]) for f in F]
    e = np.array([a[0] for a in allrot]); obs = e.mean()
    nul = np.mean([a[rng.integers(len(a), size=NPERM)] for a in allrot], axis=0)
    flip = (e * rng.choice([-1, 1], size=(NPERM, len(e)))).mean(1)
    side = np.zeros(NPERM)
    for f, s in zip(F, S):
        last = np.zeros(NPERM)
        for k in (True, False):
            P = np.where(s == k)[0]
            if len(P): last += np.array([np.roll(f[P], r)[P >= len(f) - LAST].sum() for r in range(len(P))])[rng.integers(len(P), size=NPERM)]
        side += st(last, f.sum(), len(f)) / len(F)
    ps, pf, pc = [(1 + (z >= obs - 1e-12).sum()) / (NPERM + 1) for z in (nul, flip, side)]
    dd = np.array(day)
    print('duplicates dropped', ndup, 'p_shift', ps, 'p_flip', pf, 'p_side', pc, '| share last6', np.mean([f[-LAST:].mean() for f in F]).round(3), 'earlier', np.mean([f[:-LAST].mean() for f in F]).round(3), '| bouts +/-/0', int((e > 0).sum()), int((e < 0).sum()), int((e == 0).sum()))
    out.update(effect=round(float(obs), 4), p_one_sided=round(float(max(ps, pf, pc)), 5), per_day={k: round(float(e[dd == k].mean()), 4) for k in sorted(set(day))})
print(json.dumps(out))
