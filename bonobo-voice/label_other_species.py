"""Join labels to the measured pig and hoofed-animal calls. Usage: python label_other_species.py out_dir key.xlsx  (out_dir holds pig_sounds.parquet and ungulate_sounds.parquet)"""
import sys, pandas as pd
D, key = sys.argv[1:3]; u = pd.read_parquet(f"{D}/ungulate_sounds.parquet"); u = pd.concat([u.file.str.extract(r"^(?P<animal>.+?)-(?P<species>[^-]+)-(?P<context>[^-]+)-(?P<valence>Negative|Positive)-(?P<n>.+)\.wav$"), u], axis=1); u["species"] = u.species.replace("WidlBoar", "WildBoar")
k = pd.read_excel(key).rename(columns={"Audio Filename": "file", "Recording Team": "team", "Recording Date": "date", "Age Category": "age", "Context": "context", "Valence": "valence", "Call Type (Freq)": "calltype"})
g = pd.read_parquet(f"{D}/pig_sounds.parquet").merge(k[["file", "team", "date", "age", "context", "valence", "calltype"]], on="file", how="left"); g["date"] = g.date.astype(str); g["species"] = "SoundwelPig"; g["valence"] = g.valence.map({"Neg": "Negative", "Pos": "Positive"}); g["animal"] = g.team + "_" + g.date
pd.concat([u, g], ignore_index=True).to_parquet(f"{D}/other_species.parquet")
