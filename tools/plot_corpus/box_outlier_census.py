"""Census of the box outlier symbol over every corpus ``.opju`` box page (ledger F-925).

For each box figure (a statistics box layer whose curves are all ``box``) the plots' outlier
records are read (``opju_box_outliers``) and counted: the AutoSymbol flag, the shape, size and
colour fields, and whether the record is the plain one. Nothing derived from the corpus is
committed; the counts go in the ledger row.

    uv run python tools/plot_corpus/box_outlier_census.py [--corpus <root>]
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import corpus_files, find_corpus  # noqa: E402
from score_import import import_specimen  # noqa: E402

from quantized.io.origin_project.opju_box_outliers import (  # noqa: E402
    _AUTO_BIT,
    _DEFAULT,
    FIXED,
    plot_outlier_records,
)
from quantized.io.origin_project.opju_page_titles import page_span  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--corpus", type=Path, default=None)
    args = ap.parse_args(argv)
    root = args.corpus or find_corpus()
    layers: Counter[str] = Counter()
    plots: Counter[str] = Counter()
    fields: Counter[str] = Counter()
    odd_at: Counter[str] = Counter()
    for path in corpus_files(root):
        if path.suffix.lower() != ".opju":
            continue
        try:
            _books, figs, _ = import_specimen(path)
        except Exception:  # noqa: BLE001 - one unreadable file does not end the census
            continue
        b = path.read_bytes()
        for fig in figs:
            curves = fig.get("curves") or []
            name = str(fig.get("name") or "")
            if not curves or {c.get("plotType") for c in curves} != {"box"} or not name:
                continue
            span = page_span(b, name)
            recs = plot_outlier_records(b[span[0] : span[1]]) if span else []
            layers["box layers"] += 1
            if len(recs) != len(curves) or any(r is None for r in recs):
                layers["plots != records"] += 1
                continue
            for flags, rec in (r for r in recs if r):
                plots["automatic" if flags & _AUTO_BIT else "own symbol"] += 1
                odd = [i for i in FIXED if rec[i] != _DEFAULT[i]]
                plots["plain record" if not odd else "other bytes differ"] += 1
                for i in odd:
                    odd_at[f"+{i}={rec[i]:02x} (plain {_DEFAULT[i]:02x})"] += 1
                fields[f"shape {rec[2]} fill {rec[3]} size {rec[4:6].hex()} {rec[6:14].hex()}"] += 1
            if (fig.get("box_look") or {}).get("outlier_mark"):
                layers["with an outlier_mark"] += 1
    print(dict(layers))
    print(dict(plots))
    for k, v in fields.most_common(10):
        print(v, k)
    for k, v in sorted(odd_at.items(), key=lambda kv: int(kv[0][1:].split("=")[0])):
        print("odd", v, k)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
