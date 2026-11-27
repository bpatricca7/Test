"""Brick-built lettering for the Brick Friday ads.

Each glyph is a 6-stud-wide, 9-brick-tall pixel letter, two studs deep, made of
ordinary 2xN bricks (LDraw parts), standing on a strip of plates.  A "state" is
a list of bricks with colours; write_ldr() saves it and render() draws it with
LeoCAD from a fixed camera, so every frame of an animation lines up.
"""
import math
import os
import re
import subprocess

LDRAW = "/usr/share/ldraw"


def deep_black_library(path):
    """A copy of the LDraw library (by links) with a deeper black, so black
    bricks read as black on a light background."""
    os.makedirs(path, exist_ok=True)
    for name in os.listdir("/usr/share/ldraw"):
        link = os.path.join(path, name)
        if name != "LDConfig.ldr" and not os.path.lexists(link):
            os.symlink(os.path.join("/usr/share/ldraw", name), link)
    with open("/usr/share/ldraw/LDConfig.ldr") as fh:
        lines = [re.sub(r"VALUE #\w+\s+EDGE #\w+", "VALUE #17191C   EDGE #7A7F85", ln)
                 if re.search(r"CODE\s+0\s", ln) else ln for ln in fh]
    with open(os.path.join(path, "LDConfig.ldr"), "w") as fh:
        fh.writelines(lines)
    global LDRAW
    LDRAW = path
    return path
ROWS, COLS = 9, 6

FONT = {
    "B": ["XXXXX.", "XXXXXX", "XX..XX", "XX..XX", "XXXXX.", "XX..XX", "XX..XX", "XXXXXX", "XXXXX."],
    "L": ["XX....", "XX....", "XX....", "XX....", "XX....", "XX....", "XX....", "XXXXXX", "XXXXXX"],
    "A": [".XXXX.", "XXXXXX", "XX..XX", "XX..XX", "XXXXXX", "XXXXXX", "XX..XX", "XX..XX", "XX..XX"],
    "C": [".XXXXX", "XXXXXX", "XX....", "XX....", "XX....", "XX....", "XX....", "XXXXXX", ".XXXXX"],
    "K": ["XX..XX", "XX..XX", "XX.XX.", "XXXX..", "XXX...", "XXXX..", "XX.XX.", "XX..XX", "XX..XX"],
    "R": ["XXXXX.", "XXXXXX", "XX..XX", "XX..XX", "XXXXX.", "XXXX..", "XX.XX.", "XX..XX", "XX..XX"],
    "I": ["XXXXXX", "XXXXXX", "..XX..", "..XX..", "..XX..", "..XX..", "..XX..", "XXXXXX", "XXXXXX"],
    "F": ["XXXXXX", "XXXXXX", "XX....", "XX....", "XXXXX.", "XXXXX.", "XX....", "XX....", "XX...."],
    "D": ["XXXXX.", "XXXXXX", "XX..XX", "XX..XX", "XX..XX", "XX..XX", "XX..XX", "XXXXXX", "XXXXX."],
    "Y": ["XX..XX", "XX..XX", "XX..XX", ".XXXX.", ".XXXX.", "..XX..", "..XX..", "..XX..", "..XX.."],
    # "?" : the T row is a clear brick, so the hook really stands on its dot
    "?": [".XXXX.", "XXXXXX", "XX..XX", "....XX", "...XX.", "..XX..", "..XX..", "..TT..", "..XX.."],
}

# brick length in studs -> (LDraw part, rotate 90 degrees?)
BRICK = {1: ("3004.dat", True), 2: ("3003.dat", False), 3: ("3002.dat", False),
         4: ("3001.dat", False), 6: ("2456.dat", False), 8: ("3007.dat", False)}
PLATE = {16: "3027.dat", 12: "3028.dat", 10: "3033.dat", 8: "3036.dat"}   # 6 x N plates

BLACK, WHITE, CLEAR = 0, 15, 47
RED, YELLOW, BLUE, GREEN, ORANGE, AZURE, LIME, PINK = 4, 14, 1, 10, 25, 322, 27, 29


def split(n, row):
    """Cut a run of n studs into brick lengths, with the seams staggered row to row."""
    odd = row % 2
    return {1: [1], 2: [2], 3: [3],
            4: [[4], [2, 2]][odd],
            5: [[3, 2], [2, 3]][odd],
            6: [[4, 2], [2, 4]][odd]}[n]


class Brick:
    def __init__(self, x, row, n, colour, letter, clear=False, rows=ROWS):
        self.x, self.row, self.n = x, row, n          # x: left stud of the brick, in studs
        self.colour, self.letter, self.clear = colour, letter, clear
        self.rows = rows                              # height of the whole model, in bricks

    @property
    def cx(self):
        return self.x + self.n / 2

    def line(self, colour=None):
        dat, rot = BRICK[self.n]
        c = CLEAR if self.clear else (self.colour if colour is None else colour)
        m = "0 0 1 0 1 0 -1 0 0" if rot else "1 0 0 0 1 0 0 0 1"
        return f"1 {c} {self.cx * 20:g} {-(self.rows - self.row) * 24} 0 {m} {dat}"


