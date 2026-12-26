# Animal communication: what holds up on data the search never saw

Two small studies on public data. Neither one translates an animal. Both report only what survived a strict test.

## 1. Sperm whales: how conversations are organised

3,416 codas (click patterns) from tag recordings off Dominica. Ideas were searched for on 4 recording days, attacked by a
separate checking step, frozen, then scored **once** on 9 other days. p-values are Holm-corrected for 6 tests.

| Frozen claim | Search days | Unseen days | Corrected p | Result |
|---|---|---|---|---|
| Whales call together: others start near the tagged whale's own codas and avoid the middle of its gap | +0.44 | +0.64 | 0.0025 | holds |
| When one chorusing whale stretches or shortens a gap, the other does too in the same cycle | +0.27 | +0.42 | 0.004 | holds |
| Start-time lags peak near zero, not at a reply delay | 1.7x | 1.7x | 0.024 | holds |
| A tagged whale's first coda of a bout more often has 6+ clicks | 42% vs 16% | 26% vs 9% | 0.002 | holds |
| The first fast coda of a bout more often has 6+ clicks | 56% vs 19% | 56% vs 30% | 0.011 | holds |
| Slow codas with extra clicks mark the end of a bout | +0.09 | +0.01 | 0.40 | **fails** |

On unseen days 53% of other whales' codas fall in the outer fifth of the tagged whale's gap and 3% in the middle fifth
(20% each if unrelated). The three timing rows overlap, and so do the two opener rows: count this as **two** findings.

Dropped before the final test: copying of each other's coda-to-coda wobble, and constant duration across coda types.
No evidence was found that any coda type changes what the partner does next.

**Limits.** There is no behaviour in this data, so nothing here says what a coda means. Openers are a tendency, not a rule.
Synchrony does not show who leads whom. The null model for the "same cycle" claim was revised after a first version did not
support it, before the unseen days were scored. Some tagged whales appear in both sets of days. Only the tagged whale is
reliably identified; other labels are per segment (92.8% consistent when a known whale was calling).

**What is not new.** Overlap above chance is long established (Schulz et al. 2008), and "opener" codas were suggested for
Pacific whales in the 1990s. The released dialogue file contains conversations recorded by two tags; a community project
(github.com/DenisSergeevitch/whales2human) reported this independently, and the original authors appear to describe
screening for duplicates. Journal pages could not be opened from here, so prior work was checked through search summaries only.

## 2. Bonobos: does the sound say what is happening?

1,560 calls, 571 sequences, 10 bonobos, 2 zoos, 5 context labels (Arnaud et al. 2023). A model trained at one zoo was tested
at the other: different animals, enclosures and sessions.

- All five contexts: balanced accuracy 0.26 against 0.19 for the shuffled null (p = 0.0005). Real but weak.
- **Conflict** transfers: AUC 0.86 (95% interval 0.78-0.93), 0.86 and 0.88 in the two directions, above 0.5 for all 10
  bonobos and within every call type. Conflict calls are higher pitched. Focus on conflict was chosen after seeing the first result.
- Feeding, food delivery, peaceful and external event do **not** transfer (AUC 0.32-0.55, about chance).

**Update:** a later test on 25 other bonobos (`../bonobo-voice`) shows the signal means "very upset", not "fight": tantrums set it off at least as
strongly. It also shows that loudness alone does about as well, which was not checked here.

## 3. Wild bonobos: does the type of call say what is happening?

735 utterances, 30 callers, 3 wild groups (figshare 26217803; it appears to accompany the 2025 *Science* paper on bonobo compositionality,
doi 10.1126/science.adv1170). The model learned from two groups and was tested on the third, always comparing a caller with itself.
Script, outcomes and pass rule were fixed before any call-behaviour link was looked at, then scored once (Holm over three tests).

| Test | Result | p | |
|---|---|---|---|
| What is happening **now** (17 outcomes) | mean correlation +0.14, null 0.00 | 0.0005 | **holds** |
| What happens **next**, beyond the current situation (37 outcomes) | +0.035, null 0.00 | 0.0005 | **holds, but tiny** |
| **Conflict**: call types that go with conflict in zoos | AUC 0.50 from 36 calls | 0.53 | **no support, weak test** |

False alarms on 300 fake data sets (each caller given another's calls): 19 and 12, where 15 are expected.

- **High-hoots go with loud calls from other bonobos.** 46% of utterances contain one when a loud call was heard, 6% otherwise; the same
  direction in all 3 groups, and in 16 of 19 callers with enough data (the other 3 were equal).
- **Grunts, yelps and peeps go with feeding** (57%, 56%, 49% of them, against 36% overall). **Whistles go with moving** (44% against 18%).
- Checks made afterwards (`bonobo_wild_checks.py`): keeping bonobos that call together in step, p 0.0007 for both; same caller on the
  same day, now +0.08 (p 0.0007), next +0.03 (p 0.017); without replies to other calls and holding those calls fixed, now +0.08 (p 0.0007).
- For "next", only one of 37 outcomes stands out alone (the caller stops moving on the ground), so no call can be said to announce something.

**Limits.** These are tendencies, not translations. The same observers probably labelled both the call and the situation. The file has no
sound measurements, so the zoo conflict result, which rests on pitch, was **not** retested: only call types could be compared, and only
three match. That call types go with situations is already in the literature; what is added is the test on an unseen group.

## Reproduce

    pip install -r requirements.txt
    git clone https://github.com/pratyushasharma/sw-combinatoriality
    git clone https://github.com/keruiduo/SupplMatBonobos
    mkdir out && python build_dataset.py sw-combinatoriality/data out && python run_frozen_tests.py out
    python bonobo_context_test.py SupplMatBonobos/dataset_raw.txt
    python bonobo_conflict_followup.py SupplMatBonobos/dataset_raw.txt
    curl -L -o final.xlsx https://ndownloader.figshare.com/files/47522603      # md5 ef6e16496372f78372423fac7078a4c7
    python bonobo_wild_test.py final.xlsx SupplMatBonobos/dataset_raw.txt       # add a seed number to run the false-alarm check
    python bonobo_wild_checks.py final.xlsx SupplMatBonobos/dataset_raw.txt a   # then b, c

The source data is not copied here. `frozen_tests/frozen_hashes.txt` records the scripts' hashes and the pass rule, written before scoring.
