"""The figures half of ``origin_dates``: a page that plots a date column.

A figure dict holds numbers in the DATA units of its axes: the limits, the major step, the
corners of notes, of the
legend, of shades and of drawn shapes. When a column turns from Origin day numbers into epoch
seconds, every one of
them that sits on that axis must turn the same way, or the page draws somewhere else. So a page
is converted as a
whole or not at all:

* each layer's X axis holds one kind (all its curves' X columns are the same converted kind, or
none is), the same for
  Y, and the layers of a page agree on X;
* a figure that holds a key this module does not know to be free of data coordinates is not
understood: the page is
  not converted;
* a column is converted only when EVERY page that plots it converts (``origin_dates.plan``
iterates this to a fixed
  point), because the column has one set of numbers.

A limit or a point is mapped ``(v - 2440587) * 86400``; a step or a width is a difference, ``v *
86400``.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from typing import Any

__all__ = ["DAY", "EPOCH_DAY", "analyse_pages", "convert_figure", "to_seconds"]

EPOCH_DAY = 2440587.0
DAY = 86400.0
Col = tuple[str, str]

#: Figure keys that carry no number in the data units of an axis, whatever they hold.
_INERT = frozenset(
    {
        "name",
        "layer",
        "n_curves",
        "source_hint",
        "x_log",
        "y_log",
        "stack_percent",
        "annotations",
        "x_title",
        "y_title",
        "y2_title",
        "x_title_hidden",
        "y_title_hidden",
        "y2_title_hidden",
        "x_title_auto",
        "y_title_auto",
        "y2_title_auto",
        "plot_title",
        "show_legend",
        "legend_labels",
        "legend_order",
        "legend_unlisted",
        "legend_title",
        "fidelity",
        "frame",
        "page",
        "off_page",
        "saved_preview",
        "text_pt",
        "tick_labels_hidden",
        "tick_number_format",
        "tick_marks",
        "tick_sides",
        "axis_sides",  # the axis lines Origin draws: no axis unit (F-1260)
        "tick_decimals",  # decimal places of the tick labels (F-1262)
        "minor_ticks",
        "page_notes",
        "curve_sheet_notes",
        "curve_sheet_omitted",
        "row_range",
        "drawn_shapes_refused",
        "ref_lines_not_drawn",
        "point_looks_not_drawn",
        "box_marks_not_decoded",
        "data_marks_not_decoded",
        "axes_exchanged",
        "layer_stacked",
        "second_y_pair",  # which figures are one layer (F-1604)
        "second_y_unread",
    }
)
#: Keys this module converts, by the axis their numbers sit on.
_CONVERTED = frozenset(
    {
        "x_from",
        "x_to",
        "x_step",
        "y_from",
        "y_to",
        "y_step",
        "annotation_marks",
        "legend_pos",
        "legend_boxes",
        "region_shades",
        "ref_lines",
        "data_marks",
        "drawn_shapes",
        "stat_brackets",
    }
)
#: Curve keys that do not depend on the units of an axis.
_CURVE_OK = frozenset(
    {
        "book",
        "x",
        "y",
        "xRecorded",
        "secondY",  # which Y axis the plot is on (F-1600): no unit of its own
        "style",
        "lineWidth",
        "symbolSize",
        "color",
        "lineStyle",
        "markerEdge",
        "barFill",
        "barGradient",  # a colour map's direction and 256 colours: no data coordinate (F-1360)
        "barEdge",
        "barEdgeWidth",
        "barPattern",
        "barPatternColor",
        "barPatternWidth",
        "barByPoint",
        "barAlpha",
        "lineFillNotDrawn",  # a flag: an area fill nothing draws (F-1352)
        "fillBetween",  # two colours, an opacity and a plot offset: no data coordinate (F-950)
        "barCluster",
        "dataLabels",  # Origin's per-plot data labels: not drawn yet, no axis unit (F-1250)
        "symbol",
        "markerFill",
        "markerInterior",
        "markerAlpha",
        "markerFillColor",
        "markerEdgeWidth",
        "connect",
    }
)
_PLOT_TYPES = frozenset({"area", "step", "step_pre", "step_mid", "stacked_area"})


def to_seconds(value: float, kind: str) -> float:
    """A point of a ``datetime`` (day number) or ``time`` (day fraction) axis in seconds, 0.1 ms."""
    return round((value - EPOCH_DAY) * DAY if kind == "datetime" else value * DAY, 4)


def _width(value: float, _kind: str) -> float:
    return round(value * DAY, 4)


def _used(figs: Iterable[Mapping[str, Any]]) -> list[tuple[Mapping[str, Any], Col | None, Col]]:
    return [
        (c, (str(c["book"]), str(c["x"])) if c.get("x") else None, (str(c["book"]), str(c["y"])))
        for f in figs
        for c in f.get("curves") or []
        if c.get("book") and c.get("y")
    ]


def _axis_kinds(
    figs: Sequence[Mapping[str, Any]], cand: Mapping[Col, str]
) -> tuple[bool, str | None, str | None, str]:
    """``(understood, x kind, y kind, reason)`` of one page's figures."""
    kinds: dict[str, set[str | None]] = {"x": set(), "y": set()}
    for fig in figs:
        per_layer_x: set[str | None] = set()
        for curve, xc, yc in _used([fig]):
            if any(k in cand for k in (xc, yc) if k) and (
                set(curve) - _CURVE_OK - {"plotType"}
                or curve.get("plotType") not in _PLOT_TYPES | {None}
            ):
                return (
                    False,
                    None,
                    None,
                    "a curve of the page uses a plot kind or option not converted",
                )
            per_layer_x.add(cand.get(xc) if xc else None)
            kinds["y"].add(cand.get(yc))
        if len(per_layer_x) > 1:
            return (
                False,
                None,
                None,
                "a layer plots a date column on X together with a column that is not",
            )
        kinds["x"] |= per_layer_x
        for key, value in fig.items():
            if key in _INERT or key in _CONVERTED or key == "curves":
                continue
            if value not in (None, "", [], {}, False):
                return False, None, None, f"the page holds '{key}', which is not converted"
        if fig.get("coordinates") or fig.get("axes_exchanged"):
            return False, None, None, "a polar or exchanged-axes layer"
    if len(kinds["x"]) > 1:
        return False, None, None, "the layers of the page do not agree on the X axis"
    # one page, several layers: each layer's Y is checked on its own, the set below only detects a
    # mixed layer
    for fig in figs:
        ys = {cand.get(yc) for _c, _x, yc in _used([fig])}
        if len(ys) > 1:
            return (
                False,
                None,
                None,
                "a layer plots a date column on Y together with a column that is not",
            )
    xk = next(iter(kinds["x"]), None)
    return True, xk, None, ""


