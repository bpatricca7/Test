"""Egyptian fruit bat calls (Prat et al. 2017, CC0, doi 10.6084/m9.figshare.c.3666502): sample labelled recordings, read only those
files out of the multi-GB figshare archives with HTTP range requests, and turn each into features. Audio is not kept.
Usage: python extract.py <folder with Annotations.csv, FileInfo.csv, zips.json> [max_items]
Feature groups by prefix:  V_ voice spectrum shape, noise-subtracted, level removed   T_ timing/rhythm   P_ pitch
                           N_ background only (no bat voice) -> control               L_ loudness -> control (depends on distance to mic)"""
import sys, csv, json, time, struct, zlib, lzma, os
import numpy as np, pandas as pd, requests
from concurrent.futures import ProcessPoolExecutor, as_completed
D = sys.argv[1]; LIMIT = int(sys.argv[2]) if len(sys.argv) > 2 else None
CTX = {2: "biting", 3: "feeding", 4: "fighting", 5: "grooming", 7: "kissing", 9: "mating_protest", 10: "threat", 11: "general", 12: "sleeping"}
CAP, SR, NF, HOP = 22, 250000, 1024, 512
S = requests.Session()
def rng(url, a, b, tries=5):
    for k in range(tries):
        try:
            r = S.get(url, headers={"Range": f"bytes={a}-{b}"}, timeout=60)      # signed link is re-resolved on every call
            if r.status_code == 206 and len(r.content) == b - a + 1: return r.content
        except requests.RequestException: pass
        time.sleep(1.5 * (k + 1))
    raise IOError(f"range {a}-{b}")
