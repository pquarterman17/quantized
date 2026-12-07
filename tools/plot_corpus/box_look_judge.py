"""Judge the import's box looks against Origin's own read-back (``box_settings_oracle``).

Lane ``box-looks2`` (ledger F-861 to F-866). For every box plot Origin reports (the format tree of
each plot, ``qz_box.c``), the import's curve of the same page and layer, matched by ORDER (only
where the layer has as many curves as plots), is compared per field: ``fill``
(``Patterns/All/Fill/FillColor``), ``border`` (``Border/Color``), ``alpha`` (1 - ``Transparency``
percent). Result per field: ``equal`` / ``different`` / ``not decoded`` / ``origin n/a`` (an
automatic colour, -9). Group members read back the group head's tree, so they can differ.
It also counts the automatic-colour census the page look relies on (outliers, whiskers, median).

    uv run python tools/plot_corpus/box_look_judge.py \
        --oracle <specimens>/box_settings_oracle/box_settings.json [--examples 5]

Nothing derived from the corpus is committed.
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
from curve_style_compare import decode_file, tree_color  # noqa: E402

FIELDS = ("fill", "border", "alpha")
_P = "/Groups/All/Patterns/All/"
_CENSUS = {
    "outliers": "/Groups/All/Outliers/OutlierSub/EdgeColor",
    "whisker": "/Groups/All/BoxChart/Lines/WhiskerVertLineColor",
    "median": "/Groups/All/BoxChart/Lines/MedianLineColor",
}


def _num(raw: Any) -> float | None:
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def origin_values(tree: dict[str, str]) -> dict[str, Any]:
    transp = _num(tree.get(_P + "Transparency"))
    return {
        "fill": tree_color(tree.get(_P + "Fill/FillColor")),
        "border": tree_color(tree.get(_P + "Border/Color")),
        "alpha": None if transp is None else round(1.0 - transp / 100.0, 2),
    }


def verdict(got: Any, want: Any) -> str:
    if want is None:
        return "origin n/a"
    if got is None:
        return "not decoded"
    if isinstance(want, float):
        return "equal" if abs(float(got) - want) <= 0.011 else "different"
    return "equal" if str(got).lower() == str(want).lower() else "different"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--oracle", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--examples", type=int, default=3)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    data = json.loads(args.oracle.read_text(encoding="utf-8"))
    counts: Counter[tuple[str, str]] = Counter()
    census: Counter[tuple[str, str]] = Counter()
    lines: Counter[tuple[str, str]] = Counter()
    same: Counter[tuple[str, str]] = Counter()
    seeded = skipped = 0
    shown: Counter[str] = Counter()
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or not (root / rel).is_file():
            continue
        figs = decode_file(root / rel)
        for page in row["pages"]:
            for layer in page["layers"]:
                plots = [p for p in layer["plots"] if p["plot_type"] == 206]
                fl = figs.get((page["name"], layer["index"] + 1), [])
                curves = fl[0].get("curves", []) if len(fl) == 1 else []
                if not plots or len(curves) != len(plots):
                    skipped += 1
                    continue
                if fl[0].get("box_look"):
                    seeded += 1
                uniform = len({c.get("boxFill") for c in curves}) == 1
                for p, c in zip(plots, curves, strict=True):
                    want = origin_values(p["tree"])
                    got = {
                        "fill": c.get("boxFill"),
                        "border": c.get("boxEdge"),
                        "alpha": c.get("boxAlpha"),
                    }
                    for f in FIELDS:
                        v = verdict(got[f], want[f])
                        counts[(f, v)] += 1
                        if uniform:
                            same[(f, v)] += 1
                        if v == "different" and shown[f] < args.examples:
                            shown[f] += 1
                            print("different", f, rel[-45:], page["name"], got[f], "!=", want[f])
                    look = fl[0].get("box_look")
                    if look:
                        for k, key in _CENSUS.items():
                            census[(k, str(p["tree"].get(key)))] += 1
                        for k in ("whisker", "median"):  # automatic = the border's colour
                            raw = p["tree"].get(_CENSUS[k])
                            want_line = look["edge"] if raw == "-9" else tree_color(raw)
                            lines[
                                (
                                    k,
                                    "equal"
                                    if look[k].lower() == str(want_line).lower()
                                    else "different",
                                )
                            ] += 1
    kinds = ("equal", "different", "not decoded", "origin n/a")
    print(f"{'field':8}" + "".join(f"{k:>14}" for k in kinds))
    for f in FIELDS:
        print(f"{f:8}" + "".join(f"{counts[(f, k)]:>14}" for k in kinds))
    print("-- layers whose boxes all share one fill (a group member reads back its head's tree)")
    for f in FIELDS:
        print(f"{f:8}" + "".join(f"{same[(f, k)]:>14}" for k in kinds))
    print("seeded whisker / median colour against the tree:", dict(lines))
    print(
        "layers skipped (curve count != plot count):", skipped, "| layers with a box_look:", seeded
    )
    print("automatic-colour census of seeded layers (tree value -9 = automatic):", dict(census))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
