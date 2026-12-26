# Fruit bats: does a call say what is happening, to whom, or what comes next?

Data: Prat, Taub, Pratt and Yovel 2017 (CC0, doi 10.6084/m9.figshare.c.3666502). 91,080 labelled recordings; about 31,000 name
both the caller and the bat addressed. 7,416 were sampled (at most 22 per caller x addressee x context). Fourteen bats were used for
searching and 12 were sealed. Claims were attacked, frozen, then scored **once** on the sealed bats (Holm correction for two tests).

**The trap:** context goes with the microphone. In group 16, feeding is mostly on microphone 8 and sleeping on microphone 5. Every
comparison is therefore made inside the same caller, room group and microphone, next to a control that hears only the background.

| Question | Search bats | Sealed bats | Result |
|---|---|---|---|
| What is happening: fights contain more calling than the same pair's other recordings | AUC 0.77 | AUC 0.71, p 0.0002; above 0.5 in 12 of 12 bats; background 0.65 | **holds** |
| What happens next: brighter calls are followed by the listener leaving ("general" context) | AUC 0.58 | AUC 0.55, p 0.0502; background 0.53 | **fails** |
| Who is addressed | 0.62, but background alone 0.63 | not run: rejected by the skeptic | **not supported** |

The fighting result is about the **amount** of calling by either bat, not a distinct fighting sound, and may be partly circular: a long
noisy squabble is more likely to be labelled a fight.

## Voice against background, sealed bats (descriptive, fixed in advance)

| Context | n | Voice | Background | Difference (95% interval) |
|---|---|---|---|---|
| feeding | 362 | 0.81 | 0.70 | +0.11 (+0.02 to +0.22) |
| threat | 191 | 0.65 | 0.63 | +0.02 (-0.05 to +0.09) |
| sleeping | 826 | 0.62 | 0.61 | +0.02 (-0.03 to +0.06) |
| fighting | 245 | 0.74 | 0.73 | +0.01 (-0.05 to +0.06) |
| mating protest | 287 | 0.75 | 0.76 | -0.01 (-0.08 to +0.04) |
| biting | 299 | 0.55 | 0.61 | -0.07 (-0.14 to -0.01) |
| kissing | 79 | 0.61 | 0.73 | -0.12 (-0.22 to -0.03) |
| grooming | 77 | 0.51 | 0.64 | -0.12 (-0.25 to +0.01) |

Seven of eight contexts are recognised no better from the voice than from the silence around it. **Feeding** is a lead only: one of eight
uncorrected comparisons, not predicted, and opposite to the search bats (0.65 voice, 0.69 background). No unseen bats remain to test it.

## Limits

- Features are simple summaries (spectrum shape, timing, pitch) with linear or boosted-tree models. A stronger model could find more.
- "Background" may contain echoes of the call or movement noise, so beating it is a strict test, and failing it is not proof of absence.
- The published 2016 study reports above-chance scores for context, addressee and outcome. This is not a replication of it: bats,
  features and splits differ, and the paper could only be checked through search summaries, so whether it controlled for microphone is unknown.

## Reproduce

    pip install -r requirements.txt
    python prepare.py fetch data && python extract.py data        # reads about 7,400 files out of the archives, about 5 minutes
    python prepare.py split data
    python frozen_tests/context_1_v2.py data/search.parquet data/sealed_bats.parquet
    python frozen_tests/outcome_1_v2.py data/search.parquet data/sealed_bats.parquet
    python sound_vs_room.py data/search.parquet data/sealed_bats.parquet
