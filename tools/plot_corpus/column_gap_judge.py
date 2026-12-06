"""Judge the bar-spacing decode against Origin's own read-back (pure reader; wave 26).

``column_gap_corpus.py`` recorded, per bar plot, the group's ``/Groups/All/Spacing/*`` leaves. This
joins each plot to its unpacked 519-byte curve record the way ``bar_look_judge`` joins looks (the
import's own curve binding) and prints how ``u16 at offset 282`` relates to Origin's ``Gap``.

    uv run python tools/plot_corpus/column_gap_judge.py <oracle json> [--examples 8]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from curve_style_compare import _same_sheet, decode_file  # noqa: E402
from import_compare import parse_ref, parse_x_dataset  # noqa: E402

BAR_TYPES = (203, 213, 215)


def _tap() -> None:
    """Make the import keep each bar record's raw bytes on its curve (``_rec``, hex), for study."""
    from quantized.io.origin_project import curve_style_color as csc

    real = csc.bar_fields

    def tapped(record: bytes, palette: Any) -> dict[str, Any]:
        out = dict(real(record, palette))
        out["_rec"] = bytes(record).hex()
        return out

    csc.bar_fields = tapped


SP = "/Groups/All/Spacing/"


def spacing(plot: dict[str, Any]) -> dict[str, float]:
    out: dict[str, float] = {}
    for k, v in plot.get("tree", {}).items():
        if isinstance(k, str) and SP in k:
            try:
                out[k.split(SP)[1]] = float(v)
            except ValueError:
                pass
    return out


def plots_of(row: dict[str, Any], figs: dict[tuple[str, int], list[dict[str, Any]]]):
    for page in row["pages"]:
        for layer in page["layers"]:
            layer_figs = figs.get((page["name"], layer["index"] + 1), [])
            by_y: dict[str, int] = defaultdict(int)
            for plot in layer["plots"]:
                ref = parse_ref(plot.get("ref", ""))
                by_y[f"{ref['book']}!{ref['sheet']}!{ref['col']}" if ref else ""] += 1
            for plot in layer["plots"]:
                if plot["plot_type"] not in BAR_TYPES:
                    continue
                ref = parse_ref(plot.get("ref", ""))
                if ref is None or by_y[f"{ref['book']}!{ref['sheet']}!{ref['col']}"] != 1:
                    yield page, layer, plot, None, "Y plotted twice"
                    continue
                names = {ref["book"], ref["sheet"], f"{ref['book']}_{ref['sheet']}"}
                cands = [
                    c for f in layer_figs for c in f.get("curves", []) if c.get("y") == ref["col"]
                ]
                ox = parse_x_dataset(plot.get("x_dataset"))
                if ox is not None:
                    cands = [c for c in cands if c.get("x") in (ox, None)]
                cands = _same_sheet(cands, names, str(plot.get("dataset", "")))
                if len(layer_figs) != 1 or len(cands) != 1:
                    yield page, layer, plot, None, "no unique curve"
                    continue
                yield page, layer, plot, cands[0], ""


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("oracle", type=Path)
    ap.add_argument("--examples", type=int, default=8)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    _tap()
    root = find_corpus()
    data = json.loads(args.oracle.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    skips: Counter[str] = Counter()
    for rel, row in data.items():
        if row.get("status") != "ok":
            continue
        try:
            figs = decode_file(root / rel)
        except Exception as exc:  # noqa: BLE001
            skips["import failed " + repr(exc)[:40]] += 1
            continue
        for page, _layer, plot, curve, why in plots_of(row, figs):
            if curve is None:
                skips[why] += 1
                continue
            sp = spacing(plot)
            rows.append(
                {
                    "file": rel,
                    "page": page["name"],
                    "y": curve.get("y"),
                    "type": plot["plot_type"],
                    "group": bool(plot.get("group")),
                    "sp": sp,
                    "rec": curve.get("_rec"),
                }
            )
    print(len(rows), "joined plots; skipped", dict(skips))
    print(
        Counter(
            (
                r["group"],
                tuple(
                    sorted(
                        (k, v)
                        for k, v in r["sp"].items()
                        if k in ("Gap", "Overlap", "Width", "SubgroupGap")
                    )
                ),
            )
            for r in rows
        ).most_common(25)
    )
    (args.oracle.parent / "column_gap_joined.json").write_text(json.dumps(rows), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
