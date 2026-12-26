# Bonobos: does the conflict call mean "fight", or "I'm upset"?

Data: Bonobo Voice (Zenodo 24280589, CC BY 4.0), 2,344 calls from 35 bonobos in three zoos. The model learned from the 10 bonobos used in
the earlier work (`../whale-codas`, section 2) and was tested **once** on the other **25**, including a whole zoo it had never met. Four
questions were searched on the 10 known animals only, attacked by a skeptic, and frozen with their pass rules (`frozen_tests/`).
Scores compare a bonobo with itself: AUC 0.5 is guessing, 1 is perfect.

## Results on the 25 new bonobos

| Question | Result | p | |
|---|---|---|---|
| Do fight calls sound different from everyday calls? | AUC **0.78**, above 0.5 in 15 of 18 animals | 0.0002 | **holds** |
| ... from pitch alone | 0.79 | 0.0002 | holds |
| ... comparing only equally loud calls (within 3 dB) | 0.69 | 0.002 | holds, smaller |
| Do **tantrum** calls set off the "fight" score? | AUC **0.98**, 4 of 4 youngsters (12 recordings) | 0.0002 | **yes** |
| ... comparing only equally loud calls | 0.96 | 0.0005 | yes |
| Can the score tell fights from tantrums? | 0.42 (90% interval 0.14 to 0.66) | 0.55 | no |

A tantrum is a very upset bonobo that is not in a fight, and it sets the signal off at least as strongly as a fight does. **So the signal is best read
as "very upset", not as a word for fighting.** The dataset authors' own pitch values, with no model, agree (`cross_check.py`): 0.81 for
fights, 0.99 for tantrums, 0.49 between the two; leaving out the 4-year-old who made most of the tantrum calls gives 0.81, 0.98 and 0.57.

- **Loudness alone does as well as the voice model (0.80 against 0.78).** Upset calls are higher *and* louder. Pitch adds something at equal
  loudness, but loudness also depends on distance and recorder settings, which the files do not give.
- **Victims are clearer than attackers.** At equal loudness: victims 0.75 (p 0.005), attackers 0.62 (p 0.09, not shown).

## Do other animals share it? Undecided

The bonobo-trained score was applied to 9,151 calls of pigs, wild boar, goats, sheep, cows, horses and Przewalski's horses (Zenodo 8252482, 14636641).
Bad situations scored above good ones with mean AUC 0.60 (6 of 7 species), p 0.059, so it did **not** pass. Call **length** alone did better
(0.65): upset animals tend to make longer calls, and nothing specific to bonobos was needed. Pitch could not be compared, because the
simple pitch tracker fails on most of these species.

## Not worth testing

Nothing beat loudness or recording level in the 10 known bonobos for these two, so they were not run on the new animals:
who is the victim and who the attacker (0.75 against 0.66 for loudness), and everyday contexts such as foraging or contact (0.65 against 0.61).

## Limits

- **There is no background control.** Every clip is digital silence outside the call, so the `N_` columns are empty and any "background"
  number printed by the scripts is meaningless. The fruit bat work showed how much the room can matter.
- The tantrum result rests on 4 youngsters. A fight-specific part on top of "upset" cannot be ruled out with so few.
- People who saw the scene labelled the calls. The difference may be mostly one of call type (more screams).
- **Prior work** (known from search extracts only): bonobo calls were already reported to be harsher in conflicts and in victims (Fournier et al.
  2025, whose recordings may overlap with these), and chimpanzee tantrum screams were already described as hard to tell from victim
  screams. What was not found elsewhere is the test on unseen bonobos and the tantrum comparison in bonobos.

## Reproduce

    pip install -r requirements.txt && mkdir data
    # download BonoboVoice1.0.0.zip (Zenodo 24280589); "Soundwel Dataset - Audio and Spectrograms.zip" and SoundwelDatasetKey.xlsx (8252482); SoundsDatabase.zip (14636641)
    python extract.py bonobo BonoboVoice1.0.0.zip data
    python extract.py pig pigs.zip data && python extract.py ungulate SoundsDatabase.zip data && python label_other_species.py data SoundwelDatasetKey.xlsx
    python frozen_tests/fight_v2.py data/search.parquet data/sealed.parquet
    python frozen_tests/species_v2.py data/search.parquet data/other_species.parquet
    python cross_check.py BonoboVoice1.0.0.zip
