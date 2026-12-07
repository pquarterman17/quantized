"""Unpack every packed object of two ``.opju`` files and list what differs (pure reader).

``.opju`` objects are ``80 <clen: LEB128> <tokens>`` streams (``opju_blocks.rle_expand``); one
changed byte shifts everything after it in the packed bytes, so a raw diff shows only lengths
(plan "Running a lane wave"). This unpacks each file's objects with the importer's own unpacker,
drops the objects a SECOND save of the control also changed (save noise), and pairs the rest by
length and nearest content to print the offsets of the unpacked bytes that moved.

    uv run python tools/plot_corpus/opju_unpack_diff.py ctl.opju [--noise ctl2.opju] v1.opju ...
"""

from __future__ import annotations

import argparse
from collections import Counter
from pathlib import Path

from quantized.io.origin_project.opju_blocks import rle_expand

MIN_LEN = 16


def objects(b: bytes) -> list[tuple[int, bytes]]:
    """Every ``80 <clen> <tokens>`` object that expands exactly, left to right, not overlapping."""
    out: list[tuple[int, bytes]] = []
    p, n = 0, len(b)
    while p < n - 3:
        if b[p] != 0x80:
            p += 1
            continue
        q = p + 1
        clen = b[q] & 0x7F
        if b[q] & 0x80:
            if q + 1 >= n:
                break
            clen |= b[q + 1] << 7
            q += 2
        else:
            q += 1
        got = rle_expand(b, q, clen) if 8 <= clen <= 4000 else None
        if got is not None and len(got) >= MIN_LEN:
            out.append((p, got))
            p = q + clen
        else:
            p += 1
    return out


def moved(a: bytes, c: bytes) -> list[tuple[int, int, int]]:
    return [(i, a[i], c[i]) for i in range(min(len(a), len(c))) if a[i] != c[i]]


def diff(base: list[tuple[int, bytes]], other: list[tuple[int, bytes]], noise: Counter[bytes]):
    cb = Counter(o for _p, o in base)
    co = Counter(o for _p, o in other)
    gone = [(p, o) for p, o in base if cb[o] > co[o] and noise[o] <= 0]
    new = [(p, o) for p, o in other if co[o] > cb[o] and noise[o] <= 0]
    return gone, new


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("control", type=Path)
    ap.add_argument("variants", nargs="+", type=Path)
    ap.add_argument("--noise", type=Path, help="a second save of the control")
    ap.add_argument("--max", type=int, default=12)
    args = ap.parse_args(argv)
    base = objects(args.control.read_bytes())
    noise: Counter[bytes] = Counter()
    if args.noise:
        nz = objects(args.noise.read_bytes())
        gone, new = diff(base, nz, Counter())
        noise = Counter(o for _p, o in gone + new)
        print(f"noise: {len(gone)} objects of the control changed by a re-save")
    print(f"{args.control.name}: {len(base)} objects")
    for v in args.variants:
        other = objects(v.read_bytes())
        gone, new = diff(base, other, noise)
        print(
            f"== {v.name}: {len(other)} objects; control-only {len(gone)}, variant-only {len(new)}"
        )
        used: set[int] = set()
        for p, o in new[: args.max]:
            best = None
            for j, (_gp, g) in enumerate(gone):
                if j in used or len(g) != len(o):
                    continue
                d = moved(g, o)
                if best is None or len(d) < len(best[1]):
                    best = (j, d, g)
            if best is None:
                print(f"   new object at {p}, {len(o)} bytes, no same-length partner")
                continue
            used.add(best[0])
            gp = gone[best[0]][0]
            print(
                f"   {len(o)} bytes (control at {gp}, variant at {p}): "
                + ", ".join(f"[{i}] {a:#04x}->{c:#04x}" for i, a, c in best[1][:24])
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
