"""Judge the import's column / bar looks against Origin's own read-back (``curve_style_oracle``).

Wave 50 (``bar-looks`` lane, ledger F-650 on). For every column (203), stacked column (213) and bar
(215) plot Origin reports, the import's curve of the same page, layer and Y column is looked up
(only when both sides are unambiguous) and, per field, the result is ``equal`` / ``different`` /
``not decoded`` (the import says nothing) / ``origin n/a`` (Origin's read-back does not say: an
automatic colour, or a group's value where the plot is a member).

    uv run python tools/plot_corpus/bar_look_judge.py \
        --oracle C:/Users/patri/origin_specimens_w35/curve_style_oracle/curve_style.json \
        [--examples 5] [--json out.json]

Fields: ``fill`` (``layer.plotN.color``), ``border`` and ``border_width`` (``/Global/BorderColor``,
``BorderWidth``), ``pattern`` (``/Global/FillStyle``), ``pattern_color`` (``PatternColor``). Group
members read back the group HEAD's tree values, so a member's border, pattern and pattern colour
are ``origin n/a`` (its record holds its own, and the saved pictures judge it). The import runs
through the FULL path (``score_import.import_specimen``); nothing derived from the corpus is
committed.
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
from curve_style_compare import _same_sheet, decode_file, tree_color  # noqa: E402
from import_compare import parse_ref, parse_x_dataset  # noqa: E402

from quantized.io.origin_project.curve_style_bar import pattern_name  # noqa: E402
from quantized.io.origin_project.curve_style_color import ocolor_to_rgb  # noqa: E402

FIELDS = ("fill", "border", "border_width", "pattern", "pattern_color", "opacity")
BAR_TYPES = (203, 213, 215)
_NONE = 0xFFFFFFFC
_BY_POINTS = 0x00080065
_AUTO = 0xFFFFFFF7


def _num(raw: Any) -> float | None:
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def origin_values(plot: dict[str, Any]) -> dict[str, Any]:
    """Origin's value per field (``None`` = the read-back does not say)."""
    tree = plot.get("tree", {})
    member = bool(plot.get("group"))
    color = int(plot.get("color") or 0) & 0xFFFFFFFF
    fill = "none" if color == _NONE else "by point" if color == _BY_POINTS else ocolor_to_rgb(color)
    out: dict[str, Any] = {"fill": fill}
    border = _num(tree.get("/Global/BorderColor"))
    out["border"] = (
        None
        if member or border is None or int(border) & 0xFFFFFFFF == _AUTO
        else "none"
        if int(border) & 0xFFFFFFFF == _NONE
        else tree_color(tree.get("/Global/BorderColor"))
    )
    width = _num(tree.get("/Global/BorderWidth"))
    out["border_width"] = None if member or width is None or out["border"] == "none" else width
    style = _num(tree.get("/Global/FillStyle"))
    out["pattern"] = None if member or style is None else int(style)
    pcol = _num(tree.get("/Global/PatternColor"))
    out["pattern_color"] = (
        None
        if member or pcol is None or int(pcol) & 0xFFFFFFFF in (_AUTO, _NONE)
        else tree_color(tree.get("/Global/PatternColor"))
    )
    transparency = _num(tree.get("/Global/PatternTransparency"))
    out["opacity"] = None if transparency is None else round(1.0 - transparency / 100.0, 2)
    return out


def decoded_values(curve: dict[str, Any]) -> dict[str, Any]:
    """The import's value per field (``None`` = it says nothing)."""
    fill = (
        "none"
        if curve.get("barFill") == "none"
        else "by point"
        if curve.get("barByPoint")
        else curve.get("color")
    )
    return {
        "fill": fill,
        "border": curve.get("barEdge"),
        "border_width": curve.get("barEdgeWidth"),
        "pattern": curve.get("barPattern"),
        "pattern_color": curve.get("barPatternColor"),
        "opacity": curve.get("barAlpha"),
    }


