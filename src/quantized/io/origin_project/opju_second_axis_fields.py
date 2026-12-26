"""What happens to every field of a figure when its layer is split into one layer per Y scale
(``opju_second_axis``), stated in one table (F-1604).

The HOST half keeps the layer's number: the one Origin draws on the left, and the only one whose
legend box, shapes and notes the app draws as the page's own. The FIRST half holds the curves of the
first scale (the host, except where the second scale is on the left). A field that is in neither
table refuses the split: ``tests/test_io_origin_second_axis_fields.py`` walks the decoders and fails
on a key without an entry. Pure library: dicts in, dicts out.
"""

from __future__ import annotations

import math
import re
from typing import Any

__all__ = ["CURVE_FIELDS", "FIELDS", "halves", "refusal", "same_scale"]

SHARED = "the same in both halves"
SCALE = "the Y range: the second half takes the second scale's"
TITLE = "the Y title: each half takes its own side's"
PRIMARY_Y = "read for the first Y axis only: the second half drops the y entry"
SIDES = "a per-side value: each half takes its own side's"
CURVES = "follows the curves: filtered and renumbered"
HOST = "the host half only"
PLACED = "the host half only, restated on its scale"
FIRST = "the first half only, in whose units it is placed"
NOTE = "a note, told once, on the host half"
SET = "set by the split"
ALL_ATTACHED = "refuses the split unless every curve is attached"
REFUSE = "refuses the split"

_BY_TREATMENT: dict[str, str] = {
    SHARED: """name frame page off_page x_from x_to x_log x_step x_title x_title_hidden x_title_auto
        x_scale_type axis_sides tick_sides tick_marks tick_labels_hidden element_scale source_hint
        saved_preview second_y_pair
        fidelity layer_stacked stack_percent xy_text_bars xy_column_bars
        bars_beneath_lines show_legend row_range layers_joined
        x_title_curve""",
    SCALE: "y_from y_to y_step y_log",
    TITLE: """y_title y2_title y_title_hidden y2_title_hidden y_title_auto y2_title_auto""",
    PRIMARY_Y: "minor_ticks tick_decimals tick_number_format tick_names typed_ticks",
    SIDES: "tick_label_divide text_pt",
    CURVES: "curves legend_labels legend_unlisted legend_order n_curves curve_sheet_notes",
    HOST: "legend_title legend_above legend_columns plot_title page_notes",
    PLACED: "legend_pos drawn_shapes region_shades data_marks",
    FIRST: "annotations annotation_marks ref_lines",
    NOTE: """curve_sheet_omitted drawn_shapes_refused bar_marks_not_decoded bar_width_not_decoded
        box_marks_not_decoded box_quantile_not_read box_whisker_rule_differs data_marks_not_decoded
        map_plot_not_decoded map_scale_not_decoded marker_scale_not_decoded pie_marks_not_decoded
        axis_scale_not_drawn scale_marks_not_drawn marker_encoding_not_decoded
        histogram_bins_not_decoded script_objects_not_drawn ref_lines_not_drawn
        point_looks_not_drawn legend_unmatched layers_not_read typed_ticks_not_drawn
        number_format_not_drawn""",
    SET: "layer second_y second_y_unread",
    ALL_ATTACHED: "legend_boxes bar_layout",
    REFUSE: """axes_exchanged bar_categories bin_x bin_y box_look coordinates hist_bins hist_side
        hist_stacked histogram_source map map_colorbar_of map_colorbar_title map_scale
        marginal_strip marginal_strip_right pair_line pareto_bar_color pareto_centre_line
        pareto_keep_order pareto_line_color pareto_line_dash pareto_right_max pareto_right_title
        pareto_table pareto_text_pt pie qq ridge stat_box stat_boxes_at_k stat_brackets
        stat_group_pitch stat_group_row stat_header_band stat_label_prefix stat_label_row
        stat_layer stat_right_y stat_right_y_range ternary y_scale_type""",
}
FIELDS: dict[str, str] = {k: how for how, keys in _BY_TREATMENT.items() for k in keys.split()}

