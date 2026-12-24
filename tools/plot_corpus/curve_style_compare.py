"""Compare the import's per-curve style with ``curve_style_oracle`` (Origin's own read-back).

Wave 46 (``plain-curves`` lane). For every plot Origin reports (``curve_style_oracle.py``) the
import's curve of the same page, layer and Y column is looked up (only when both sides are
unambiguous: a Y column plotted twice in one layer is skipped and counted). Per field the result
is one of ``equal`` / ``different`` / ``not decoded`` (we say nothing) / ``origin n/a`` (the field
does not apply, or Origin's read-back is a group's, not the plot's).

    uv run python tools/plot_corpus/curve_style_compare.py \
        --oracle C:/Users/patri/origin_specimens_w35/curve_style_oracle/curve_style.json \
        [--examples 5] [--json out.json]

The import is run through the FULL path (``score_import.import_specimen``) on every corpus file the
oracle read. Output is a table and counts: nothing derived from the corpus is committed.
"""

from __future__ import annotations

import argparse
import base64
import json
import struct
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from curve_style_symbol_truth import (  # noqa: E402
    edge_width,
    fill_is_unset,
    symbol_body,
    tree_color,
)
from import_compare import parse_ref, parse_x_dataset  # noqa: E402
from score_import import import_specimen  # noqa: E402

from quantized.io.origin_project.curve_style_color import (  # noqa: E402
    _SYMBOL_SHAPES,
    ocolor_to_rgb,
)
from quantized.io.origin_project.curve_style_look import (  # noqa: E402
    _INSIDE_KINDS,
    DASH_STYLE,
    INTERIOR_INSIDE,
)

INCLUDE_GROUPS = False
KEEP_RAW = False  # census runs: keep the curve's record (``_rec``) and Origin's raw plot per case
FIELDS = (
    "plot_type",
    "symbol",
    "symbol_size",
    "line_width",
    "color",
    "dash",
    "symbol_transparency",
    "marker_fill",
    "marker_face",
    "marker_inside",
    "marker_edge",
    "marker_edge_width",
    "y_offset",
    "connect",
)
# Origin's PlotLineStyle onto the app's line styles, from the decoder's own table (0: solid).
DASH_NAMES = {0: "solid", **DASH_STYLE}
EXTRA_FIELDS = frozenset({"marker_edge"})
OFFSET_KEY = "/Page/Layers/All/Groups/All/Offset/Y"
SPLINE_BYTE = 9  # Origin's cubic Spline connect, ``get %C -l`` (F-451)
SYM_KEY = "/Page/Layers/All/Curves/All/Symbol/Interior"
TYPE_NAMES = {200: "line", 201: "scatter", 202: "line_symbol"}


def has_line(ptype: int) -> bool:
    return ptype in (200, 202)


def symbols_shown(plot: dict[str, Any]) -> bool:
    """Origin draws symbols: a symbol plot type and a non-zero size."""
    return plot["plot_type"] in (201, 202) and (plot.get("get_size") or 0) > 0


def no_line(plot: dict[str, Any]) -> bool:
    """A line + symbol plot whose line connect is "No Line" (0): Origin draws its symbols alone
    (F-542), so it is compared as a scatter, in its symbols' colour."""
    connect = plot.get("get_connect")
    return plot["plot_type"] == 202 and connect is not None and int(connect) == 0


def labtalk_read_another_plot(plot: dict[str, Any]) -> bool:
    """``get %C`` names a plot by its dataset; on one plot of the corpus (``cleaned_data`` Graph9
    ``B``, whose symbol size, connect and width read back as those of ``E``) it answered for
    another. The format tree is read from the plot itself: a symbol size that differs says so."""
    tree, size = plot.get("tree", {}).get("/Global/SymbolSize"), plot.get("get_size")
    if plot["plot_type"] not in (201, 202) or tree is None or size is None:
        return False
    return abs(float(tree) - float(size)) > 0.02


