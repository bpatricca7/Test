# Brick Friday: Black Friday 2026 Instagram ads for brickoodle.com

**The idea:** Black Friday is two letters away from being fun. Take the L and the A out of
BLACK, build an R and an I, and it's **BRICK FRIDAY**. The lettering is built from ordinary
2×N bricks (real LDraw parts, rendered with LeoCAD).

| File in `out/` | What it is |
|---|---|
| `brick-friday-reel.mp4` | Reel, 1080 × 1920, 14.3 s, with sound |
| `brick-friday-reel-cover.jpg` | Reel cover (its first frame) |
| `brick-friday-1-two-letters.png` | Feed ad, 1080 × 1350: "We fixed Black Friday." |
| `brick-friday-2-cant-sell-out.png` | Feed ad, 1080 × 1350: "The one set that can't sell out." |
| `brick-friday-3-receipt.png` | Feed ad, 1080 × 1350: "Read the last line." |
| `brick-friday-story.png` | Story still, 1080 × 1920 |
| `brick-friday-reel-2-rarest-set.mp4` | Second reel, 1080 × 1920, 26 s: "The rarest brick set in the world" |
| `brick-friday-reel-2-cover.jpg` | Its cover (first frame) |
| `brick-friday-4-rarest-set.png` | Feed ad, 1080 × 1350: "The rarest brick set in the world is a dog named Biscuit." |
| `brick-friday-reel-3-speedrun.mp4` | Third reel, 1080 × 1920, 17 s: "Black Friday any%" |
| `brick-friday-reel-3-cover.jpg` | Its cover (first frame) |
| `brick-friday-5-speedrun.png` | Feed ad, 1080 × 1350: "Black Friday any%, 0:08.40, new record" |
| `brick-friday-reel-4-choose-your-build.mp4` | Fourth reel, 1080 × 1920, 13 s: a character-select screen |
| `brick-friday-reel-4-cover.jpg` | Its cover (first frame) |

Captions and posting notes are in [CAPTIONS.md](CAPTIONS.md).

## The reel, second by second

| Time | On screen |
|---|---|
| 0.0 | "Black Friday is 2 letters away from being fun." over BLACK FRIDAY in black bricks |
| 1.4 | The L and the A rattle, then get knocked out |
| 2.3 | A red R and a yellow I go up brick by brick |
| 4.0 | "There. Fixed it." |
| 5.0 | Every letter turns to colour, then the background goes black |
| 6.3 | "Don't buy a set today. Invent one." |
| 8.3 | A prompt box types "my dog, as a brick set", "the house we grew up in", "grandpa's '72 pickup" |
| 9.3 | "Brickoodle turns it into a real brick build." |
| 12.3 | End card: "Happy BRICK FRIDAY", brickoodle.com |

## Reel 2: "The rarest brick set in the world"

A museum, a spotlight, a brick crate with a question mark on a plinth, and a narrator who takes
it all very seriously. The crate lifts: it's a dog named Biscuit.

| Line | On screen |
|---|---|
| "This is the rarest brick set in the world." | The crate under a spotlight; wall label "Lot No. 000001, Edition 1 of 1" |
| "There is only one. It has never been in a store." | The label adds "Never sold in stores." |
| "It's a dog. His name is Biscuit." | The crate lifts, lights up; the label becomes "Biscuit, 2026. Designed by his human." |
| "His human typed three words, added a photo, and Brickoodle turned him into a real brick build." | A prompt types "my dog, Biscuit", a photo chip pops in, the dog goes up brick by brick |
| "So this Black Friday, skip the set everybody has." | A shelf of identical grey "SAME SET, 1 of 1,000,000" boxes, stamped SOLD OUT |
| "Make the one nobody does." | Three exhibits: Biscuit, The House on Maple Street, Grandpa's '72 |
| "brickoodle.com. Happy Brick Friday." | End card: "Make your 1 of 1." over BRICK FRIDAY |

**Narration.** The lines above were recorded with ElevenLabs (voice "Oliver - Warm British
Narrator", model `eleven_v4`), but the recording is not in the video yet: the session that made
this could not download from ElevenLabs' file host. The reel currently plays with captions, sound
effects and a light beat. To add the voice, save the recording as `build/vo/vo.wav` (44.1 kHz,
16-bit), put each line's start and end time in `build/vo/vo.js` as
`window.VO = { lines: [[start, end], ...] }` (nine lines, in the order of `LINES` in
`src/reel2.html`), and run `./build.sh`: the cuts follow the voice and the music drops under it.

## Reel 3: "Black Friday any%"

A speedrun. The Gable House from this repo (`gable-house-lego`, a real 501-piece model) goes up
in true 3D, part by part in the order its instruction booklet places them, while the camera
circles it. A timer runs, the brick count climbs, and six splits tick off (The lot, Walls,
Porch, Gable, Roof, Garden & trees: the booklet's own sections and steps).

| Time | On screen |
|---|---|
| 0.0 | "Speedrunning Black Friday" over an empty baseplate; header "BLACK FRIDAY ANY%, category: the perfect gift" |
| 1.0 | "GO!" The timer starts and the house goes up |
| 9.4 | The timer stops at 0:08.40: "New record. Gift acquired. No line." Brick confetti |
| 11.3 | "✔ No line  ✔ No parking lot  ✔ Nobody else has one" |
| 13.9 | "Your run starts with a photo." brickoodle.com |

The header says "Timelapse of a real 501-piece brick model" throughout, and the end card says
the timelapse is sped up. `src/flatten.py` turns the kit's `.mpd` into build order and
`src/make_run.py` renders the 283 frames (about 15 minutes).

## Reel 4: "Choose your build"

A character-select screen. The cursor moves over four tiles, each with its stats: Biscuit
(loyalty MAX, in stores NEVER), The old house (memories MAX, mortgage NONE), Grandpa's '72
(nostalgia MAX, mileage 0 MI) and a crate with a question mark, "Your idea" (rarity 1 OF 1,
designed by YOU). Player 1 picks the crate: "It can be anything." A prompt types "my dog, as a
brick set" and the crate becomes the dog. End card: "Press start", brickoodle.com.

**Not app footage.** None of these ads shows the Brickoodle site itself: the session that made
them could not reach it. Reel 3 is the closest thing, a real model built in its real order.

## What the ads claim

Only this: describe an idea or upload a photo, and Brickoodle turns it into a brick build.
They quote no price and no discount. Each carries "Brickoodle is not affiliated with or endorsed
by the LEGO Group." The brick lettering and the exhibits in reel 2 (dog, house, pickup) are illustrations built for
the ads, not screenshots or output of the site.

## Rebuild

```
./build.sh                                              # no offer line
OFFER="40% off everything · today only" ./build.sh      # the same ads with an offer line
```

It needs LeoCAD with the LDraw library and xvfb, Python 3 with pillow and numpy, Node with
Playwright, and ffmpeg. `src/bricktype.py` holds the letter shapes; `src/reel.html` holds the
first reel's timeline (`T`) and wording; `src/reel2.html` holds the second reel's lines (`LINES`),
and `src/exhibits.py` its brick pictures; `src/reel3.html` and `src/make_run.py` make the third, `src/reel4.html` the fourth;
the feed ads are `src/feed-*.html`.
