"""Checks run AFTER bonobo_wild_test.py was scored: can chorusing, shared days or replies to other calls explain the result? What goes with what?
Usage: python bonobo_wild_checks.py final.xlsx dataset_raw.txt a|b|c"""
import sys, pathlib
src = (pathlib.Path(__file__).parent / "bonobo_wild_test.py").read_text(); part = sys.argv.pop(); exec(src[:src.index("if CAL:")])
order = [np.lexsort((d.Recording.values[r], )) for r in (np.where(grp == g)[0] for g in np.unique(grp))]; gr = [np.where(grp == g)[0][o] for g, o in zip(np.unique(grp), order)]
def chorus(rng):  # rotate the whole group's call sequence in time order: keeps callers who call together in step
    ix = np.arange(len(d))
    for r in gr: ix[r] = np.roll(r, rng.integers(len(r)))
    return ix
cd = [np.array(v) for v in d.groupby(["Caller", "day"]).indices.values()]
def inday(rng):
    ix = np.arange(len(d))
    for r in cd: ix[r] = np.roll(r, rng.integers(len(r)))
    return ix
def test(name, pr, move, n=1500):
    rng = np.random.default_rng(7); o = stat(X0, pr).mean(); q = np.array([stat(X0[move(rng)], pr).mean() for _ in range(n)]); print(f"{name}: mean r {o:+.3f}, null {q.mean():+.3f} sd {q.std():.3f}, p {(1 + (q >= o - 1e-12).sum()) / (n + 1):.4f}")
quiet = [c for c in NOW if "call" not in c.split("_time_")[1].lower()[5:]]
if part == "a":
    test("NOW, chorus kept", prep(NOW, cal), chorus); test("NEXT, chorus kept", prep(NEXT, np.c_[cal, extra]), chorus)
if part == "b":
    test("NOW, same caller and day", prep(NOW, cday), inday); test("NEXT, same caller and day", prep(NEXT, np.c_[cday, extra]), inday)
    print("states only:", [c.split("__")[-1].replace("External_event_time_call_", "") for c in quiet]); test("NOW without replies to other calls, chorus kept", prep(quiet, cal), chorus)
    oth = [c for c in A if c.startswith("External_event_time_call_") and "call_" in c[25:].lower() and Y[c].sum() >= 10]; test("same, holding other bonobos' calls fixed", prep(quiet, np.c_[cal, Y[oth].fillna(0).values]), chorus)
if part == "c":
    S = {"loud call, same party": "External_event_time_call_Loud_call_same_party", "loud call, other party": "External_event_time_call_Loud_call_other_party", "resting": "Behaviour_caller_time_voca__Resting", "feeding": "Behaviour_caller_time_voca__Feeding", "moving": "Behaviour_caller_time_voca__Any_movement",
         "then starts moving*": "Behaviour_caller_2_min_Starts_Any_movement", "then party splits": "X30.min.after_Separation_party"}
    one = d.Combination.where(~d.Combination.str.contains("-"), "combo"); T = {}
    for k, c in S.items():
        y = Y[c] if "*" not in k else Y[c].where(Y["Behaviour_caller_time_voca__Any_movement"] == 0); T[k] = y.groupby(one).mean().mul(100).round(0); T[k]["ALL"] = round(y.mean() * 100)
    T = pd.DataFrame(T); T.insert(0, "n", one.value_counts()); print(T.to_string()); hh = X0[:, 1] > 0; L = (Y[S["loud call, same party"]].fillna(0) + Y[S["loud call, other party"]].fillna(0)) > 0
    print(f"contains high-hoot: {hh.mean():.0%} of all; after a loud call {hh[L].mean():.0%} ({L.sum()}), otherwise {hh[~L].mean():.0%} ({(~L).sum()})"); print(pd.crosstab([d.Group, L.rename("loud call heard")], pd.Series(hh, name="has high-hoot"), normalize="index").round(2).to_string())
    per = [(c, hh[r][L.values[r]].mean() - hh[r][~L.values[r]].mean()) for c, r in zip(d.Caller.unique(), rows) if L.values[r].sum() >= 3 and (~L.values[r]).sum() >= 3]; print(f"more high-hoots after loud calls in {sum(v > 0 for _, v in per)} of {len(per)} callers with 3+ of each (equal in {sum(v == 0 for _, v in per)})")
