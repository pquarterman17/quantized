"""Object-swap test: which saved object makes a grouped histogram clustered, not overlaid? (F-1130)

``hist_style_patch_w61.py`` showed the head plot record's style bytes only recolour. The two saved
specimens of the same data differ (besides save noise) in a few objects only: the plot head record,
the 409-byte layer record and the 199-byte page record (which names the template: ``Hist`` or
``HistStack``). This tool copies the packed object of one specimen over the same object of the
other (re-encoded as literal tokens, so the length may change), has an owned ``Origin.Application``
load the copy and export the page, and writes the PNG. Nothing under ``test-data`` or the repo is
touched.

    uv run --no-project --with pywin32 python tools/plot_corpus/hist_swap_w61.py [--out DIR]
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Callable
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from hist_side_patch import _object_span  # noqa: E402
from opju_unpack_diff import objects  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

A = Path.home() / "origin_specimens_w61" / "exp5" / "A_hist.opju"  # overlaid
B = Path.home() / "origin_specimens_w61" / "exp5" / "B_hs_off0.opju"  # clustered
DEFAULT_OUT = Path.home() / "origin_specimens_w61" / "swap"

Pick = Callable[[bytes], bool]
PICKS: dict[str, Pick] = {
    "layer": lambda o: len(o) == 409 and o[104] in (0x08, 0x28),
    "page": lambda o: b"Graph1\0" in o[:20] and len(o) in (199, 195, 203),
    "head": lambda o: len(o) == 519 and o[76] == 0xDB and o[6] & 0x30 == 0x20,
}


def encode(obj: bytes) -> bytes:
    """``obj`` as one packed object of literal tokens (``80 <clen> {<n> <n bytes>}``)."""
    body = bytearray()
    for i in range(0, len(obj), 120):
        chunk = obj[i : i + 120]
        body += bytes((len(chunk),)) + chunk
    n = len(body)
    head = bytes((0x80, n)) if n < 0x80 else bytes((0x80, 0x80 | (n & 0x7F), n >> 7))
    return head + bytes(body)


def swap(dst: bytes, src: bytes, pick: Pick, only: tuple[int, ...] | None = None) -> bytes:
    """``dst`` with its first object matching ``pick`` replaced by ``src``'s (with ``only``: just
    those byte offsets of it copied into ``dst``'s own object)."""
    want = next(o for _p, o in objects(src) if pick(o))
    if only is not None:
        own = next(o for _p, o in objects(dst) if pick(o))
        mixed = bytearray(own)
        for i in only:
            mixed[i] = want[i]
        want = bytes(mixed)
    for p, o in objects(dst):
        if pick(o):
            q, clen, _h = _object_span(dst, p)
            return dst[:p] + encode(want) + dst[q + clen :]
    raise ValueError("no object matches")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    ra, rb = A.read_bytes(), B.read_bytes()
    cases: dict[str, bytes] = {}
    # the page object's bytes that differ (template name, two timestamps, four unknown bytes)
    parts = {
        "name": tuple(range(73, 78)),
        "b137": (137,),
        "b147_161": (147, 161),
        "b177": (177,),
        "stamps": (115, 116, 123, 124),
    }
    for label, offs in parts.items():
        cases[f"a_page_{label}"] = swap(ra, rb, PICKS["page"], offs)
        cases[f"b_page_{label}"] = swap(rb, ra, PICKS["page"], offs)
    d = str(args.out).replace(chr(92), "/")
    with OriginSession(args.out / "origin.pid") as s:
        for name, raw in cases.items():
            dst = args.out / f"{name}.opju"
            dst.write_bytes(raw)
            with s.deadline(180):
                s.app.NewProject()
                ok = bool(s.app.Load(str(dst.resolve())))
                if ok:
                    page = s.lts('"%H"')
                    s.lt(f"win -a {page}; page.active = 1;")
                    s.lt(
                        f'expGraph type:=png path:="{d}" filename:="{name}" overwrite:=replace '
                        f"tr1.unit:=2 tr1.width:=800;"
                    )
            print(name, ok, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
