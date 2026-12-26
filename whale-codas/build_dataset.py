"""Fuse the two public Dominica sperm-whale coda tables into one conversation dataset.

Inputs (not redistributed here; clone https://github.com/pratyushasharma/sw-combinatoriality):
  sperm-whale-dialogues.csv  who-called-when, but whales are only numbered 1..11 per recording
  DominicaCodas.csv          named whales / social units / coda types, but no clock times
Steps: 1) join on inter-click intervals (ICIs) to recover identity, unit and coda type
       2) sync clocks of tags that were on different whales at the same time and merge the
          conversations they both recorded, so no coda is counted twice
       3) flag likely echoes / double labels
Caller identity: ONLY annotator label "1" (the whale wearing the tag) is a stable, named individual.
Labels 2..11 are re-assigned per recording segment and are noisy (see label_reliability in the log),
so they are kept as segment-local labels and `focal` marks the trustworthy callers.
Usage: python build_dataset.py <data_dir> <out_dir>
"""
import sys, itertools
import numpy as np, pandas as pd
from scipy.spatial import cKDTree

ICI = [f"ICI{i}" for i in range(1, 29)]; I9 = ICI[:9]

TAG_ID, TRUTH = {}, []          # tag -> named wearer ; (segment, true caller, label given by the other tag)

def load(data_dir):
    a = pd.read_csv(f"{data_dir}/DominicaCodas.csv", encoding="utf-8-sig", dtype={"IDN": str})
    d = pd.read_csv(f"{data_dir}/sperm-whale-dialogues.csv")
    d = d[(d.nClicks >= 2) & (d.Duration > 0) & ~(d[ICI] > 1).any(axis=1)].copy()
    d["tag"] = d.REC.str[:6]; d["day"] = d.REC.str[2:5]
    return a, d.reset_index(drop=True)

def link(a, d):
    d["j"] = -1; d["link_err"] = np.nan
    for n, g in d[d.nClicks <= 10].groupby("nClicks"):
        h = a[a.nClicks == n]
        if h.empty: continue
        dist, ix = cKDTree(h[I9[:n-1]].values).query(g[I9[:n-1]].values, p=np.inf)
        ok = dist < 6e-4
        d.loc[g.index[ok], "j"] = h.index[ix[ok]]; d.loc[g.index[ok], "link_err"] = dist[ok]
    m = d.j >= 0
    for c in ["CodaType", "Clan", "Unit", "IDN", "Date"]:
        d[c] = None; d.loc[m, c] = a.loc[d.j[m], c].values
    d["IDN"] = d.IDN.where(d.IDN != "0")
    return d

def clock_offset(x, y):
    """Offset (y-x) supported by most ICI-identical codas; None unless clearly above chance."""
    cand = []
    for n, gx in x[x.nClicks >= 3].groupby("nClicks"):
        gy = y[y.nClicks == n]
        c = ICI[:n-1]
        for i, r in zip(gx.index, gx[c].values):
            ok = np.abs(gy[c].values - r).max(axis=1) < 0.002 if len(gy) else []
            cand += list(gy.TsTo.values[ok] - x.TsTo[i]) if len(gy) else []
    if len(cand) < 4: return None
    cand = np.sort(cand); hi = np.searchsorted(cand, cand + 1.0); cnt = hi - np.arange(len(cand))
    b = cnt.argmax()
    far = np.abs(cand - cand[b]) > 2
    second = cnt[far].max() if far.any() else 0
    return (np.median(cand[b:hi[b]]), int(cnt[b]), int(second)) if cnt[b] >= 6 and cnt[b] >= 2*second else None

