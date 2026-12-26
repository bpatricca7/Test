"""Follow-up (chosen AFTER seeing that only 'conflict' transferred): is the conflict signal robust, and what carries it?
Usage: python bonobo_conflict_followup.py dataset_raw.txt"""
import sys, warnings
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.impute import SimpleImputer
from sklearn.metrics import roc_auc_score as auc
warnings.filterwarnings("ignore")
d = pd.read_csv(sys.argv[1], sep="\t", encoding_errors="replace"); d["y"] = (d.context == "conflict").astype(int)
SHAPE = [c for c in d.columns[d.columns.get_loc("frequency.jump"):d.columns.get_loc("E50.duration") + 1]
         if c not in ("start", "end", "sequence.SNR", "sequence.intensity.over.average.ratio", "vocalization.HNR")]
hm = d.time.str.split(":"); d["block"] = hm.str[0].astype(int) * 4 + hm.str[1].astype(int) // 15
S = d.groupby("sequence").agg(y=("y", "first"), ind=("individual", "first"), loc=("location", "first"), block=("block", "first"), zoo=("zoo", "first"))
def score(X, fold, keep=None):
    p = np.full(len(d), np.nan); k = np.ones(len(d), bool) if keep is None else keep
    for f in np.unique(fold):
        tr, te = k & (fold != f), k & (fold == f)
        p[te] = make_pipeline(SimpleImputer(), StandardScaler(), LogisticRegression(C=.05, max_iter=2000, class_weight="balanced")).fit(X.values[tr], d.y[tr]).predict_proba(X.values[te])[:, 1]
    return pd.Series(p, d.sequence.values).groupby(level=0).mean().reindex(S.index)
def pval(s, n=5000, seed=2):
    rng = np.random.default_rng(seed); ok = s.notna().values; G = []
    for _, g in S.reset_index().groupby(["ind", "loc"]): G.append([v.index.values for _, v in g.groupby("block")])
    y = S.y.values; r = s.rank().values; n1 = y[ok].sum(); n0 = ok.sum() - n1; nul = np.empty(n)
    for i in range(n):
        z = y.copy()
        for bl in G:
            pm = rng.permutation(len(bl))
            for a, b in zip(bl, pm): z[a] = y[bl[b]][np.arange(len(a)) % len(bl[b])]
        zz = z[ok]; nul[i] = (r[ok][zz == 1].mean() - r[ok][zz == 0].mean()) if 0 < zz.sum() < len(zz) else 0
    obs = r[ok][y[ok] == 1].mean() - r[ok][y[ok] == 0].mean(); return (1 + (nul >= obs).sum()) / (n + 1)
s = score(d[SHAPE], d.zoo.values); print(f"conflict vs rest, other zoo: AUC {auc(S.y, s):.3f}, p {pval(s):.4f}")
for z, g in S.groupby("zoo"): print(f"  tested on {z}: AUC {auc(g.y, s[g.index]):.3f} ({g.y.sum()} conflict of {len(g)} sequences)")
print("  per bonobo:", {i: (round(auc(g.y, s[g.index]), 2), int(g.y.sum())) for i, g in S.groupby("ind") if 0 < g.y.sum() < len(g)})
rng = np.random.default_rng(3); I = S.ind.unique(); B = []
for _ in range(2000):
    ix = np.concatenate([S.index[S.ind == i] for i in rng.choice(I, len(I))]); B.append(auc(S.y[ix], s[ix]))
print("  95% interval resampling whole animals:", np.percentile(B, [2.5, 97.5]).round(2))
for t in sorted(d.type.unique()):
    k = (d.type == t).values; q = score(d[SHAPE], d.zoo.values, k); ok = q.notna(); yy = S.y[ok]
    if yy.sum() >= 5: print(f"  within call type {t}: AUC {auc(yy, q[ok]):.2f} ({yy.sum()} conflict of {ok.sum()})")
print("single features, conflict vs rest per zoo (sequence means):")
M = d.groupby("sequence")[SHAPE].mean(); R = pd.DataFrame({z: {c: auc(S.y[S.zoo == z], M.loc[S.zoo == z, c].fillna(M[c].median())) for c in SHAPE} for z in S.zoo.unique()})
R["min"] = np.where((R > .5).all(axis=1), R.min(axis=1), np.where((R < .5).all(axis=1), 1 - R.max(axis=1), .5)); print(R.sort_values("min", ascending=False).head(8).round(2).to_string())
print(d.groupby("y")[["f0.max", "f0.av", "duration"]].median().round(3).to_string()); print("share of each type by context:"); print(pd.crosstab(d.context, d.type, normalize="index").round(2).to_string())
