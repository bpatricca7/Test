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

## What the ads claim

Only this: describe an idea or upload a photo, and Brickoodle turns it into a brick build.
They quote no price and no discount. Each carries "Brickoodle is not affiliated with or endorsed
by the LEGO Group." The brick lettering is an illustration, not a screenshot of the site.

## Rebuild

```
./build.sh                                              # no offer line
OFFER="40% off everything · today only" ./build.sh      # the same ads with an offer line
```

It needs LeoCAD with the LDraw library and xvfb, Python 3 with pillow and numpy, Node with
Playwright, and ffmpeg. `src/bricktype.py` holds the letter shapes; `src/reel.html` holds the
reel's timeline (`T`) and wording; the feed ads are `src/feed-*.html`.
