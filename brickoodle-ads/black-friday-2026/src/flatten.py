"""Flatten an LDraw .mpd into one list of parts, in the order the instructions
place them: the main model's steps in order, with each submodel's own steps
inserted where the main model first uses it."""
import numpy as np


def read_mpd(path):
    files, name = {}, None
    for ln in open(path):
        f = ln.split()
        if not f:
            continue
        if f[0] == "0" and len(f) > 2 and f[1] == "FILE":
            name = " ".join(f[2:]).lower()
            files[name] = []
        elif name:
            files[name].append(f)
    return files


def flatten(path):
    """Returns [(colour, pos(3), rot(3x3), dat, group, step)], where group is the
    submodel the part belongs to ("" for the main model) and step counts that
    group's steps from 0."""
    files = read_mpd(path)
    main = next(iter(files))
    out = []

    def walk(name, pos, rot, colour, group):
        step = 0
        for f in files[name]:
            if f[0] == "0" and len(f) > 1 and f[1] == "STEP":
                step += 1
            if f[0] != "1":
                continue
            c = int(f[1])
            p = np.array([float(v) for v in f[2:5]])
            m = np.array([float(v) for v in f[5:14]]).reshape(3, 3)
            ref = " ".join(f[14:]).lower()
            c = colour if c == 16 else c
            P, M = pos + rot @ p, rot @ m
            if ref in files:
                walk(ref, P, M, c, ref if not group else group)
            else:
                out.append((c, P, M, ref, group, step))

    walk(main, np.zeros(3), np.eye(3), 16, "")
    return out


def line(part):
    c, p, m, dat = part[:4]
    nums = " ".join(f"{v:g}" for v in list(np.round(p, 3)) + list(np.round(m.flatten(), 5)))
    return f"1 {c} {nums} {dat}"


if __name__ == "__main__":
    import sys
    parts = flatten(sys.argv[1])
    print(len(parts), "parts")
    P = np.array([p[1] for p in parts])
    print("min", P.min(axis=0), "max", P.max(axis=0))
    last, n = None, 0
    for i, p in enumerate(parts):
        key = (p[4], p[5])
        if key != last:
            print(f"{i:4d}  {p[4] or 'main':10s} step {p[5]:2d}  first part {p[3]}")
            last = key