def effective_color(plot: dict[str, Any]) -> str | None:
    """The colour our single ``color`` field stands for: the symbol edge colour where Origin shows
    symbols (auto edge follows the plot colour), the line colour (``get %C -c``) otherwise."""
    line = ocolor_to_rgb(int(plot.get("get_color") or 0))
    if symbols_shown(plot):
        edge = tree_color(plot.get("tree", {}).get("/Global/SymbolEdgeColor"))
        if plot.get("_own") and plot["plot_type"] == 201:
            # a member's symbol colour is its ``get %C -c``: the legend swatch of Origin's own
            # picture shows it (SOP_meas Graph1); the tree edge colour is the group's
            auto = int(plot.get("get_color") or 0) == 18  # index 18 reads back for "auto"
            return None if auto else line
        if edge is None and plot["plot_type"] == 201:
            # an automatic edge on a symbol-only plot reads back as palette 18 (white), though
            # Origin's own picture draws dark symbols (Catchment A Graph5): no colour to compare
            return None
        if plot["plot_type"] == 202 and edge is not None and edge != line and not no_line(plot):
            return line  # a line + symbol plot draws the line in its own colour (markerEdge)
        return edge or line
    return line


def edge_color(plot: dict[str, Any]) -> str | None:
    """The symbol edge colour where it is not the line's (``markerEdge``)."""
    if not symbols_shown(plot) or plot["plot_type"] != 202 or no_line(plot):
        return None
    edge = tree_color(plot.get("tree", {}).get("/Global/SymbolEdgeColor"))
    line = ocolor_to_rgb(int(plot.get("get_color") or 0))
    return edge if edge is not None and edge != line else None


