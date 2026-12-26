"""Descriptive check, fixed before the sealed bats were opened: for bats never used in training, does the VOICE separate each context
better than the BACKGROUND of the same recordings? AUC inside emitter x room group x microphone (pairs compared only within a stratum).
Usage: python sound_vs_room.py train.parquet test.parquet"""
import sys, warnings; warnings.filterwarnings("ignore")
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from scipy.stats import rankdata
tr, te = (pd.read_parquet(f).query("context != 'general'").reset_index(drop=True) for f in sys.argv[1:3])
SETS = {"voice": ("V_", "T_", "P_"), "background": ("N_",), "loudness": ("L_",)}; CT = sorted(tr.context.unique())
S = {}
for k, p in SETS.items():
    c = [x for x in tr if x.startswith(p)]; m = make_pipeline(StandardScaler(), LogisticRegression(C=.02, max_iter=3000, class_weight="balanced")).fit(tr[c], tr.context); S[k] = pd.DataFrame(m.predict_log_proba(te[c]), columns=m.classes_)
st = te.groupby(["emitter", "treat", "chan"]).ngroup().values; dt = te.time.str[:10].values; ud = np.unique(dt)
def auc(s, y, w):
    num = den = 0
    for g in np.unique(st):
        i = np.where((st == g) & (w > 0))[0]; a, b = i[y[i]], i[~y[i]]
        if len(a) and len(b):
            W = w[a][:, None] * w[b][None]; d = s[a][:, None] - s[b][None]; num += (W * ((d > 0) + .5 * (d == 0))).sum(); den += W.sum()
    return num / den if den else np.nan
rng = np.random.default_rng(5); di = np.searchsorted(ud, dt); BW = [np.bincount(rng.integers(len(ud), size=len(ud)), minlength=len(ud))[di].astype(float) for _ in range(200)]; one = np.ones(len(te))
print(f"{len(te)} recordings, {te.emitter.nunique()} bats"); R = []
for c in CT:
    y = (te.context == c).values; v, n, l = (auc(S[k][c].values, y, one) for k in SETS); b = [auc(S["voice"][c].values, y, w) - auc(S["background"][c].values, y, w) for w in BW]
    R.append((c, int(y.sum()), v, n, l, v - n, *np.nanpercentile(b, [2.5, 97.5])))
print(pd.DataFrame(R, columns="context n voice background loudness voice_minus_background lo95 hi95".split()).round(3).to_string(index=False))
