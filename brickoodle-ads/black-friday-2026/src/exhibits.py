"""The three "1 of 1" exhibits for the museum ad: brick pictures of a dog, a
house and a pickup, each two studs deep, to stand on the same plinth."""
import bricktype as bt

TAN, DKORANGE, NOUGAT, DKRED, LGREY, DGREY, LTBLUE = 19, 484, 84, 320, 71, 72, 212

DOG = dict(
    palette={"T": TAN, "N": DKORANGE, "K": bt.BLACK, "R": bt.RED, "W": bt.WHITE},
    grid=[
        "...............NN.......",
        "...............NNN......",
        "..W............NTTTTT...",
        "..TT...........TTTTKTT..",
        "...TT..........TTTTTTTTK",
        "...TT..........TTTTTTTT.",
        "....TT.........TTTTTWW..",
        "....TTTTTTTTTTTRRRR.....",
        "....TTTTTTTTTTTTTTT.....",
        "....TTTTTTTTTTTTTTT.....",
        "....TTTTTTTTTTTTTTT.....",
        "....TTTWWWWWWWWTTTT.....",
        "....TT.TT....TT.TT......",
        "....TT.TT....TT.TT......",
        "....WW.WW....WW.WW......",
    ])

HOUSE = dict(
    palette={"R": bt.RED, "D": DGREY, "W": bt.WHITE, "Y": bt.YELLOW, "B": bt.BLUE, "G": bt.GREEN, "P": LGREY},
    grid=[
        ".........RR....DD...",
        ".......RRRRRR..DD...",
        ".....RRRRRRRRRRDD...",
        "...RRRRRRRRRRRRRR...",
        ".RRRRRRRRRRRRRRRRRR.",
        "RRRRRRRRRRRRRRRRRRRR",
        ".WWWWWWWWWWWWWWWWWW.",
        ".WWWWWWWWWWWWWWWWWW.",
        ".WWYYYWWWWWWWWYYYWW.",
        ".WWYYYWWWWWWWWYYYWW.",
        ".WWWWWWWWBBWWWWWWWW.",
        ".WWWWWWWWBBWWWWWWWW.",
        ".WWWWWWWWBBWWWWWWWW.",
        ".WWWWWWWWBBWWWWWWWW.",
        "GGGGGGGGGPPGGGGGGGGG",
    ])

TRUCK = dict(
    palette={"A": bt.AZURE, "L": LTBLUE, "K": bt.BLACK, "S": LGREY, "Y": bt.YELLOW, "W": bt.WHITE, "R": bt.RED},
    grid=[
        ".........WWWWWWWW.......",
        ".........ALLLALLLA......",
        ".........ALLLALLLAA.....",
        "AAAAAAAAAAAAAAAAAAAAAAA.",
        "AAAAAAAAAAAAAAAAAAAAAAAY",
        "RAAAAAAAAAAAAAAAAAAAAAAA",
        "SAAKKKKAAAAAAAAAKKKKAASS",
        "..KKKKKK.......KKKKKK...",
        "..KKSSKK.......KKSSKK...",
        "...KKKK.........KKKK....",
    ])

# the crate that hides the exhibit until the lights come on: 26 x 17, with a question mark
_Q = ["..XXXX..", ".XXXXXX.", "XXX..XXX", "XX....XX", ".....XXX", "....XXX.", "...XXX..", "...XX...", "...XX...",
      "........", "...XX...", "...XX..."]
_rows = []
for r in range(17):
    if r in (0, 16):
        _rows.append("K" * 26)
        continue
    row = ["K"] + ["D"] * 24 + ["K"]
    if 2 <= r < 2 + len(_Q):
        for i, ch in enumerate(_Q[r - 2]):
            if ch == "X":
                row[9 + i] = "Y"
    _rows.append("".join(row))
CRATE = dict(palette={"K": bt.BLACK, "D": DGREY, "Y": bt.YELLOW}, grid=_rows)

ALL = {"dog": DOG, "house": HOUSE, "truck": TRUCK, "crate": CRATE}
PLINTH = 30          # studs wide


def bricks(name):
    """The exhibit's bricks, centred on the plinth, bottom row first."""
    ex = ALL[name]
    out, width = bt.relief(ex["grid"], ex["palette"])
    for b in out:
        b.x += (PLINTH - width) / 2
    return out
