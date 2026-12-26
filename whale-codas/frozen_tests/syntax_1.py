"""CLAIM syntax_1: the first coda a tag-wearing whale makes in a bout has extra clicks (>=6)
more often than its other codas in that same bout.
Unit = bout x focal whale stream (>=5 codas). Effect = mean over streams of
[first coda has >=6 clicks] - [share of codas with >=6 clicks in that stream].
Null = the 'start' is placed at a uniformly random coda of the same stream (circular rotation), which
keeps every whale's own sequence, clustering and composition. One-sided (effect > 0). Seed fixed."""
import sys, json
import numpy as np, pandas as pd
MIN_CLICKS, MIN_CODAS, MIN_ICI, R, SEED = 6, 5, 0.010, 20000, 20240601
d = pd.read_csv(sys.argv[1], dtype={'day': str, 'whale_id': str})
tf = lambda s: s.astype(str).str.lower().isin(['true', '1', '1.0'])
opens = d.groupby('bout').t.min()
ici = [c for c in d.columns if c.startswith('ICI')]
d['nc'] = 1 + (d[ici].fillna(0).values >= MIN_ICI).sum(axis=1)       # zero-length intervals are duplicate marks
f = d[tf(d.focal) & ~tf(d.conflict) & ~tf(d.echo_flag)].sort_values(['conv', 't'], kind='mergesort')
S = []
for (day, b, w), g in f.groupby(['day', 'bout', 'whale_id'], sort=True):
    if len(g) >= MIN_CODAS:
        S.append((day, b, w, (g.nc.values >= MIN_CLICKS).astype(float), g.t.iloc[0] <= opens[b] + 1e-9))
def run(S, pos=0):
    rng = np.random.default_rng(SEED)
    if not S: return float('nan'), float('nan')
    obs = np.mean([x[pos] - x.mean() for *_, x, _ in S])
    nul = np.zeros(R)
    for *_, x, _ in S: nul += x[rng.integers(len(x), size=R)] - x.mean()
    return float(obs), float((1 + (nul / len(S) >= obs - 1e-12).sum()) / (R + 1))
eff, p = run(S)
E = pd.DataFrame([(q, w, x[0], x[-1], x.mean(), x[0] - x.mean()) for q, _, w, x, _ in S], columns='day whale first last share e'.split())
print('first coda >=%d clicks: %.3f of bouts; average share in the same bouts: %.3f; last coda: %.3f' % (MIN_CLICKS, E['first'].mean(), E.share.mean(), E['last'].mean()))
print('secondary, last coda instead of first: effect %.3f p %.4f' % run(S, -1))
a, b = int((E['first'] > E['last']).sum()), int((E['first'] < E['last']).sum())
print('secondary, bouts where only the first / only the last coda has extra clicks:', a, b)
print('secondary, focal whale opened the bout: n=%d effect %.3f p %.4f' % ((sum(s[-1] for s in S),) + run([s for s in S if s[-1]])))
print('secondary, focal whale joined later: n=%d effect %.3f p %.4f' % ((sum(not s[-1] for s in S),) + run([s for s in S if not s[-1]])))
print('per whale:', E.groupby('whale').e.agg(['size', 'mean']).round(3).to_dict('index'))
print(json.dumps(dict(id='syntax_1', effect=round(eff, 4), effect_name='P(first focal coda of bout has >=6 clicks) minus share of such codas in the same bout',
      p_one_sided=round(p, 5), n=int(sum(len(s[3]) for s in S)), n_bouts=int(len({s[1] for s in S})), n_days=int(E.day.nunique()),
      per_day={k: round(float(v), 4) for k, v in E.groupby('day').e.mean().items()})))