def analyse_pages(
    figures: Sequence[Mapping[str, Any]], cand: Mapping[Col, str]
) -> tuple[set[Col], dict[str, str]]:
    """``(columns a failing page uses, {page: reason})`` for the candidate columns ``cand``."""
    pages: dict[str, list[Mapping[str, Any]]] = {}
    for f in figures:
        pages.setdefault(str(f.get("name", "")), []).append(f)
    drop: set[Col] = set()
    why: dict[str, str] = {}
    for name, figs in pages.items():
        uses = {c for _cv, xc, yc in _used(figs) for c in (xc, yc) if c is not None and c in cand}
        if not uses:
            continue
        ok, _xk, _yk, reason = _axis_kinds(figs, cand)
        for f in figs:
            if (
                f.get("x_log")
                and any(cand.get(xc) for _c, xc, _y in _used([f]) if xc)
                or (f.get("y_log") and any(cand.get(yc) for _c, _x, yc in _used([f])))
            ):
                ok, reason = False, "a log axis over a date column"
        if not ok:
            drop |= uses
            why[name] = reason
    return drop, why


def _map(
    pairs: Iterable[tuple[Mapping[str, Any], str]],
    fx: Callable[[float], float],
    fy: Callable[[float], float],
) -> list[dict[str, Any]]:
    out = []
    for item, _ in pairs:
        new = dict(item)
        for k in ("x", "x1", "x2"):
            if isinstance(new.get(k), (int, float)) and not isinstance(new.get(k), bool):
                new[k] = fx(float(new[k]))
        for k in ("y", "y1", "y2", "bar"):
            if isinstance(new.get(k), (int, float)) and not isinstance(new.get(k), bool):
                new[k] = fy(float(new[k]))
        out.append(new)
    return out


def convert_figure(fig: Mapping[str, Any], cand: Mapping[Col, str]) -> dict[str, Any]:
    """``fig`` with every number of a converted axis in seconds (the page was understood)."""
    used = _used([fig])
    xk = next((cand[xc] for _c, xc, _y in used if xc and xc in cand), None)
    yk = next((cand[yc] for _c, _x, yc in used if yc in cand), None)
    out = dict(fig)
    ident = float
    px = (lambda v: to_seconds(v, xk)) if xk else ident
    py = (lambda v: to_seconds(v, yk)) if yk else ident
    wx = (lambda v: _width(v, xk)) if xk else ident
    wy = (lambda v: _width(v, yk)) if yk else ident
    for key, f in (
        ("x_from", px),
        ("x_to", px),
        ("x_step", wx),
        ("y_from", py),
        ("y_to", py),
        ("y_step", wy),
    ):
        if isinstance(out.get(key), (int, float)) and not isinstance(out.get(key), bool):
            out[key] = f(float(out[key]))
    if xk and isinstance(out.get("x_from"), (int, float)):
        out["x_is_date"] = True  # a converted date X: ticks start at the axis start
    for key in ("annotation_marks", "region_shades", "data_marks", "drawn_shapes", "stat_brackets"):
        if out.get(key):
            out[key] = _map(((m, "") for m in out[key]), px, py)
    if out.get("ref_lines"):  # a line stands at one value of its own axis (F-1560)
        out["ref_lines"] = [
            {**ln, "value": (px if ln.get("axis") == "x" else py)(float(ln["value"]))}
            if "value" in ln
            else ln
            for ln in out["ref_lines"]
        ]
    if isinstance(out.get("legend_pos"), Mapping):
        (out["legend_pos"],) = _map([(out["legend_pos"], "")], px, py)
    if out.get("legend_boxes"):
        out["legend_boxes"] = [
            {**b, "pos": _map([(b["pos"], "")], px, py)[0]}
            if isinstance(b.get("pos"), Mapping)
            else b
            for b in out["legend_boxes"]
        ]
    return out
