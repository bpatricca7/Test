"""Usage: python prepare.py fetch <dir>   download the label tables and archive index from figshare (about 35 MB)
          python prepare.py split <dir>   split bats.parquet (made by extract.py) into search bats and sealed bats"""
import sys, re, json, hashlib, pathlib
mode, D = sys.argv[1], pathlib.Path(sys.argv[2]); D.mkdir(exist_ok=True)
SEAL = [201, 203, 205, 210, 211, 213, 215, 221, 222, 225, 228, 233]
if mode == "fetch":
    import requests
    for i, n, h in ((7379008, "Annotations.csv", "7781a3725d6f2277de74da84b1383ce0"), (8900695, "FileInfo.csv", "b27252490ac5618bd55a9038110809d5")):
        b = requests.get(f"https://ndownloader.figshare.com/files/{i}", timeout=120).content; assert hashlib.md5(b).hexdigest() == h, n; (D / n).write_bytes(b)
    z = {}
    for p in range(1, 4):
        for a in requests.get(f"https://api.figshare.com/v2/collections/3666502/articles?page_size=100&page={p}", timeout=60).json():
            m = re.search(r"files (\d+)$", a["title"]); z.update({m.group(1): a["id"]} if m else {})
    (D / "zips.json").write_text(json.dumps(z)); print(len(z), "archives indexed")
else:
    import pandas as pd
    d = pd.read_parquet(D / "bats.parquet"); s = d.emitter.isin(SEAL); d[~s].to_parquet(D / "search.parquet"); d[s].to_parquet(D / "sealed_bats.parquet"); print((~s).sum(), "search,", s.sum(), "sealed recordings")
