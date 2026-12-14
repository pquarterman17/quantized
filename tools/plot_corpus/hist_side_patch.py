"""Patch test: does the plot head record's byte 27 decide side by side vs overlaid? (F-889 / F-1064)

F-889 booked that a grouped, unstacked multi-column histogram is drawn side by side (clustered) or
overlaid and that head-record byte 27 separates the two ways the specimens were built, but could
not move the layout with one byte. This tool does: it takes saved specimens (``hist_side_w35.py``),
COPIES them, flips ONE byte of the head record in the packed file (a literal token is changed in
place; a zero-run token is split, which only lengthens that object's token stream), then has Origin
itself open each copy (``app.Load`` in an owned ``Origin.Application`` session, never
``ApplicationSI``) and export the page, so the picture says what the file says. Pure ratio test on
the PNGs: per bin, how many distinct bars stand side by side.

    uv run --no-project --with pywin32 --with numpy --with pillow python \\
        tools/plot_corpus/hist_side_patch.py [--src DIR] [--out DIR]

Nothing under ``test-data`` or this repo is touched (``variant_specimens.refuse_out``).
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from opju_unpack_diff import objects  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_SRC = Path.home() / "origin_specimens_w35" / "hist_layout"
DEFAULT_OUT = Path.home() / "origin_specimens_w60" / "hist_side_patch"
HIST = 0xDB
BYTE = 27


def _object_span(b: bytes, p: int) -> tuple[int, int, int]:
    """``(token start, clen, header length)`` of the packed object at ``p``."""
    q = p + 1
    clen = b[q] & 0x7F
    if b[q] & 0x80:
        clen |= b[q + 1] << 7
        q += 2
    else:
        q += 1
    return q, clen, q - p


def _tokens(b: bytes, p: int, clen: int) -> list[tuple[str, int, int, int]]:
    """``(kind, unpacked offset, length, file position)`` per token of the stream at ``p``."""
    out, end, pos = [], p + clen, 0
    while p < end:
        t, at = b[p], p
        p += 1
        if t & 0x80 and t & 0x40:
            n = (t & 0x3F) + 3
            out.append(("run", pos, n, at))
            p += 1
        elif t & 0x80:
            n = (t & 0x7F) + 3
            out.append(("zero", pos, n, at))
        else:
            n = t
            out.append(("lit", pos, n, at))
            p += t
        pos += n
    return out


def head_record(b: bytes) -> tuple[int, bytes]:
    """The first row-less histogram plot record (519 bytes, byte 76 = 219): the group head."""
    for p, o in objects(b):
        if len(o) == 519 and o[76] == HIST:
            return p, o
    raise ValueError("no histogram plot record")


def patch_byte(b: bytes, at: int, value: int) -> bytes:
    """``b`` with the unpacked byte ``at`` of the head record set to ``value`` (a literal in place,
    a zero run split in three; the object's ``clen`` is rewritten, so later bytes shift)."""
    p, rec = head_record(b)
    q, clen, hdr = _object_span(b, p)
    for kind, pos, n, fp in _tokens(b, q, clen):
        if not pos <= at < pos + n:
            continue
        if kind == "lit":
            out = bytearray(b)
            out[fp + 1 + (at - pos)] = value
            return bytes(out)
        if kind == "zero" and rec[at] == 0:
            new = bytearray()
            if at > pos:
                new += _zero_run(at - pos)
            new += bytes((1, value))
            if pos + n > at + 1:
                new += _zero_run(pos + n - at - 1)
            body = b[q:fp] + bytes(new) + b[fp + 1 : q + clen]
            if len(body) >= 0x4000:
                raise ValueError("object too long for a 2-byte length")
            head = bytes((0x80,)) + (
                bytes((len(body),))
                if len(body) < 0x80
                else bytes((0x80 | (len(body) & 0x7F), len(body) >> 7))
            )
            return b[:p] + head + body + b[q + clen :]
    raise ValueError(f"byte {at} sits in a token this tool does not split")


def _zero_run(n: int) -> bytes:
    """``n`` zeros as tokens: ``0x80 | (m - 3)`` is 3..130 zeros; fewer are literals."""
    out = bytearray()
    while n:
        m = min(n, 130)
        if m < 3:
            out += bytes((m,)) + bytes(m)
        else:
            out += bytes((0x80 | (m - 3),))
        n -= m
    return bytes(out)


def bars_per_bin(png: Path) -> dict[str, Any]:
    """Clustered or overlaid, from the PNG: the widest bar-coloured run along the baseline row and
    the number of distinct bar colours that touch it (overlaid bars share every column)."""
    import numpy as np
    from PIL import Image

    im = np.asarray(Image.open(png).convert("RGB")).astype(int)
    sat = im.max(axis=2) - im.min(axis=2)
    colored = sat > 40
    rows = np.where(colored.sum(axis=1) > 0)[0]
    base = int(rows.max()) - 2 if rows.size else 0
    line = colored[base]
    runs, cur = [], 0
    for v in line:
        if v:
            cur += 1
        elif cur:
            runs.append(cur)
            cur = 0
    if cur:
        runs.append(cur)
    return {"baseline_row": base, "runs": len(runs), "run_widths": runs[:40]}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--src", type=Path, default=DEFAULT_SRC)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    # name -> (source specimen, byte value to write or None for the untouched control)
    cases: dict[str, tuple[str, int | None]] = {
        "tpl_ctl": ("tpl", None),
        "tpl_b27_1": ("tpl", 1),
        "plotxy_group_ctl": ("plotxy_group", None),
        "plotxy_group_b27_0": ("plotxy_group", 0),
        "plotxy_ungroup_ctl": ("plotxy_ungroup", None),
    }
    rows: dict[str, Any] = {}
    with OriginSession(args.out / "origin.pid") as s:
        for name, (src, value) in cases.items():
            raw = (args.src / f"{src}.opju").read_bytes()
            dst = args.out / f"{name}.opju"
            before = head_record(raw)[1][BYTE]
            dst.write_bytes(raw if value is None else patch_byte(raw, BYTE, value))
            after = head_record(dst.read_bytes())[1]
            row: dict[str, Any] = {
                "byte27_before": before,
                "byte27_file": after[BYTE],
                "role": hex(after[6]),
            }
            with s.deadline(180):
                row["loaded"] = bool(s.app.Load(str(dst.resolve())))
                if row["loaded"]:
                    page = s.lts('"%H"')
                    s.lt(f"win -a {page}; page.active = 1;")
                    s.lt(
                        f'expGraph type:=png path:="{str(args.out).replace(chr(92), "/")}" '
                        f'filename:="{name}" overwrite:=replace tr1.unit:=2 tr1.width:=800;'
                    )
                    row["png"] = (args.out / f"{name}.png").exists()
                    if row["png"]:
                        row.update(bars_per_bin(args.out / f"{name}.png"))
            rows[name] = row
            print(name, row, flush=True)
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    shutil.copy(args.out / "readback.json", args.out / "readback_last.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