# A curve's own keys. SELF travels with the curve; the others name or count other curves.
SELF = "travels with its curve"
PARTNER = "fills to another plot: the partner must be in the same half"
GROUP = "placed against its group: the group must be in one half"
LINEAR = "an offset in data units of a linear axis: not moved to a log scale"
BINS = "a histogram series: refuses the split"
CURVE_FIELDS: dict[str, str] = {
    **dict.fromkeys(
        """barAlpha barByPoint barEdge barEdgeWidth barFill barGradient barPattern barPatternColor
        barPatternWidth book boxAlpha boxEdge boxEdgeWidth boxFill color colorBy connect dataLabels
        dropColor dropLines dropWidth errBand lineFillNotDrawn lineStyle lineWidth markerAlpha
        markerEdge markerEdgeWidth markerFill markerFillColor markerInterior plotType rowFilter rows
        secondY sizeBy style symbol symbolSize vector x xErr xErrMinus xErrPlus xRecorded xRows
        xStart xStep y yErr yErrMinus yErrPlus function""".split(),
        SELF,
    ),
    "fillBetween": PARTNER,
    "barSide": GROUP,
    "barStack": GROUP,
    "barCluster": SELF,  # its own bar width (SeriesStyle.barWidth)
    "plotGroup": SELF,  # scratch of opju_bar_kinds, which has run by now
    "yOffset": LINEAR,
    "histBins": BINS,
}
# plot types the app draws from the whole layer (the Stat Stage), or stacked on the plots before
_WHOLE_LAYER = frozenset(
    "histogram box violin strip half_violin paired ridgeline marginal qq pareto pie".split()
)
_STACKED = frozenset(("stacked_area", "stacked_bar"))


def same_scale(
    a: tuple[float, float, bool], b: tuple[float, float, bool]
) -> bool:  # lib/originSameRange.ts
    """Whether two ``(from, to, log)`` axes are the same one, as the app decides it."""
    if a[2] != b[2]:
        return False
    log = a[2] and min(a[0], a[1], b[0], b[1]) > 0
    a0, a1, b0, b1 = (math.log10(v) if log else v for v in (a[0], a[1], b[0], b[1]))
    if not all(math.isfinite(v) for v in (a0, a1, b0, b1)):
        return False
    tol = 1e-6 * min(abs(a1 - a0), abs(b1 - b0))
    return abs(a0 - b0) <= tol and abs(a1 - b1) <= tol


def refusal(fig: dict[str, Any], scale: dict[str, Any]) -> bool:
    """Whether splitting ``fig`` would lose something the app draws of it as one layer."""
    curves = fig.get("curves") or []
    every = all(c.get("secondY") for c in curves)
    for key, value in fig.items():
        how = FIELDS.get(key)
        if how is None:
            return True
        if value and (how is REFUSE or (how is ALL_ATTACHED and not every)):
            return True
    if any(k not in CURVE_FIELDS for c in curves for k in c):
        return True
    if scale["log"] and any(c.get("secondY") and c.get("yOffset") for c in curves):
        return True
    if every:
        return False  # one layer, on the second scale
    first = [c for c in curves if not c.get("secondY")]
    second = [c for c in curves if c.get("secondY")]

    def both(test: Any) -> bool:
        return any(map(test, first)) and any(map(test, second))

    # the doubled Y axis needs both layers on one frame, and draws a column once
    return (
        fig.get("frame") is None
        or bool(
            {(c.get("book"), c.get("y")) for c in first}
            & {(c.get("book"), c.get("y")) for c in second}
        )
        or any(c.get("plotType") in _WHOLE_LAYER or c.get("histBins") for c in curves)
        or both(lambda c: c.get("plotType") in _STACKED)
        or any(both(lambda c, k=k: c.get(k)) for k, how in CURVE_FIELDS.items() if how is GROUP)
        or _fill_crosses(fig)
        or _caption_crosses(fig)
    )


def _fill_crosses(fig: dict[str, Any]) -> bool:
    curves = fig.get("curves") or []
    for i, curve in enumerate(curves):
        fill = curve.get("fillBetween")
        if not fill:
            continue
        partner = fill.get("partner")
        if partner:
            found = [
                c for c in curves if (c.get("book"), c.get("y")) == (partner["book"], partner["y"])
            ]
            if not found or any(c.get("secondY") != curve.get("secondY") for c in found):
                return True
        else:  # the k-th plot after it, by position
            j = i + (fill.get("offset") or 1)
            between = curves[i : j + 1]
            if (
                fig.get("curve_sheet_omitted")
                or j >= len(curves)
                or any(c.get("secondY") != curve.get("secondY") for c in between)
            ):
                return True
    return False


