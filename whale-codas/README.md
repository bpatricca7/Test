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

This may be a signal of how upset the caller is rather than a "word" for conflict.

## Reproduce

    pip install -r requirements.txt
    git clone https://github.com/pratyushasharma/sw-combinatoriality
    git clone https://github.com/keruiduo/SupplMatBonobos
    mkdir out && python build_dataset.py sw-combinatoriality/data out && python run_frozen_tests.py out
    python bonobo_context_test.py SupplMatBonobos/dataset_raw.txt
    python bonobo_conflict_followup.py SupplMatBonobos/dataset_raw.txt

The source data is not copied here. `frozen_tests/frozen_hashes.txt` records the scripts' hashes and the pass rule, written before scoring.
