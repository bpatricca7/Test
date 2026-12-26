"""Claim context_1, version 2: comparing the SAME CALLER WITH THE SAME ADDRESSEE on the same treat x chan, recordings
labelled 'fighting' hold more total calling time (T_total, all calls in the recording, whoever made them) than recordings
from the other named contexts pooled ('general' left out), beyond what background sound and loudness account for.
Changes from version 1
 1 strata are emitter x ADDRESSEE x treat x chan. Version 1 let pairs that fight often and call a lot create a difference:
   labels shuffled inside pairs still gave a null AUC of about 0.57 and p < .05 in most null sets.
 2 p_one_sided is the LARGEST of four p-values: {raw T_total, T_total with N_ and L_ scores removed} x
   {whole date blocks of labels change order, label sequence rotated in time}; both nulls stay inside the strata.
 3 controls are evaluated in the same strata, and a joint N_ + L_ control is removed as well.
Nothing is tuned; T_total needs no training, the train file only serves the controls."""
import os; os.environ.setdefault('OMP_NUM_THREADS','1')
import sys, json, warnings; warnings.filterwarnings('ignore')
import numpy as np, pandas as pd, lightgbm as lgb
from scipy.stats import rankdata
from sklearn.linear_model import LogisticRegression, LinearRegression
SEED, NPERM, NBOOT, POS = 20171, 4000, 1000, 'fighting'
CTX = ['biting','feeding','fighting','grooming','kissing','mating_protest','sleeping','threat']

def load(p):
    d = pd.read_parquet(p); d = d[d.context.isin(CTX) & (d.T_total > 0)].copy()
    d['date'] = d.time.str[:10]; d['td'] = d.treat.astype(str)+'|'+d.date
    d['g'] = d.emitter.astype(str)+'|'+d.treat.astype(str)+'|'+d.chan.astype(str)
    d['gp'] = d.g+'|'+d.addressee.astype(str)
    return d.sort_values(['gp','time','fid']).reset_index(drop=True)
def auc(s, pos, g):
    num = den = 0.
    for k in np.unique(g):
        i = g == k; n = int(pos[i].sum()); m = int(i.sum())-n
        if n and m: num += (rankdata(s[i])[pos[i]].sum()-n*(n+1)/2)/(n+m); den += n*m/(n+m)
    return num/den if den else float('nan')
def center(M, g): return np.nan_to_num(M-pd.DataFrame(M).groupby(g).transform('mean').to_numpy())
def control(tr, te, pre):
    """fighting-vs-rest scores (linear, boosted) from other bats, never from a treat x date of the tested bat"""
    F = [c for c in tr.columns if c.startswith(pre)]
    A, B = center(tr[F].to_numpy(float), tr.g.to_numpy()), center(te[F].to_numpy(float), te.g.to_numpy())
    ya = (tr.context == POS).to_numpy().astype(int); S = np.zeros((2, len(te)))
    for b in te.emitter.unique():
        i = (te.emitter == b).to_numpy(); k = ~tr.td.isin(set(te.td[i])).to_numpy() & (tr.emitter != b).to_numpy()
        if ya[k].sum() < 5: continue
        sd = A[k].std(0)+1e-9
        S[0, i] = LogisticRegression(C=0.05, class_weight='balanced', max_iter=500).fit(A[k]/sd, ya[k]).decision_function(B[i]/sd)
        S[1, i] = lgb.LGBMClassifier(n_estimators=80, learning_rate=.05, num_leaves=8, min_child_samples=20, colsample_bytree=.5,
                  subsample=.7, subsample_freq=1, class_weight='balanced', n_jobs=1, verbose=-1, random_state=SEED).fit(A[k], ya[k]).predict_proba(B[i])[:, 1]
    return S
def strata(te, scores):
    gp, dt = te.gp.to_numpy(), te.date.to_numpy(); out = []
    for k in np.unique(gp):
        i = np.where(gp == k)[0]; _, b = np.unique(dt[i], return_inverse=True)
        out.append((i, [rankdata(s[i]) for s in scores], [np.where(b == j)[0] for j in range(b.max()+1)]))
    return out