def central(folder, zid):
    """name -> (local header offset, compressed size, method) for one archive (zip64 aware)"""
    c = f"{D}/cd_{folder}.json"
    if os.path.exists(c): return folder, json.load(open(c))
    f = S.get(f"https://api.figshare.com/v2/articles/{zid}", timeout=60).json()["files"][0]; url, n = f["download_url"], f["size"]
    t = rng(url, n - 70000, n - 1); i = t.rfind(b"PK\x05\x06"); size, off = struct.unpack("<II", t[i + 12:i + 20])
    j = t.rfind(b"PK\x06\x06")
    if j >= 0 and (off == 0xFFFFFFFF or size == 0xFFFFFFFF): size, off = struct.unpack("<QQ", t[j + 40:j + 56])
    cd = rng(url, off, off + size - 1); p, m = 0, {}
    while cd[p:p + 4] == b"PK\x01\x02":
        meth, = struct.unpack("<H", cd[p + 10:p + 12]); cs, us = struct.unpack("<II", cd[p + 20:p + 28]); nl, el, cl = struct.unpack("<HHH", cd[p + 28:p + 34]); o, = struct.unpack("<I", cd[p + 42:p + 46])
        name = cd[p + 46:p + 46 + nl].decode("utf8", "replace"); ex = cd[p + 46 + nl:p + 46 + nl + el]; q = 0
        while q + 4 <= len(ex):
            h, l = struct.unpack("<HH", ex[q:q + 4])
            if h == 1:
                v = [struct.unpack("<Q", ex[q + 4 + 8 * z:q + 12 + 8 * z])[0] for z in range(l // 8)]
                if us == 0xFFFFFFFF: v.pop(0)
                if cs == 0xFFFFFFFF: cs = v.pop(0)
                if o == 0xFFFFFFFF: o = v.pop(0)
            q += 4 + l
        m[name.split("/")[-1]] = (o, cs, meth); p += 46 + nl + el + cl
    out = {"url": url, "files": m}; json.dump(out, open(c, "w")); return folder, out
EDGE = np.geomspace(2000, 110000, 41); FR = np.fft.rfftfreq(NF, 1 / SR); BANK = np.array([(FR >= a) & (FR < b) for a, b in zip(EDGE[:-1], EDGE[1:])], float); BANK /= BANK.sum(1, keepdims=True)
WIN = np.hanning(NF)
def features(x, voice):
    n = 1 + (len(x) - NF) // HOP
    if n < 20: return None
    P = np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, NF)[::HOP][:n] * WIN, axis=1)) ** 2
    c = (np.arange(n) * HOP + NF / 2); v = np.zeros(n, bool); near = np.zeros(n, bool)
    for a, b in voice: v |= (c >= a) & (c <= b); near |= (c >= a - 4000) & (c <= b + 4000)
    if v.sum() < 8 or (~near).sum() < 12: return None
    B = P @ BANK.T; nz = np.median(B[~near], 0); f = {}
    nl = np.log10(nz + 1e-12); ns = np.log10(B[~near] + 1e-12).std(0)
    for i in range(40): f[f"N_m{i}"] = nl[i] - nl.mean(); f[f"N_s{i}"] = ns[i]
    f["N_level"] = nl.mean()
    Vs = np.maximum(B[v] - nz, .05 * nz); E = Vs.sum(1); loud = E > .1 * np.quantile(E, .95); L = np.log10(Vs[loud] + 1e-12); f["L_voice"] = L.mean(); f["L_snr"] = L.mean() - nl.mean()
    Z = L - L.mean(1, keepdims=True); m, s = Z.mean(0), Z.std(0)
    for i in range(40): f[f"V_m{i}"] = m[i]; f[f"V_s{i}"] = s[i]
    q = 10 ** Z; cf = np.log2(np.sqrt(EDGE[:-1] * EDGE[1:])); w = q / q.sum(1, keepdims=True); ce = w @ cf; bw = np.sqrt(np.maximum(w @ cf ** 2 - ce ** 2, 0)); en = -(w * np.log(w + 1e-12)).sum(1)
    for k, z in (("cent", ce), ("bw", bw), ("ent", en)): f[f"V_{k}_m"], f[f"V_{k}_s"], f[f"V_{k}_d"] = z.mean(), z.std(), np.abs(np.diff(z)).mean() if len(z) > 1 else 0
    M = np.maximum(P[v][loud] - np.median(P[~near], 0), 0); M[:, FR < 3000] = 0; ac = np.fft.irfft(M, axis=1)[:, :NF // 2]; ac /= ac[:, :1] + 1e-12; lag = np.arange(10, 63); k = ac[:, 10:63].argmax(1); h = ac[np.arange(len(ac)), k + 10]; f0 = np.log2(SR / lag[k])
    f["P_f0"], f["P_f0_s"], f["P_harm"], f["P_harm_s"] = np.average(f0, weights=np.maximum(h, 0) + 1e-6), f0[h > .3].std() if (h > .3).sum() > 2 else 0, h.mean(), h.std()
    f["P_f0_lo"], f["P_f0_hi"] = np.quantile(f0, [.1, .9])
    du = np.array([b - a for a, b in voice]) / SR; gp = np.array([voice[i + 1][0] - voice[i][1] for i in range(len(voice) - 1)]) / SR
    f.update(T_total=du.sum(), T_n=len(du), T_dmean=du.mean(), T_dsd=du.std(), T_dmax=du.max(), T_gmean=gp.mean() if len(gp) else 0, T_gsd=gp.std() if len(gp) else 0, T_rate=len(du) / ((voice[-1][1] - voice[0][0]) / SR))
    e = np.log10(np.maximum(B - nz, .05 * nz).sum(1)); e = np.where(v, e, e[v].min()); e = (e - e.mean())[c.searchsorted(voice[0][0]):c.searchsorted(voice[-1][1]) + 1]
    A = np.abs(np.fft.rfft(e * np.hanning(len(e)), 1024 if len(e) <= 1024 else len(e))) ** 2; af = np.fft.rfftfreq(1024 if len(e) <= 1024 else len(e), HOP / SR); A /= A.sum() + 1e-12
    for i, (a, b) in enumerate(zip(*(np.geomspace(3, 244, 11)[:-1], np.geomspace(3, 244, 11)[1:]))): f[f"T_am{i}"] = np.log10(A[(af >= a) & (af < b)].sum() + 1e-6)
    return f
def unpack(b, meth):
    if meth == 8: return zlib.decompress(b, -15)
    if meth == 14:                                                   # zip LZMA: version(2) property size(2) properties, raw stream
        n, = struct.unpack("<H", b[2:4]); return lzma.LZMADecompressor(lzma.FORMAT_RAW, filters=[lzma._decode_filter_properties(lzma.FILTER_LZMA1, b[4:4 + n])]).decompress(b[4 + n:])
    return b
def job(a):
    url, lo, hi, items = a; raw = rng(url, lo, hi); out = []
    for r in items:
        p = r["off"] - lo; nl, el = struct.unpack("<HH", raw[p + 26:p + 30]); q = p + 30 + nl + el; b = raw[q:q + r["cs"]]
        try:
            w = unpack(b, r["meth"]); k = w.find(b"data"); x = np.frombuffer(w[k + 8:k + 8 + (len(w) - k - 8) // 2 * 2], "<i2").astype(float)
            sr = struct.unpack("<I", w[24:28])[0]; ch = struct.unpack("<H", w[22:24])[0]
            if sr != SR or ch != 1: out.append((r["row"], f"fmt {sr} {ch}")); continue
            s, e = max(r["s"] - 1, 0), min(r["e"], len(x)); f = features(x[s:e] - x[s:e].mean(), [(max(a - s, 0), min(b, e) - s) for a, b in r["voice"] if b > s and a < e])
            out.append((r["row"], f if f else "too short/no silence"))
        except Exception as ex: out.append((r["row"], repr(ex)[:80]))
    return out
def main():
    a = pd.read_csv(f"{D}/Annotations.csv"); a.columns = ["fid", "emitter", "addressee", "ctx", "e_pre", "a_pre", "e_post", "a_post", "s", "e"]; a["row"] = a.index
    a = a[(a.emitter > 0) & (a.addressee > 0) & a.ctx.isin(CTX)]
    info = {}; need = set(a.fid)
    r = csv.reader(open(f"{D}/FileInfo.csv")); next(r)
    for x in r:
        if int(x[0]) in need: v = [int(z) for z in x[6:] if z]; info[int(x[0])] = (int(x[1]), x[2], x[3], x[4], x[5], list(zip(v[::2], v[1::2])))
    a["treat"] = a.fid.map(lambda i: info[i][0]); a["chan"] = a.fid.map(lambda i: info[i][3]); a["time"] = a.fid.map(lambda i: info[i][4]); a["folder"] = a.fid.map(lambda i: info[i][2])
    g = a.sample(frac=1, random_state=7).groupby(["emitter", "addressee", "ctx"]); a = a.loc[g.cumcount()[lambda c: c < CAP].index].sort_values("row")      # cap keeps rare pairs, limits chatty ones
    a["context"] = a.ctx.map(CTX); print(len(a), "recordings chosen;", a.context.value_counts().to_dict(), "emitters", a.emitter.nunique(), flush=True)
    Z = json.load(open(f"{D}/zips.json"))
    with ProcessPoolExecutor(8) as ex: cds = dict(ex.map(central, *zip(*[(f, Z[f.replace("files", "")]) for f in sorted(a.folder.unique())])))
    if LIMIT: a = a.sample(LIMIT, random_state=1)
    jobs, lost = [], 0
    for fo, h in a.groupby("folder"):
        F = cds[fo]["files"]; it = []
        for t in h.itertuples():
            nm = info[t.fid][1]
            if nm not in F: lost += 1; continue
            o, cs, me = F[nm]; it.append(dict(row=t.row, off=o, cs=cs, meth=me, s=t.s, e=t.e, voice=info[t.fid][5]))
        it.sort(key=lambda z: z["off"]); cur = []
        for z in it:
            if cur and (z["off"] - (cur[-1]["off"] + cur[-1]["cs"]) > 400000 or z["off"] - cur[0]["off"] > 16e6): jobs.append((cds[fo]["url"], cur[0]["off"], cur[-1]["off"] + cur[-1]["cs"] + 400, cur)); cur = []
            cur.append(z)
        if cur: jobs.append((cds[fo]["url"], cur[0]["off"], cur[-1]["off"] + cur[-1]["cs"] + 400, cur))
    print(len(jobs), "range requests,", round(sum(j[2] - j[1] for j in jobs) / 1e9, 2), "GB; not in archive:", lost, flush=True)
    rows, bad, t0 = {}, {}, time.time()
    with ProcessPoolExecutor(8) as ex:
        fs = [ex.submit(job, j) for j in jobs]
        for i, f in enumerate(as_completed(fs)):
            try:
                for r, v in f.result():
                    if isinstance(v, dict): rows[r] = v
                    else: bad[v] = bad.get(v, 0) + 1
            except Exception as e: bad[repr(e)[:50]] = bad.get(repr(e)[:50], 0) + 1
            if i % 400 == 0: print(i, len(rows), bad, round(time.time() - t0), "s", flush=True)
    X = pd.DataFrame.from_dict(rows, orient="index"); o = a.set_index("row").drop(columns=["folder"]).join(X, how="inner"); o.to_parquet(f"{D}/bats.parquet" if not LIMIT else f"{D}/bats_try.parquet"); print("saved", o.shape, "failed", bad, round(time.time() - t0), "s")
if __name__ == "__main__": main()
