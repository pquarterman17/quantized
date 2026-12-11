"""Hold the ids read from their place (F-911) to Origin's own plotted points, value by value.

Input is ``ordinal_ids_oracle.py``'s ``points.json``. Every plot of every recorded page is found
by the dataset name Origin reports, and that decoded column (loose books kept) is held to
Origin's y points (equal to 1e-12 relative). An ``err`` line is a Y-error plot, which Origin
draws at the Y of the plot before it.

    uv run python tools/plot_corpus/ordinal_ids_compare.py POINTS.json [--corpus DIR]

Prints one line per plot; exits 1 on any difference. Reads the corpus only.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402


def decoded(path: Path) -> tuple[dict[str, np.ndarray], dict[int, str]]:
    """``{dataset name: values}`` of every column (loose books kept) and ``{id: dataset name}``
    of every id that resolves, by the table or by place."""
    from quantized.io.origin_project import opju, opju_ordinal_ids
    from quantized.io.origin_project.opju_blocks import find_headers
    from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages

    b = path.read_bytes()
    keep = opju.loose_books
    opju.loose_books = lambda _b, _k: []  # type: ignore[assignment]
    try:
        parsed = opju._parse(path, raw=b)
    finally:
        opju.loose_books = keep  # type: ignore[assignment]
    values: dict[str, np.ndarray] = {}
    for key, cols in parsed.books.items():
        book, _, sheet = key.partition("@")
        for col, arr in cols:
            values[f"{book}_{col}" + (f"@{sheet}" if sheet else "")] = np.asarray(arr)
    names = [h.name for h in find_headers(b) if h.is_column]
    table = column_id_table(b, opju_pages(b))
    placed = opju_ordinal_ids.ordinal_columns(b, table)
    ids = {i + 1: n for i, n in enumerate(names) if i + 1 in (placed.ids if placed else {})}
    return values, ids


def tokens(b: bytes, start: int, end: int) -> list[tuple[int, int | None]]:
    from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN, token_id
    from quantized.io.origin_project.opju_curve_token_x import field_x_id, record_field
    from quantized.io.origin_project.opju_style_record import opju_style_record

    out = []
    for m in CURVE_TOKEN.finditer(b, start, end):
        cid = token_id(b, m)
        if cid is not None:
            out.append((cid, field_x_id(record_field(opju_style_record(b, m.start() + 3) or b""))))
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("points", type=Path)
    ap.add_argument("--corpus", type=Path, default=None)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = (args.corpus or find_corpus()) / "public"
    data: dict[str, Any] = json.loads(args.points.read_text(encoding="utf-8"))
    bad = total = 0
    for rel, res in data.items():
        values, ids = decoded(root / rel)
        for page, layers in res["pages"].items():
            prev = None
            for li, plots in enumerate(layers):
                for pi, plot in enumerate(plots):
                    total += 1
                    name = plot["dataset"].split(":")[0]
                    y = values.get(name)
                    pts = np.array(plot["points"], dtype=float).reshape(-1, 2)
                    ok = y is not None and len(y) >= len(pts)
                    ok = ok and bool(
                        np.allclose(pts[:, 1], y[: len(pts)], rtol=1e-12, equal_nan=True)
                    )
                    tag = "ok "
                    if not ok and prev is not None and len(prev) >= len(pts):
                        # a Y-error plot draws at the Y of the plot it decorates (the one before)
                        same = np.allclose(pts[:, 1], prev[: len(pts)], rtol=1e-12, equal_nan=True)
                        ok = bool(same)
                        tag = "err"
                    prev = y if y is not None else prev
                    where = f"{rel[-30:]} {page} L{li} P{pi}"
                    print(f"{tag if ok else 'BAD'} {where} {name} n={len(pts)}")
                    bad += not ok
    print(f"{total - bad}/{total} plots equal Origin's y values")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