_PLOT_CODE = re.compile(r"%\((\d+)\)")  # lib/originCurveText.ts LEGEND_CODE_RE


def _caption_crosses(fig: dict[str, Any]) -> bool:
    """Whether a curve's legend caption names a plot of the other half (``%(n)``)."""
    curves = fig.get("curves") or []
    for i, label in enumerate((fig.get("legend_labels") or [])[: len(curves)]):
        for n in _PLOT_CODE.findall(label):
            j = int(n) - 1
            if 0 <= j < len(curves) and curves[j].get("secondY") != curves[i].get("secondY"):
                return True
    return False


def halves(fig: dict[str, Any], scale: dict[str, Any]) -> list[dict[str, Any]]:
    """The layer(s) of a figure :func:`refusal` let through: ``[host]`` or ``[host, other]``."""
    curves = fig.get("curves") or []
    if all(c.get("secondY") for c in curves):
        return [_half(fig, scale, True, host=True, alone=True)]
    host_second = bool(scale.get("left"))
    # the mark lets the app keep the two together where their page cannot be drawn as panels
    pair = {**fig, "second_y_pair": True}
    return [
        _half(pair, scale, host_second, host=True),
        _half(pair, scale, not host_second, host=False),
    ]


def _half(
    fig: dict[str, Any],
    scale: dict[str, Any],
    second: bool,
    *,
    host: bool,
    alone: bool = False,
) -> dict[str, Any]:
    curves = fig.get("curves") or []
    keep = [i for i, c in enumerate(curves) if bool(c.get("secondY")) is second]
    new = {**fig, "curves": [curves[i] for i in keep]}
    _follow_curves(new, fig, keep, host)
    _own_side(new, fig, scale, second)
    for key in list(new):
        how = FIELDS[key]
        if key in ("legend_pos", "legend_title", "page_notes") and not host:
            new[key] = None if key == "legend_pos" else type(new[key])()  # one legend, one note
        elif how in (HOST, NOTE, PLACED) and not host:
            del new[key]
        elif how is FIRST and second and not alone:
            del new[key]
        elif how is PLACED and second and new[key]:
            moved = _moved([new[key]] if key == "legend_pos" else new[key], fig, scale)
            new[key] = (moved[0] if moved else None) if key == "legend_pos" else moved
        elif how is FIRST and second and key == "annotation_marks":
            new[key] = _moved(new[key], fig, scale)
        elif how is FIRST and second and key == "ref_lines":
            new[key] = _moved_lines(new[key], fig, scale)
    if second and new.get("legend_boxes"):  # only when the whole layer is attached
        new["legend_boxes"] = [
            {**box, "pos": _moved([box["pos"]], fig, scale)[0]} for box in new["legend_boxes"]
        ]
    new.setdefault("annotations", [])
    return new


def _follow_curves(new: dict[str, Any], fig: dict[str, Any], keep: list[int], host: bool) -> None:
    """The fields that count the layer's plots, restated for the ``keep`` ones."""
    curves = fig.get("curves") or []
    place = {old: n for n, old in enumerate(keep)}
    labels = fig.get("legend_labels") or []
    if labels:
        full = [*labels, *[""] * (len(curves) - len(labels))]
        new["legend_labels"] = [
            _PLOT_CODE.sub(
                lambda m: f"%({place.get(int(m.group(1)) - 1, int(m.group(1)) - 1) + 1})", full[i]
            )
            for i in keep
        ]
    for key in ("legend_unlisted", "legend_order"):
        if key in new:
            mine = [place[i] for i in new.pop(key) if i in place]
            if key == "legend_unlisted":
                mine.sort()
            if mine:
                new[key] = mine
    if new.get("curve_sheet_notes"):  # each with its curve; one that names none, on the host
        theirs = {(c.get("book"), c.get("y")) for i, c in enumerate(curves) if i not in place}
        mine_ = {(c.get("book"), c.get("y")) for c in new["curves"]}
        new["curve_sheet_notes"] = [
            n
            for n in new["curve_sheet_notes"]
            if (n.get("book"), n.get("y")) in mine_
            or (host and (n.get("book"), n.get("y")) not in theirs)
        ]
        if not new["curve_sheet_notes"]:
            del new["curve_sheet_notes"]
    if fig.get("n_curves") and len(keep) != len(curves):
        away = len(curves) - len(keep)
        new["n_curves"] = fig["n_curves"] - away if host else len(keep)