def pvals(P, pos, rng, nperm):
    """[score][block order, rotation] one-sided p"""
    K = len(P[0][1]); st = np.zeros((K, 2, nperm)); ob = np.zeros(K)
    for i, R, bl in P:
        q = pos[i]; n = q.sum(); N = len(i)
        if n == 0 or n == N: continue
        R = np.array(R); ob += R[:, q].sum(1)/N; L = [q[b] for b in bl]; w = np.where(q)[0]
        for p in range(nperm):
            z = np.concatenate([L[j] for j in rng.permutation(len(L))]) if len(L) > 1 else q
            st[:, 0, p] += R[:, z].sum(1)/N; st[:, 1, p] += R[:, (w+rng.integers(N)) % N].sum(1)/N
    return (1+(st >= ob[:, None, None]-1e-9).sum(2))/(nperm+1)
def usable(te):
    k = te.groupby('gp').context.transform(lambda c: (c == POS).any() and (c != POS).any()).to_numpy(bool)
    return te[k].reset_index(drop=True)
def adjust(te, SN, SL, SJ, gp):
    """log T_total with background, loudness and joint scores (and their squares) removed, all centred inside strata"""
    Z = center(np.column_stack([*SN, *SL, *SJ, te.L_voice, te.L_snr, te.N_level]), gp); Z = Z/(Z.std(0)+1e-9); Z = np.column_stack([Z, center(Z**2, gp)])
    y = center(np.log(te.T_total.to_numpy(float))[:, None], gp)[:, 0]
    return y-LinearRegression().fit(Z, y).predict(Z)
def main(ptr, pte):
    tr, te = load(ptr), usable(load(pte)); assert not set(tr.emitter) & set(te.emitter)
    gp, pos, x, em = te.gp.to_numpy(), (te.context == POS).to_numpy(), te.T_total.to_numpy(float), te.emitter.to_numpy()
    SN, SL, SJ = control(tr, te, 'N_'), control(tr, te, 'L_'), control(tr, te, ('N_', 'L_'))
    aN, aL, aJ = [[auc(s, pos, gp) for s in S] for S in (SN, SL, SJ)]
    bN, bL = SN[int(np.argmax(aN))], SL[int(np.argmax(aL))]
    z = adjust(te, SN, SL, SJ, gp); eff = auc(x, pos, gp)
    pv = pvals(strata(te, [x, z]), pos, np.random.default_rng(SEED), NPERM)
    print('T_total with background and loudness removed: %.3f | joint N_+L_ control: %.3f' % (auc(z, pos, gp), max(aJ)))
    print('p raw (block order, rotation): %.5f %.5f | p adjusted: %.5f %.5f' % tuple(pv.ravel()))
    print('number of calls: %.3f | mean call length: %.3f | same date only: %.3f' % (auc(te.T_n.to_numpy(float), pos, gp), auc(te.T_dmean.to_numpy(float), pos, gp), auc(x, pos, gp+te.date.to_numpy())))
    ag = {c: round(float(auc(x[k], pos[k], gp[k])), 3) for c in CTX if c != POS for k in [pos | (te.context == c).to_numpy()]}; print('against each context:', ag)
    rng = np.random.default_rng(SEED); u, ci = np.unique(em.astype(str)+te.td.to_numpy().astype(object), return_inverse=True); cl = [np.where(ci == j)[0] for j in range(len(u))]
    B = np.array([[auc(s[i], pos[i], gp[i]) for s in (x, bN, bL)] for i in (np.concatenate([cl[j] for j in rng.integers(0, len(cl), len(cl))]) for _ in range(NBOOT))])
    q = lambda v: tuple(np.nanpercentile(v, [2.5, 97.5]))
    print('date bootstrap 95%%: T_total %.3f to %.3f; minus background %.3f to %.3f; minus loudness %.3f to %.3f' % (q(B[:, 0])+q(B[:, 0]-B[:, 1])+q(B[:, 0]-B[:, 2])))
    per = {str(b): round(float(auc(x[em == b], pos[em == b], gp[em == b])), 3) for b in np.unique(em)}
    print('fighting recordings per bat:', {str(b): int(pos[em == b].sum()) for b in np.unique(em)}, '| pairs:', len(set(zip(em, te.addressee))))
    print(json.dumps(dict(id='context_1', effect=round(float(eff), 4), effect_name='AUC of T_total, fighting vs other named contexts pooled, within emitter x addressee x treat x chan',
        control_background=round(float(max(aN)), 4), control_loudness=round(float(max(aL)), 4), p_one_sided=float(pv.max()), n=int(len(te)), n_bats=len(per), per_bat=per)))
if __name__ == '__main__': main(sys.argv[1], sys.argv[2])
