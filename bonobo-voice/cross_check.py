"""Second look, made AFTER scoring: the 25 new bonobos again, with the dataset authors' own pitch and length and no model. Usage: python cross_check.py bv.zip"""
import sys, io, zipfile, numpy as np, pandas as pd
d = pd.read_csv(io.BytesIO(zipfile.ZipFile(sys.argv[1]).read("00_corpus_description.csv")), sep="\t"); d = d[~d.Individual.isin(["Bolombo", "Hortense", "Jill", "Kumbuka", "Zamba", "Zuani", "Busira", "Djanoa", "Lina", "Vifijo"])]
K = {"Agonistic_victim": "fight", "Agonistic_aggressor": "fight", "Agonistic_third-party": "fight", "Tantrum": "tantrum"} | {c: "ordinary" for c in ("Foraging", "Pre-feeding", "Contact", "Grooming", "Nesting", "Play", "Room_shift", "Infant_Begging_to_mother")}
d["k"] = d.Context.map(K); d = d[d.k.notna()]; d["pitch"] = d["f0(median) (Hz)"].where(lambda v: v > 0); d["len"] = d["Duration (s)"]; q = d.groupby(["Individual", "Sequence", "k"])[["pitch", "len"]].median().reset_index()
def auc(q, c, a, b):
    n = w = 0; each = {}
    for i, g in q.dropna(subset=[c]).groupby("Individual"):
        x, y = g[c][g.k == a].values, g[c][g.k == b].values
        if len(x) and len(y): m = ((x[:, None] > y) + .5 * (x[:, None] == y)).mean(); v = len(x) * len(y) / (len(x) + len(y) + 1); n += v * m; w += v; each[i] = round(float(m), 2)
    return round(float(n / w), 3), len(each), sum(v > .5 for v in each.values())
for t, s in (("all", q), ("without Yahimba", q[q.Individual != "Yahimba"])):
    for a, b in (("fight", "ordinary"), ("tantrum", "ordinary"), ("fight", "tantrum")): print(f"{t}: {a} above {b}  pitch AUC, animals, animals above half {auc(s, 'pitch', a, b)}  length {auc(s, 'len', a, b)}")
y = q[q.Individual.isin(["Habari", "Lingoye", "Loto", "Yahimba"])]; print("typical pitch (Hz), the 4 youngsters with tantrums:", y.groupby("k").pitch.median().round(0).to_dict()); print("typical pitch (Hz), all 25:", q.groupby("k").pitch.median().round(0).to_dict()); print("recordings:", q.k.value_counts().to_dict())