def word(text, colours=None, gap=1):
    """Bricks for a word.  colours: one LDraw colour per letter (default black).
    Returns (bricks, width in studs); bricks are ordered letter by letter, bottom row first."""
    bricks, x0 = [], 0
    for i, ch in enumerate(text):
        col = BLACK if colours is None else colours[i]
        for row in range(ROWS - 1, -1, -1):
            cells = FONT[ch][row]
            c = 0
            while c < COLS:
                if cells[c] == ".":
                    c += 1
                    continue
                kind, start = cells[c], c
                while c < COLS and cells[c] == kind:
                    c += 1
                x = x0 + start
                for n in split(c - start, row):
                    bricks.append(Brick(x, row, n, col, i, clear=(kind == "T")))
                    x += n
        x0 += COLS + gap
    return bricks, x0 - gap


def split_run(n, row):
    """Like split(), for a run of any length."""
    if n <= 6:
        return split(n, row)
    out = [2] if row % 2 else []
    n -= sum(out)
    while n > 6:
        out.append(4)
        n -= 4
    return out + split(n, row)


def relief(grid, palette):
    """A brick picture: grid is rows of one-letter colour keys ('.' = empty),
    top row first; each cell is one stud wide and one brick tall, two studs deep.
    Returns (bricks, width in studs), bottom row first."""
    rows, width = len(grid), max(len(r) for r in grid)
    bricks = []
    for row in range(rows - 1, -1, -1):
        cells = grid[row].ljust(width, ".")
        c = 0
        while c < width:
            if cells[c] == ".":
                c += 1
                continue
            kind, start = cells[c], c
            while c < width and cells[c] == kind:
                c += 1
            x = start
            for n in split_run(c - start, row):
                bricks.append(Brick(x, row, n, palette[kind], 0, rows=rows))
                x += n
    return bricks, width


def plinth_lines(width, courses=5, colour=WHITE, x0=0):
    """A display plinth under the ground line: 'width' studs wide, 6 deep."""
    out = []
    for c in range(courses):
        for z in (-40, 0, 40):
            x, odd = x0, (c + (z // 40)) % 2
            sizes = ([2] if odd else []) + [4] * ((width - (2 if odd else 0)) // 4)
            if sum(sizes) < width:
                sizes.append(width - sum(sizes))
            for n in sizes:
                dat, rot = BRICK[n]
                out.append(f"1 {colour} {(x + n / 2) * 20:g} {c * 24} {z} 1 0 0 0 1 0 0 0 1 {dat}")
                x += n
    return out


def camera_at(tx, ty, lat=13, lon=14, dist=5200):
    """Camera aimed at the point (tx, ty, 0), in LDraw units."""
    la, lo = math.radians(lat), math.radians(lon)
    pos = (tx + dist * math.sin(lo) * math.cos(la), ty - dist * math.sin(la),
           -dist * math.cos(lo) * math.cos(la))
    return [f"{v:.2f}" for v in (*pos, tx, ty, 0, 0, -1, 0)]


def base_lines(width, colour, margin=1):
    """A strip of 6-deep plates under a word 'width' studs wide."""
    total = width + 2 * margin
    best = None                       # fewest plates whose lengths add up to just over total
    stack = [[]]
    while stack:
        sizes = stack.pop()
        if sum(sizes) >= total:
            key = (sum(sizes), len(sizes))
            if best is None or key < best[0]:
                best = (key, sizes)
            continue
        for n in (16, 12, 10, 8):
            if not sizes or n <= sizes[-1]:
                stack.append(sizes + [n])
    sizes = best[1]
    x = -margin - (sum(sizes) - total) / 2
    out = []
    for n in sizes:
        out.append(f"1 {colour} {(x + n / 2) * 20:g} 0 0 1 0 0 0 1 0 0 0 1 {PLATE[n]}")
        x += n
    return out


def write_ldr(path, lines):
    with open(path, "w") as fh:
        fh.write("0 Brick Friday lettering\n" + "\n".join(lines) + "\n")


def camera(width, lat=13, lon=14, dist=5200, height=ROWS * 24):
    """Camera aimed at the middle of a word 'width' studs wide (LDraw coordinates)."""
    tx, ty = width * 10, -height / 2 + 6
    la, lo = math.radians(lat), math.radians(lon)
    pos = (tx + dist * math.sin(lo) * math.cos(la), ty - dist * math.sin(la),
           -dist * math.cos(lo) * math.cos(la))
    return [f"{v:.2f}" for v in (*pos, tx, ty, 0, 0, -1, 0)]


def render(ldr, png, cam, w=2400, h=900, fov=4.5, stud=5):
    cmd = ["xvfb-run", "-a", "-s", "-screen 0 2600x2000x24", "leocad", "-l", LDRAW, ldr,
           "-i", png, "-w", str(w), "-h", str(h), "--camera-position-ldraw", *cam,
           "--fov", str(fov), "--zplanes", "100", "20000", "--aa-samples", "8",
           "--line-width", "2", "-ss", str(stud), "--shading", "default"]
    for _ in range(3):
        r = subprocess.run(cmd, capture_output=True, text=True)
        if os.path.exists(png) and "Saved" in r.stdout + r.stderr:
            return png
    raise RuntimeError("leocad failed\n" + r.stdout + r.stderr)