def _own_side(
    new: dict[str, Any], fig: dict[str, Any], scale: dict[str, Any], second: bool
) -> None:
    """The Y range, title, factor, sizes and number looks of this half's own axis."""
    divide = fig.get("tick_label_divide") or {}
    if not second:
        title, hidden = fig.get("y_title", ""), fig.get("y_title_hidden")
        auto, factor = fig.get("y_title_auto"), divide.get("left")
    else:
        title, hidden = fig.get("y2_title", ""), fig.get("y2_title_hidden")
        auto, factor = fig.get("y2_title_auto"), divide.get("right", divide.get("left"))
        new.update(y_from=scale["from"], y_to=scale["to"], y_step=scale["step"])
        new["y_log"] = scale["log"]
        for key in (
            "minor_ticks", "tick_decimals", "tick_number_format", "tick_names", "typed_ticks"
        ):
            if key in new:  # only the first axis was read
                own = {k: v for k, v in (new.pop(key) or {}).items() if k != "y"}
                if own:
                    new[key] = own
        pt = fig.get("text_pt")
        if pt:
            right = {
                k: pt[f] for k, f in (("y_title", "y2_title"), ("tick_y", "tick_y2")) if f in pt
            }
            new["text_pt"] = {**pt, **right}
    new.update(y_title=title, y2_title="")
    for key in ("y_title_hidden", "y2_title_hidden", "y_title_auto", "y2_title_auto"):
        new.pop(key, None)
    if auto:
        new["y_title_auto"] = auto
    if hidden:  # only on Origin's proof; an empty title is labelled from the data
        new.update(y_title_hidden=True, y2_title_hidden=True)
    x_sides = {k: v for k, v in divide.items() if k in ("bottom", "top")}
    new.pop("tick_label_divide", None)
    if x_sides or factor is not None:
        new["tick_label_divide"] = {**x_sides, **({} if factor is None else {"left": factor})}


def _moved(
    items: list[dict[str, Any]], fig: dict[str, Any], scale: dict[str, Any]
) -> list[dict[str, Any]]:
    """``items`` (shapes, marks, places) restated from the layer's first Y scale to its second, so
    they stay where Origin draws them. An item with no place on a log scale is dropped."""
    a, b, log_in = fig["y_from"], fig["y_to"], fig["y_log"]
    c, d, log_out = scale["from"], scale["to"], scale["log"]

    def move(v: float) -> float:
        u, lo, hi = (math.log10(x) if log_in else x for x in (v, a, b))
        low, high = (math.log10(x) if log_out else x for x in (c, d))
        w = low + (u - lo) / (hi - lo) * (high - low)
        return float(10**w if log_out else w)

    out = []
    for item in items:
        try:
            new: dict[str, Any] = dict(item)
            new.update({k: move(item[k]) for k in ("y", "y1", "y2") if k in item})
            if "pts" in item:
                new["pts"] = [[x, move(y)] for x, y in item["pts"]]
        except (ValueError, ZeroDivisionError, OverflowError):
            continue
        out.append(new)
    return out


def _moved_lines(
    lines: list[dict[str, Any]], fig: dict[str, Any], scale: dict[str, Any]
) -> list[dict[str, Any]]:
    """The reference lines of a layer drawn on its second Y scale alone. A Y line stands on the
    FIRST scale (Origin's ``DimRefLines/RefLines1``; the second scale has a list of its own,
    ``RefLines2``), so it is restated to stay where Origin draws it; an X line stays."""
    out = []
    for line in lines:
        if line.get("axis") != "y" or "edge" in line:  # a frame line stays on the frame
            out.append(line)
        elif moved := _moved([{"y": line["value"]}], fig, scale):
            out.append({**line, "value": moved[0]["y"]})
    return out
