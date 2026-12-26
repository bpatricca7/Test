"""Does the SOUND of a bonobo call say what is happening, for bonobos the model has never heard?
Data: https://github.com/keruiduo/SupplMatBonobos (Arnaud et al. 2023, PLOS Comput Biol): 1,560 calls, 571 sequences,
10 bonobos, 2 zoos, 5 context labels. Context is constant within a sequence, so the SEQUENCE is the unit.
Primary (fixed before running): train on one zoo, test on the other, both ways; balanced accuracy over 5 contexts (chance .20);
logistic regression on pitch contour, duration, spectral shape and call type. No MFCC, loudness, SNR, location or identity.
Null: true labels are shuffled between 15-minute blocks inside the same animal x location, predictions held fixed.
Usage: python bonobo_context_test.py dataset_raw.txt"""
import sys, json, warnings
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.impute import SimpleImputer
from sklearn.metrics import balanced_accuracy_score, roc_auc_score
from lightgbm import LGBMClassifier
warnings.filterwarnings("ignore")
d = pd.read_csv(sys.argv[1], sep="\t", encoding_errors="replace")
SHAPE = [c for c in d.columns[d.columns.get_loc("frequency.jump"):d.columns.get_loc("E50.duration") + 1]
         if c not in ("start", "end", "sequence.SNR", "sequence.intensity.over.average.ratio", "vocalization.HNR")]
MFCC = [c for c in d if "MFCC" in c]
T = pd.get_dummies(d.type, prefix="type").astype(float)
SETS = {"sound (no MFCC)": d[SHAPE].join(T), "call type only": T, "MFCC (background noise can leak)": d[MFCC],
        "location only (control)": pd.get_dummies(d.location).astype(float)}
hm = d.time.str.split(":"); d["block"] = hm.str[0].astype(int) * 4 + hm.str[1].astype(int) // 15
S = d.groupby("sequence").agg(ctx=("context", "first"), ind=("individual", "first"), loc=("location", "first"), block=("block", "first"), zoo=("zoo", "first"))
C = sorted(S.ctx.unique()); y = d.context.values
def model(kind):
    if kind == "logit": return make_pipeline(SimpleImputer(), StandardScaler(), LogisticRegression(C=.05, max_iter=2000, class_weight="balanced"))
    return LGBMClassifier(n_estimators=150, num_leaves=8, learning_rate=.05, min_child_samples=15, class_weight="balanced", verbose=-1, n_jobs=2, random_state=0)
def predict(X, fold, kind):
    P = np.zeros((len(d), len(C)))
    for f in np.unique(fold):
        te = fold == f; m = model(kind).fit(X.values[~te], y[~te]); P[np.ix_(te, [C.index(c) for c in m.classes_])] = m.predict_proba(X.values[te])
    return pd.DataFrame(P, columns=C).groupby(d.sequence.values).mean().loc[S.index]
def null_labels(rng):
    out = S.ctx.copy()
    for _, g in S.groupby(["ind", "loc"]):
        b = g.block.unique(); src = dict(zip(b, rng.permutation(b))); by = {k: v.ctx.values for k, v in g.groupby("block")}
        for k, v in g.groupby("block"): pool = by[src[k]]; out[v.index] = pool[np.arange(len(v)) % len(pool)]
    return out.values
rng = np.random.default_rng(1); NUL = [null_labels(rng) for _ in range(2000)]
print(f"{len(S)} sequences; contexts {S.ctx.value_counts().to_dict()}")
for kind in ("logit", "gbm"):
    for split, fold in (("other zoo", d.zoo.values), ("unheard individual", d.individual.values)):
        for name, X in SETS.items():
            if kind == "gbm" and name != "sound (no MFCC)": continue
            P = predict(X, fold, kind); yh = P.idxmax(axis=1).values; ba = balanced_accuracy_score(S.ctx, yh)
            nb = np.array([balanced_accuracy_score(n, yh) for n in NUL]); p = (1 + (nb >= ba).sum()) / (len(nb) + 1)
            auc = {c: round(roc_auc_score(S.ctx == c, P[c]), 2) for c in C}
            tag = "PRIMARY " if (kind, split, name) == ("logit", "other zoo", "sound (no MFCC)") else ""
            print(tag + json.dumps(dict(model=kind, test=split, features=name, bal_acc=round(ba, 3), null=round(nb.mean(), 3), p=round(p, 4), auc=auc)))
            if tag: print(pd.crosstab(S.ctx.values, yh, rownames=["true"], colnames=["predicted"]).to_string())
