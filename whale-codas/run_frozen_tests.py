"""Split conversations.csv into search days / unseen days, run the six frozen tests in parallel, apply the Holm correction.
Usage: python run_frozen_tests.py <folder containing conversations.csv>"""
import sys, json, subprocess, pathlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd
out = pathlib.Path(sys.argv[1]); here = pathlib.Path(__file__).parent / "frozen_tests"
m = pd.read_csv(out / "conversations.csv", dtype={"day": str, "whale_id": str})
SEARCH = ["061", "078", "091", "100"]
files = {"search": out / "discovery.csv", "unseen": out / "holdout.csv"}
m[m.day.isin(SEARCH)].to_csv(files["search"], index=False); m[~m.day.isin(SEARCH)].to_csv(files["unseen"], index=False)
def run(job):
    s, k = job
    r = subprocess.run([sys.executable, "-I", str(s), str(files[k])], capture_output=True, text=True, check=True)
    return s.stem, k, json.loads(r.stdout.strip().splitlines()[-1])
with ThreadPoolExecutor(3) as ex: R = list(ex.map(run, [(s, k) for s in sorted(here.glob("*.py")) for k in files]))
A = {s: r for s, k, r in R if k == "search"}; U = sorted(((r["p_one_sided"], s, r) for s, k, r in R if k == "unseen"), key=lambda x: x[0])
adj = 0
for i, (p, s, r) in enumerate(U):
    adj = max(adj, min(1, p * (len(U) - i)))
    print(f"{s:14s} search {A[s]['effect']:+.3f} (p {A[s]['p_one_sided']:.4f})   unseen {r['effect']:+.3f} (p {p:.4f}, Holm {adj:.4f}) {'REPLICATES' if adj < .05 else 'FAILS'}  bouts {r['n_bouts']} days {r['n_days']}")
# descriptive: where do other whales' codas fall inside the tagged whale's 2-8 s gap?
for k, f in files.items():
    d = pd.read_csv(f, dtype={"whale_id": str}); d = d[~d.conflict & ~d.echo_flag]; ph = []
    for _, x in d.groupby("bout"):
        for w in x.whale_id[x.focal].dropna().unique():
            q = (x.focal & (x.whale_id == w)).values; a, b = np.sort(x.t.values[q]), np.sort(x.t.values[~q])
            if len(a) < 4 or len(b) < 3: continue
            i = np.searchsorted(a, b, side="right") - 1; ok = (i >= 0) & (i < len(a) - 1); g = a[i[ok] + 1] - a[i[ok]]; keep = (g > 2) & (g < 8); ph += list(((b[ok] - a[i[ok]]) / g)[keep])
    ph = np.array(ph); print(f"{k}: {len(ph)} other-whale codas; {np.mean((ph < .1) | (ph >= .9)):.0%} fall in the outer fifth of the gap, {np.mean((ph >= .4) & (ph < .6)):.0%} in the middle fifth (20% each if unrelated)")