def merge_day(g, log):
    tags = list(g.tag.value_counts().index)
    g = g.copy(); g["t"] = g.TsTo; g["dup_of"] = -1; g["caller"] = g.tag + "_w" + g.Whale.astype(str)
    comp = {t: t for t in tags}; off = {t: 0.0 for t in tags}
    for p, q in itertools.combinations(tags, 2):
        if comp[p] == comp[q]: continue
        r = clock_offset(g[g.tag == p], g[g.tag == q])
        log.append((g.day.iloc[0], p, q, r))
        if r is None: continue
        shift = off[p] - r[0] - off[q]; old = comp[q]
        for t in tags:
            if comp[t] == old: off[t] += shift; comp[t] = comp[p]
    g["t"] = g.TsTo + g.tag.map(off); g["conv"] = g.tag.map(comp)
    # duplicate = same click pattern (<=12 ms per interval, same count) within 1.5 s on another tag
    for p, q in itertools.combinations(tags, 2):
        if comp[p] != comp[q]: continue
        x, y = g[(g.tag == p) & (g.dup_of < 0)], g[(g.tag == q) & (g.dup_of < 0)]
        pairs = []
        for i in x.index:
            n = x.nClicks[i]; c = ICI[:n-1]
            for k in y.index[(y.nClicks == n) & (np.abs(y.t - x.t[i]) < 1.5)]:
                e = np.abs(y.loc[k, c].astype(float) - x.loc[i, c].astype(float)).max()
                if e < 0.012: pairs.append((e, i, k))
        used = set()
        for e, i, k in sorted(pairs):
            if i in used or k in used: continue
            used |= {i, k}; g.loc[k, "dup_of"] = i
    # a coda is focal if EITHER tag heard it from its own wearer; the other tag's label is then checkable
    dup = g[g.dup_of >= 0]; g["seg_label"] = g.REC + "_w" + g.Whale.astype(str); g["focal"] = g.Whale == 1
    g["whale_id"] = g.tag.map(TAG_ID).where(g.focal)
    for k, i in dup.dup_of.items():
        a_f, b_f = g.focal[i], g.focal[k]
        if a_f and b_f: g.loc[i, "conflict"] = True                    # both wearers claimed: impossible, drop identity
        elif b_f: g.loc[i, "whale_id"] = g.whale_id[k]; TRUTH.append((g.REC[i], g.whale_id[k], g.Whale[i]))
        elif a_f: TRUTH.append((g.REC[k], g.whale_id[i], g.Whale[k]))
        for c in ["Unit", "Clan", "CodaType"]:
            if pd.isna(g.loc[i, c]): g.loc[i, c] = g.loc[k, c]
    if "conflict" not in g: g["conflict"] = False
    g["conflict"] = g.conflict.fillna(False).astype(bool); g["focal"] = g.whale_id.notna() & ~g.conflict
    g["caller"] = g.whale_id.where(g.focal, g.seg_label)
    return g

def main(data_dir, out):
    a, d = load(data_dir); d = link(a, d); log = []
    TAG_ID.update(d.dropna(subset=["IDN"]).query("Whale == 1").groupby("tag").IDN.agg(lambda s: s.mode()[0]))
    m = pd.concat([merge_day(g, log) for _, g in d.groupby("day")])
    ndup = int((m.dup_of >= 0).sum())
    meas = []                                             # same coda heard by two tags -> measurement error
    for k in m.index[m.dup_of >= 0]:
        n = m.nClicks[k]; meas += list(m.loc[k, ICI[:n-1]].astype(float) - m.loc[m.dup_of[k], ICI[:n-1]].astype(float))
    m = m[m.dup_of < 0].sort_values(["conv", "t"]).reset_index(drop=True)
    # echo / double label: another caller, start <60 ms apart, near-identical intervals
    m["echo_flag"] = False
    for _, g in m.groupby("conv"):
        ix = g.index.values
        for i, k in zip(ix[:-1], ix[1:]):
            if m.t[k]-m.t[i] < .06 and m.nClicks[k] == m.nClicks[i] and m.caller[k] != m.caller[i]:
                c = ICI[:m.nClicks[i]-1]
                if np.abs(m.loc[k, c].astype(float)-m.loc[i, c].astype(float)).max() < .006: m.loc[k, "echo_flag"] = True
    m["bout"] = m.groupby("conv").t.transform(lambda s: (s.diff() > 30).cumsum()).astype(int)
    m["bout"] = m.conv + "_b" + m.bout.astype(str).str.zfill(3)
    m = m[["conv", "day", "bout", "t", "caller", "focal", "whale_id", "Unit", "CodaType", "nClicks", "Duration"] + ICI + ["echo_flag", "conflict", "tag", "REC", "Date"]]
    m.to_csv(f"{out}/conversations.csv", index=False)
    for l in log: print(l)
    print(f"codas in {len(d)}, linked {(d.j>=0).sum()} of {(d.nClicks<=10).sum()} eligible, cross-tag duplicates removed {ndup}, final {len(m)}, echo-flagged {m.echo_flag.sum()}")
    tr = pd.DataFrame(TRUTH, columns=["seg", "true", "label"]); tr = tr[tr.groupby(["seg", "true"]).label.transform("size") >= 2]
    agree = tr.groupby(["seg", "true"]).label.agg(lambda s: (s == s.mode()[0]).sum())
    print(f"label_reliability: {len(tr)} codas by a KNOWN whale, labelled blind by the other tag: {agree.sum()/len(tr):.1%} carry that segment's majority label; both-tags-claim conflicts {int(m.conflict.sum())}")
    clash = tr.groupby(["seg", "label"]).true.nunique(); print(f"  segment labels covering >1 known whale: {(clash>1).sum()} of {len(clash)}")
    if meas: print(f"measurement noise per interval: median |err| {np.median(np.abs(meas))*1000:.2f} ms, 95% {np.quantile(np.abs(meas),.95)*1000:.2f} ms (n={len(meas)})")
    return m

if __name__ == "__main__": main(*sys.argv[1:3])