def offset_list(plot: dict[str, Any]) -> tuple[float, ...] | None:
    """The group's Y-offset list of a plot (f64 per plot of the group), or ``None``."""
    raw = plot.get("tree", {}).get(OFFSET_KEY)
    if not raw:
        return None
    blob = base64.b64decode(raw)
    return struct.unpack(f"<{len(blob) // 8}d", blob[: len(blob) // 8 * 8])


def own_plot(plot: dict[str, Any]) -> dict[str, Any]:
    """The plot as Origin draws IT: a group member's own read-back (``group_member_oracle``: the
    layer ungrouped in memory), else the plot's. ``group`` stays what it was."""
    member = plot.get("member")
    return {**plot, **member, "group": plot.get("group", False), "_own": True} if member else plot


def origin_values(plot: dict[str, Any], rank: int | None = None) -> dict[str, Any]:
    offs = offset_list(plot)  # the group's list lives in the grouped read-back's tree
    own = plot.get("member") is not None
    plot = own_plot(plot)
    ptype = plot["plot_type"]
    tree = plot.get("tree", {})
    shown = symbols_shown(plot)
    # a line + symbol plot whose symbol size is 0 is drawn as a plain line (``symbol.size`` = 0)
    out: dict[str, Any] = {
        "plot_type": "line" if ptype == 202 and not shown else TYPE_NAMES.get(ptype)
    }
    if shown and no_line(plot):
        out["plot_type"] = "scatter"
    kind = int(plot.get("get_kind") or 0)
    if ptype == 202 and shown and kind == 0:
        # shape none with a size: the read-back cannot say whether symbols are drawn (a group
        # member takes the group's shape, any other plot draws none; F-431, judged by Origin's
        # own picture of falcon ``resaccommodation`` and ``fig_analysis``): nothing to compare
        out["plot_type"] = None
    out["symbol"] = (
        _SYMBOL_SHAPES.get(kind, f"kind {kind}")
        if ptype in (201, 202) and (shown or ptype == 201)
        else None
    )
    size = plot.get("get_size")
    out["symbol_size"] = (
        size if (shown or ptype == 201) and (size or 0) <= 100 else None
    )  # >100: junk
    out["line_width"] = (
        (plot["get_width"] / 500.0) if has_line(ptype) and plot.get("get_width") else None
    )
    ungrouped = INCLUDE_GROUPS or own or not plot.get("group")
    out["color"] = effective_color(plot) if ungrouped else None
    dash = int(plot.get("get_dash") or 0)
    out["dash"] = DASH_NAMES.get(dash) if has_line(ptype) and not no_line(plot) else None
    pct = float(tree.get("/Global/SymbolTransparency", 0) or 0)
    out["symbol_transparency"] = round(1 - pct / 100.0, 3) if shown and pct else None
    fill, face = symbol_body(plot) if shown else (None, None)
    out["marker_fill"] = fill
    # F-715: only a closed shape has an inside; 2 is the open symbol's small centre dot (F-1800)
    inside = {**INTERIOR_INSIDE, 2: "smalldot"}.get(int(tree.get(SYM_KEY) or 0))
    closed = int(plot.get("get_kind") or 0) in _INSIDE_KINDS
    out["marker_inside"] = inside if shown and closed else None
    out["marker_edge"] = edge_color(plot)
    if fill == "solid" and face is None and out["marker_edge"] and fill_is_unset(plot):
        face = out["marker_edge"]  # a solid body is the edge colour, not the line's (F-542)
    out["marker_face"] = face
    out["marker_edge_width"] = edge_width(plot, fill, face, out["marker_inside"]) if shown else None
    # the plot's own Y offset: its entry of the group's list (0 where the list is shorter or the
    # plot is in no group), in data units
    out["y_offset"] = float(offs[rank]) if offs and rank is not None and rank < len(offs) else 0.0
    out["connect"] = "spline" if int(plot.get("get_connect") or 0) == SPLINE_BYTE else "other"
    return out


def page_proven(proof: dict[str, Any] | None) -> bool:
    """Ungrouping a page kept what its picture draws: the pictures before and after are pixel
    identical. Anything less proves nothing (a first rule that compared sets of colours let a page
    pass whose curves all turned one colour: thin light lines have too few exact pixels), so a page
    whose picture changes, a stacked column group that unstacks included, keeps its members
    UNJUDGED."""
    return bool(proof) and proof.get("different") == 0


def overlay_members(data: dict[str, Any], members: dict[str, Any]) -> None:
    """Attach each ``member`` read-back of a ``group_member_oracle`` run to the plot of the same
    file, page, layer and index in ``data`` (``curve_style.json``)."""
    for rel, mrow in members.items():
        row = data.get(rel)
        if rel == "_meta" or not row or row.get("status") != "ok":
            continue
        by_page = {p["name"]: p for p in row["pages"]}
        for mpage in mrow.get("pages", []):
            if not page_proven(mpage.get("proof")):
                continue
            page = by_page.get(mpage["name"])
            for mlayer in mpage["layers"] if page else []:
                layer = next((x for x in page["layers"] if x["index"] == mlayer["index"]), None)
                if layer is None or "member_count" not in mlayer:
                    continue
                for mplot in mlayer["plots"]:
                    if "member" not in mplot:
                        continue
                    plot = next((q for q in layer["plots"] if q["index"] == mplot["index"]), None)
                    if plot is not None and plot.get("ref") == mplot.get("ref"):
                        plot["member"] = mplot["member"]


def verdict(field: str, got: Any, want: Any) -> str:
    if want is None:
        if (field in EXTRA_FIELDS or field == "symbol_transparency") and got is not None:
            return "different"  # a claim where Origin has none
        return "origin n/a"
    if got is None:
        return "not decoded"
    if field == "y_offset":
        tol = 1e-9 * max(1.0, abs(float(want)))
        return "equal" if abs(float(got) - float(want)) <= tol else "different"
    if isinstance(want, (int, float)) and isinstance(got, (int, float)):
        return "equal" if abs(float(got) - float(want)) <= 0.011 else "different"
    return "equal" if str(got).lower() == str(want).lower() else "different"


def decode_file(path: Path) -> dict[tuple[str, int], list[dict[str, Any]]]:
    _books, figs, _fid = import_specimen(path)
    out: dict[tuple[str, int], list[dict[str, Any]]] = defaultdict(list)
    for fig in figs:
        out[(str(fig.get("name")), int(fig.get("layer") or 1))].append(fig)
    return out


def _same_sheet(
    cands: list[dict[str, Any]], names: set[str], dataset: str
) -> list[dict[str, Any]]:
    """The curves of ``cands`` on the plot's own sheet: a curve's ``book`` is the book, or
    ``<book>@<n>`` for its sheet n, and Origin's dataset names the sheet the same way
    (``Cusch3vac_B@2``). Book names do not depend on case. Only when no curve is on that exact
    sheet, any sheet of the book is taken (F-430: without the exact sheet two sheets with one
    column name were compared crosswise)."""
    sheet = dataset.partition("@")[2]
    want = {(n + (f"@{sheet}" if sheet else "")).lower() for n in names}
    exact = [c for c in cands if str(c.get("book")).lower() in want]
    books = {n.lower() for n in names}
    # a plot on a NUMBERED sheet (``Book1_B@3``) is compared with a curve of that sheet only: a
    # fit page's data plot and its fit curve share the column letter ``B`` on sheets 1 and 3
    # (F-940), and the other sheet's curve is not the plot's
    if sheet:
        return exact
    return exact or [c for c in cands if str(c.get("book")).split("@")[0].lower() in books]


def _typed(drawn: Any, scale: float) -> float | None:
    """The size typed in Origin behind a drawn one: before the layer's element scale."""
    return None if drawn is None else float(drawn) / scale


def compare_file(
    row: dict[str, Any], figs: dict[tuple[str, int], list[dict[str, Any]]]
) -> tuple[Counter[tuple[str, str]], list[dict[str, Any]], Counter[str]]:
    counts: Counter[tuple[str, str]] = Counter()
    cases: list[dict[str, Any]] = []
    skips: Counter[str] = Counter()
    for page in row["pages"]:
        for layer in page["layers"]:
            layer_figs = figs.get((page["name"], layer["index"] + 1), [])
            ranks: dict[int, int] = {}
            for pl in layer["plots"]:
                if pl["group"]:
                    ranks[pl["index"]] = len(ranks)
            by_y: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for plot in layer["plots"]:
                ref = parse_ref(plot.get("ref", ""))
                by_y[f"{ref['book']}!{ref['sheet']}!{ref['col']}" if ref else ""].append(plot)
            for plot in layer["plots"]:
                ref = parse_ref(plot.get("ref", ""))
                if plot["plot_type"] not in TYPE_NAMES or ref is None:
                    skips["not an XY line/symbol plot"] += 1
                    continue
                if labtalk_read_another_plot(plot):
                    skips["the LabTalk read-back is another plot's"] += 1
                    continue
                if len(by_y[f"{ref['book']}!{ref['sheet']}!{ref['col']}"]) != 1:
                    skips["Y column plotted twice in the layer"] += 1
                    continue
                names = {ref["book"], ref["sheet"], f"{ref['book']}_{ref['sheet']}"}
                cands = [
                    c for f in layer_figs for c in f.get("curves", []) if c.get("y") == ref["col"]
                ]
                ox = parse_x_dataset(plot.get("x_dataset"))
                if ox is not None:  # the same Y against another X is another plot
                    cands = [c for c in cands if c.get("x") in (ox, None)]
                cands = _same_sheet(cands, names, str(plot.get("dataset", "")))
                if len(layer_figs) != 1 or len(cands) != 1:
                    skips[
                        "no unique decoded curve" if not cands else "ambiguous decoded curve"
                    ] += 1
                    continue
                curve = cands[0]
                # Origin reads back the typed size; the wire holds the drawn one (F-1540)
                scale = layer_figs[0].get("element_scale") or 1.0
                want = origin_values(plot, ranks.get(plot["index"]))
                got = {
                    "plot_type": curve.get("style"),
                    "symbol": curve.get("symbol"),
                    "symbol_size": _typed(curve.get("symbolSize"), scale),
                    "line_width": _typed(curve.get("lineWidth"), scale),
                    "color": curve.get("color"),
                    "dash": curve.get("lineStyle"),
                    "symbol_transparency": curve.get("markerAlpha"),
                    "marker_fill": curve.get("markerFill"),
                    "marker_face": curve.get("markerFillColor"),
                    "marker_inside": curve.get("markerInterior"),
                    "marker_edge": curve.get("markerEdge"),
                    "marker_edge_width": _typed(curve.get("markerEdgeWidth"), scale),
                    # a decoded curve states no offset when it is 0; "not decoded" is a curve
                    # that carries no style record at all
                    "y_offset": curve.get("yOffset", 0.0 if curve.get("style") else None),
                    "connect": ("spline" if curve.get("connect") == "spline" else "other")
                    if curve.get("style")
                    else None,
                }
                case = {
                    "page": page["name"],
                    "layer": layer["index"],
                    "y": ref["col"],
                    "oracle": want,
                    "plot_index": plot["index"],
                    "origin_type": TYPE_NAMES[plot["plot_type"]],
                    "role": curve.get("_role"),
                    "placeholder": curve.get("_ph"),
                    "decoded": got,
                    "symbols_shown": symbols_shown(plot),
                    "group": plot["group"],
                }
                if KEEP_RAW:
                    case["rec"] = curve.get("_rec")
                    case["plot"] = plot
                for f in FIELDS:
                    v = verdict(f, got[f], want[f])
                    if plot["group"] and f in EXTRA_FIELDS and "member" not in plot:
                        v = "origin n/a"  # Origin reads a group's colours back, not the member's
                    counts[(f, v)] += 1
                    case[f] = v
                cases.append(case)
    return counts, cases, skips


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--oracle", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", default="")
    ap.add_argument(
        "--members",
        type=Path,
        default=None,
        help="group_member_oracle JSON: judge group members against their OWN read-back",
    )
    ap.add_argument("--examples", type=int, default=3)
    ap.add_argument("--json", type=Path, default=None, help="write every compared case here")
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    data = json.loads(args.oracle.read_text(encoding="utf-8"))
    if args.members:
        overlay_members(data, json.loads(args.members.read_text(encoding="utf-8")))
    counts: Counter[tuple[str, str]] = Counter()
    skips: Counter[str] = Counter()
    all_cases: list[dict[str, Any]] = []
    failed: list[str] = []
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or args.only not in rel:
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
    print(f"{'field':22}" + "".join(f"{k:>14}" for k in kinds))
    for f in FIELDS:
        print(f"{f:22}" + "".join(f"{counts[(f, k)]:>14}" for k in kinds))
    print(
        "compared plots:",
        len(all_cases),
        "| skipped:",
        dict(skips),
        "| import failed:",
        len(failed),
    )
    ls = [c for c in all_cases if c["origin_type"] == "line_symbol"]
    plain = [c for c in ls if not c["symbols_shown"]]
    print(f"line_symbol plots compared: {len(ls)}; Origin draws them without symbols: {len(plain)}")
    n202 = no_size = no_shape = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or args.only not in rel:
            continue
        for page in row["pages"]:
            for layer in page["layers"]:
                for pl in layer["plots"]:
                    if pl["plot_type"] == 202:
                        n202 += 1
                        no_size += not (pl.get("get_size") or 0)
                        no_shape += bool(pl.get("get_size")) and not (pl.get("get_kind") or 0)
    print(
        f"whole oracle: {n202} line+symbol plots; symbol.size 0 (get %C -z): {no_size}; "
        f"shape none with a size: {no_shape}"
    )
    for f in FIELDS:
        shown = [c for c in all_cases if c[f] == "different"][: args.examples]
        for c in shown:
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
