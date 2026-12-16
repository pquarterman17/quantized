"""Byte-flip oracle for the box "connect data points" bit; data-label census (F-1230, F-1152).

``flip``: takes a COPY of ``Degree of impact ...opju`` (``zihaonian_MCM``), sets or clears bit 0x04
of the connect flags byte of the head plot's ``_HISTOGRAM`` stream of chosen pages (the byte is a
literal of the token stream, so no length moves), loads each copy in an owned
``Origin.Application``, reads ``BoxChart/ConnectLine/ShowDataLine`` of every plot back and
exports the page, so the picture
says what the bit draws. Result on 2026-12-16: setting it on Graph124 / Graph2 turns the read-back
to 1, clearing it on Graph125 / Graph1 to 0, only the HEAD plot counts, and Graph125's lines vanish.

``labels``: for projects whose curve records carry byte 372 bit 0x10 (F-1152), compares the number
of records with it against the number of plots whose ``get %C -q`` is 1.

    uv run --no-project --with pywin32 python tools/plot_corpus/box_connect_w63.py flip \\
        --corpus "<Degree of impact ...opju>" --out DIR
    uv run --no-project --with pywin32 python tools/plot_corpus/box_connect_w63.py labels \\
        --corpus <a.opju> [<b.opju> ...] --out DIR

Nothing under ``test-data`` or the repo is written (``variant_specimens.refuse_out``).
"""

from __future__ import annotations

import argparse
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from opju_unpack_diff import objects  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import TOOLS_C, refuse_out  # noqa: E402

_STREAM = re.compile(rb"\x0a([\x80-\xff][\x00-\x7f]|[\x00-\x7f])\x01\x58\x80\x09\x98", re.DOTALL)
PAGES: dict[str, list[int]] = {  # plot indices (file order) of each page of the Degree file
    "Graph1": [0, 1, 2],
    "Graph2": [3, 4, 5],
    "Graph124": [12, 13, 14, 15],
    "Graph125": [16, 17, 18, 19],
}
CASES = (  # name, pages, set the bit, which plots of the page (None = all)
    ("ctl", (), True, None),
    ("g124_set", ("Graph124",), True, None),
    ("g124_set_first", ("Graph124",), True, [0]),
    ("g124_set_last", ("Graph124",), True, [3]),
    ("g125_clr", ("Graph125",), False, None),
    ("g2_set", ("Graph2",), True, None),
    ("g1_clr", ("Graph1",), False, None),
)


def flag_position(b: bytes, name_at: int) -> int:
    """Raw file offset of the flags byte of the ``_HISTOGRAM`` object starting at ``name_at``."""
    m = _STREAM.search(b, name_at, name_at + 500)
    if m is None:
        raise ValueError("no stream")
    raw = m.group(1)
    clen = raw[0] & 0x7F | ((raw[1] << 7) if len(raw) == 2 else 0)
    p, end = m.start() + 1 + len(raw), m.start() + 1 + len(raw) + clen
    out = bytearray()
    where: list[int] = []
    while p < end:
        t = b[p]
        p += 1
        if t & 0x80:
            n = (t & 0x3F) + 3 if t & 0x40 else (t & 0x7F) + 3
            out += bytes((b[p],)) * n if t & 0x40 else bytes(n)
            where += [-1] * n
            p += 1 if t & 0x40 else 0
        else:
            out += b[p : p + t]
            where += range(p, p + t)
            p += t
    i = bytes(out).index(b"\x01\x3c")
    if where[i + 2] < 0:
        raise ValueError("flags byte is not a literal")
    return where[i + 2]


def variant(b: bytes, pages: tuple[str, ...], on: bool, which: list[int] | None) -> bytes:
    names = [m.start() for m in re.finditer(rb"_HISTOGRAM", b)]
    out = bytearray(b)
    for page in pages:
        ks = PAGES[page] if which is None else [PAGES[page][i] for i in which]
        for k in ks:
            pos = flag_position(b, names[k])
            out[pos] = (out[pos] | 0x04) if on else (out[pos] & 0xFB)
    return bytes(out)


def start(out: Path) -> OriginSession:
    s = OriginSession(out / "origin.pid").start()
    for name in TOOLS_C:
        if not s.load_oc(HERE / name, out / "_oc"):
            s.close()
            raise RuntimeError(f"{name} failed to compile")
    return s


def show_data_line(s: OriginSession, page: str, n: int, tmp: Path) -> str:
    out = ""
    for i in range(n):
        f = str(tmp).replace("\\", "/")
        node = "Page/Layers/All/Groups/All/BoxChart/ConnectLine"
        s.ltn(f'qz_fmt_file("{page}", 0, {i}, "{node}", "{f}")')
        tree = dict(ln.partition("=")[::2] for ln in tmp.read_text().splitlines())
        out += tree.get("Page/Layers/All/Groups/All/BoxChart/ConnectLine/ShowDataLine", "?")[0]
    return out


def flip(corpus: Path, out: Path) -> None:
    raw = corpus.read_bytes()
    d = str(out).replace("\\", "/")
    s = start(out)
    try:
        for name, pages, on, which in CASES:
            path = out / f"{name}.opju"
            path.write_bytes(variant(raw, pages, on, which))
            with s.deadline(200):
                s.app.NewProject()
                ok = s.app.Load(str(path.resolve()))
                row = []
                for page in PAGES:
                    n = int(s.ltn(f'qz_nplots("{page}", 0)') or 0)
                    row.append((page, show_data_line(s, page, n, out / "_t.txt")))
                    if name == "ctl" or (pages and page == pages[0]):
                        s.lt(f"win -a {page}; page.active = 1;")
                        s.lt(
                            f'expGraph type:=png path:="{d}" filename:="{name}_{page}" '
                            "overwrite:=replace tr1.unit:=2 tr1.width:=700;"
                        )
                print(name, ok, row, flush=True)
    finally:
        s.close()


def labels(corpora: list[Path], out: Path) -> None:
    s = start(out)
    try:
        for n, src in enumerate(corpora):
            dst = out / f"labels_copy{n}.opju"
            shutil.copyfile(src, dst)
            recs = [
                o
                for _p, o in objects(dst.read_bytes())
                if len(o) == 519 and o[76] in (200, 201, 202, 203, 213, 215, 216)
            ]
            bits = sum(1 for o in recs if o[372] & 0x10)
            ones = 0
            with s.deadline(300):
                s.app.NewProject()
                s.app.Load(str(dst.resolve()))
                s.lt('string __l$ = ""; doc -e P { __l$ = __l$ + "%H|"; }')
                for g in [p for p in str(s.app.LTStr("__l$")).split("|") if p]:
                    for lay in range(int(s.ltn(f'qz_nlayers("{g}")') or 0)):
                        s.lt(f"win -a {g}; page.active = {lay + 1}; layer -c;")
                        for i in range(1, int(s.ltn(f'qz_nplots("{g}", {lay})') or 0) + 1):
                            s.lt(f"layer.plot = {i}; double __g = -9; get %C -q __g;")
                            ones += float(s.app.LTVar("__g")) == 1
            print(src.name, "records with the bit", bits, "plots read back 1", ones, flush=True)
    finally:
        s.close()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("what", choices=("flip", "labels"))
    ap.add_argument("--corpus", type=Path, nargs="+", required=True)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    if args.what == "flip":
        flip(args.corpus[0], args.out)
    else:
        labels(args.corpus, args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
