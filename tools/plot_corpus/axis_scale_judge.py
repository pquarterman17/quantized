"""Judge the axis scale-type byte against Origin's own ``layer.x.type`` / ``layer.y.type``.

Pure reader. For every ``.opju`` of ``axis_reverse_oracle/axis_reverse.json`` (the COM read-back
of 4,170 layers), the layer anchors are paired with the oracle's (page, layer) the way
``figures_opju`` names them, the layer record is expanded (``opju_layer_record.expand_sparse``)
and the scale field pairs ``(byte 55, byte 56)`` for X and ``(98, 99)`` for Y are tallied against
Origin's type. ``--examples`` lists layers where ``byte + 1`` is not Origin's type.

    uv run python tools/plot_corpus/axis_scale_judge.py [--oracle FILE] [--examples 10]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402

from quantized.io.origin_project.figures_opju import _ANCHOR, _ANCHOR_PANEL, _find_all  # noqa: E402
from quantized.io.origin_project.opju_layer_pages import LayerPages  # noqa: E402
from quantized.io.origin_project.opju_layer_record import expand_sparse  # noqa: E402

DEFAULT_ORACLE = Path.home() / "origin_specimens_w35" / "axis_reverse_oracle" / "axis_reverse.json"
LENGTH = 110


def layers_of(b: bytes) -> list[tuple[str, int, bytes]]:
    from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
    from quantized.io.origin_project.opju_map_plots import map_ids

    pages = opju_pages(b)
    table = column_id_table(b, pages)
    maps = map_ids(b, pages)
    legacy = not table.ids and not maps.matrix
    lp = LayerPages(b, pages, table.book_pages, maps.pages, legacy)
    kept, _dropped = lp.kept_anchors(sorted(_find_all(b, _ANCHOR) + _find_all(b, _ANCHOR_PANEL)))
    out = []
    for anchor, pi in kept:
        name, layer = lp.name_layer(anchor, pi)
        buf = expand_sparse(b, anchor, LENGTH)
        if buf is not None and lp.is_graph_page(pi):
            out.append((name, layer, buf))
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--oracle", type=Path, default=DEFAULT_ORACLE)
    ap.add_argument("--examples", type=int, default=10)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = find_corpus()
    data = json.loads(args.oracle.read_text(encoding="utf-8"))
    tally: Counter[tuple[str, int, int]] = Counter()
    pair: Counter[tuple[str, int, int, int]] = Counter()
    ex: list[Any] = []
    for rel, entry in data.items():
        if rel == "_meta" or entry.get("status") != "ok":
            continue
        try:
            recs = layers_of((root / rel).read_bytes())
        except Exception:  # noqa: BLE001
            continue
        by = {(n, k): buf for n, k, buf in recs}
        for pg in entry["pages"]:
            for lay in pg.get("layers", []):
                buf = by.get((pg["name"], lay["index"] + 1))
                if buf is None:
                    tally[("undecoded", 0, 0)] += 1
                    continue
                for ax, a, t in (("x", 55, lay["x_type"]), ("y", 98, lay["y_type"])):
                    got = buf[a + 1] + 1
                    pair[(ax, int(t), got, buf[a])] += 1
                    tally[(ax, int(t), got)] += 1
                    if got != int(t) and len(ex) < args.examples:
                        ex.append(
                            (rel[-40:], pg["name"], lay["index"], ax, int(t), buf[a : a + 2].hex())
                        )
    print("axis, origin type, byte+1 -> layers")
    for k, v in sorted(tally.items()):
        print(k, v)
    print("with the flag byte before it:")
    for k, v in sorted(pair.items()):
        print(k, v)
    for e in ex:
        print("differs:", e)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