def verdict(field: str, got: Any, want: Any) -> str:
    if field == "pattern":
        if want is None:
            return "origin n/a"
        if want == 0:
            return "different" if got is not None else "equal"
        if not pattern_name(int(want)):
            return "different" if got is not None else "not decoded"
        return "not decoded" if got is None else "equal" if got == want else "different"
    if want is None:
        return "origin n/a"
    if got is None:
        return "not decoded"
    if isinstance(want, float):
        return "equal" if abs(float(got) - want) <= 0.011 else "different"
    return "equal" if str(got).lower() == str(want).lower() else "different"


def compare_file(
    row: dict[str, Any], figs: dict[tuple[str, int], list[dict[str, Any]]]
) -> tuple[Counter[tuple[str, str]], list[dict[str, Any]], Counter[str]]:
    counts: Counter[tuple[str, str]] = Counter()
    cases: list[dict[str, Any]] = []
    skips: Counter[str] = Counter()
    for page in row["pages"]:
        for layer in page["layers"]:
            layer_figs = figs.get((page["name"], layer["index"] + 1), [])
            by_y: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for plot in layer["plots"]:
                ref = parse_ref(plot.get("ref", ""))
                by_y[f"{ref['book']}!{ref['sheet']}!{ref['col']}" if ref else ""].append(plot)
            for plot in layer["plots"]:
                if plot["plot_type"] not in BAR_TYPES:
                    continue
                ref = parse_ref(plot.get("ref", ""))
                if ref is None or len(by_y[f"{ref['book']}!{ref['sheet']}!{ref['col']}"]) != 1:
                    skips["Y column plotted twice in the layer"] += 1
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
                    skips[
                        "no unique decoded curve" if not cands else "ambiguous decoded curve"
                    ] += 1
                    continue
                want, got = origin_values(plot), decoded_values(cands[0])
                case: dict[str, Any] = {
                    "page": page["name"],
                    "layer": layer["index"],
                    "y": ref["col"],
                    "type": plot["plot_type"],
                    "group": bool(plot.get("group")),
                    "oracle": want,
                    "decoded": got,
                }
                for f in FIELDS:
                    v = verdict(f, got[f], want[f])
                    counts[(f, v)] += 1
                    case[f] = v
                cases.append(case)
    return counts, cases, skips


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--oracle", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", default="")
    ap.add_argument("--examples", type=int, default=3)
    ap.add_argument("--json", type=Path, default=None)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    data = json.loads(args.oracle.read_text(encoding="utf-8"))
    counts: Counter[tuple[str, str]] = Counter()
    skips: Counter[str] = Counter()
    all_cases: list[dict[str, Any]] = []
    failed: list[str] = []
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or args.only not in rel:
            continue
        if not any(
            pl["plot_type"] in BAR_TYPES
            for p in row["pages"]
            for lay in p["layers"]
            for pl in lay["plots"]
        ):
            continue
        try:
            figs = decode_file(root / rel)
        except Exception as exc:  # noqa: BLE001
            failed.append(f"{rel}: {exc!r}"[:160])
            continue
        c, cases, s = compare_file(row, figs)
        counts.update(c)
        skips.update(s)
        for case in cases:
            case["file"] = rel
        all_cases.extend(cases)
    kinds = ("equal", "different", "not decoded", "origin n/a")
    print(f"{'field':16}" + "".join(f"{k:>14}" for k in kinds))
    for f in FIELDS:
        print(f"{f:16}" + "".join(f"{counts[(f, k)]:>14}" for k in kinds))
    print(
        "compared plots:",
        len(all_cases),
        "| skipped:",
        dict(skips),
        "| import failed:",
        len(failed),
    )
    for f in FIELDS:
        for c in [c for c in all_cases if c[f] == "different"][: args.examples]:
            print(
                " different",
                f,
                c["file"][-50:],
                c["page"],
                c["y"],
                c["decoded"][f],
                "!=",
                c["oracle"][f],
            )
    if args.json:
        args.json.write_text(json.dumps({"cases": all_cases, "failed": failed}), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
