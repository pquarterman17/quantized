"""Helpers for the ``hist_layer`` specimens: Origin's own bin counts and the Histogram node.

``freq_counts`` runs Origin's ``freqcounts`` X-Function on a COPY of one planted column in a
scratch book that is closed again, so the specimen's own project holds no extra sheet.
``dump_hist`` writes a layer's Histogram node (``qz_hist.c``) to a file.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from variant_data import HIST_SAMPLES


def freq_counts(session: Any, col: int, lo: float, hi: float, inc: float) -> dict[str, Any]:
    """Origin's ``freqcounts`` of planted sample column ``col`` (2 = the first sample column).

    Rows are ``[bin centre, bin end, count, cumulative]`` as the X-Function writes them.
    """
    values = HIST_SAMPLES[col - 2]
    session.lt('newbook name:="FQ" sheet:=1 option:=lsname;')
    tmp = str(session.lts('"%H"'))
    try:
        session.lt("wks.ncols = 1;")
        session.app.PutWorksheet(f"[{tmp}]1", [[float(v)] for v in values], 0, 0)
        ok = session.lt(
            f"freqcounts irng:=[{tmp}]1!1 min:={lo} max:={hi} stepby:=increment inc:={inc};"
        )
        session.lt(f"win -a {tmp}; page.active = 2;")
        rows = session.app.GetWorksheet(tmp, 0, 0, 200, 3)
    finally:
        session.lt(f"win -c {tmp};")
    return {
        "ok": ok,
        "args": {"col": col, "min": lo, "max": hi, "inc": inc},
        "rows": [list(r) for r in rows or ()],
    }


def dump_hist(session: Any, page: str, layer: int, dest: Path) -> dict[str, str]:
    """The layer's Histogram node as ``{path: 'text|num'}`` (also written to ``dest``)."""
    fwd = str(dest.resolve()).replace("\\", "/")
    code = session.ltn(f'qz_lhist_file("{page}", {layer}, "{fwd}")')
    if code != 0 or not dest.exists():
        return {}
    out: dict[str, str] = {}
    for line in dest.read_text(encoding="utf-8", errors="replace").splitlines():
        path, sep, val = line.partition("=")
        if sep:
            out[path] = val
    return out
