"""Page-record bit matrix: byte 177 bit 0x80 makes a grouped histogram overlaid (F-1130).

``hist_swap_w61.py`` found the saved object that decides clustered vs overlaid for a grouped
multi-column histogram: the PAGE record (the one that starts with the page name and holds the
template name), byte 177. This tool turns that into a matrix. For each case it takes a COPY of a
saved project (specimens of ``hist_side_w35.py`` / ``hist_swap_w61.py``, and a copy of the corpus'
``SOP_meas`` made in the scratch dir), sets or clears bit 0x80 of byte 177 of ONE page's record
(the object is re-encoded as literal tokens), has an owned ``Origin.Application`` load the copy and
export that page, and prints the record's bit, the head's role byte and where the PNG is. The
picture is the oracle (read it, or see ``hist_page_bit_w61.md`` in the ledger rows).

    uv run --no-project --with pywin32 python tools/plot_corpus/hist_page_bit_w61.py \\
        --corpus <SOP_meas.opju> [--out DIR]

Nothing under ``test-data`` or the repo is written (``variant_specimens.refuse_out``).
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from hist_side_patch import _object_span  # noqa: E402
from hist_swap_w61 import encode  # noqa: E402
from opju_unpack_diff import objects  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

BYTE, BIT = 177, 0x80
W61 = Path.home() / "origin_specimens_w61"
W35 = Path.home() / "origin_specimens_w35" / "hist_layout"
DEFAULT_OUT = W61 / "page_bit"


def page_object(b: bytes, page: str) -> tuple[int, bytes]:
    """``(file position, unpacked record)`` of the page record named ``page``: it starts with two
    zero bytes, the NUL-terminated name, and is 195 or 199 bytes long."""
    nb = page.encode()
    for p, o in objects(b):
        if len(o) in (195, 199) and o[2 : 2 + len(nb)] == nb and o[2 + len(nb)] == 0:
            return p, o
    raise ValueError(f"no page record for {page}")


def set_bit(b: bytes, page: str, on: bool) -> bytes:
    """``b`` with bit ``BIT`` of byte ``BYTE`` of the page record set (``on``) or cleared."""
    p, o = page_object(b, page)
    new = bytearray(o)
    new[BYTE] = (new[BYTE] | BIT) if on else (new[BYTE] & ~BIT & 0xFF)
    q, clen, _h = _object_span(b, p)
    return b[:p] + encode(bytes(new)) + b[q + clen :]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--corpus", type=Path, required=True, help="SOP_meas.opju (read, copied)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    corpus = args.out / "SOP_meas_copy.opju"
    shutil.copyfile(args.corpus, corpus)
    # name -> (project, page, bit to force or None for the control)
    cases: dict[str, tuple[Path, str, bool | None]] = {}
    for stem in ("A_hist", "B_hs_off0"):
        for tag, on in (("ctl", None), ("set", True), ("clr", False)):
            cases[f"{stem}_{tag}"] = (W61 / "exp5" / f"{stem}.opju", "Graph1", on)
    for stem in ("tpl_regroup", "plotxy_group", "plotxy_ungroup"):
        for tag, on in (("ctl", None), ("set", True), ("clr", False)):
            cases[f"{stem}_{tag}"] = (W35 / f"{stem}.opju", "Graph1", on)
    for g in ("Graph7", "Graph8", "Graph16", "Graph9"):
        for tag, on in (("ctl", None), ("set", True), ("clr", False)):
            cases[f"{g}_{tag}"] = (corpus, g, on)
    d = str(args.out).replace(chr(92), "/")
    with OriginSession(args.out / "origin.pid") as s:
        for name, (src, page, on) in cases.items():
            raw = src.read_bytes()
            if on is not None:
                raw = set_bit(raw, page, on)
            dst = args.out / f"{name}.opju"
            dst.write_bytes(raw)
            bit = bool(page_object(raw, page)[1][BYTE] & BIT)
            with s.deadline(400):
                s.app.NewProject()
                ok = bool(s.app.Load(str(dst.resolve())))
                if ok:
                    s.lt(f"win -a {page}; page.active = 1;")
                    s.lt(
                        f'expGraph type:=png path:="{d}" filename:="{name}" overwrite:=replace '
                        f"tr1.unit:=2 tr1.width:=900;"
                    )
            print(name, "loaded" if ok else "FAILED", "bit", bit, flush=True)
    for f in [corpus, *args.out.glob("Graph*.opju")]:  # a patched corpus copy is not kept
        try:
            f.unlink(missing_ok=True)
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
