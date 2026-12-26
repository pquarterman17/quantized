"""Loss-aware fidelity assessment for decoded Origin graph records.

The binary decoders intentionally return every record they can identify. This
module builds the presentation contract separately: actionable figures gain a
conservative per-figure assessment, while filtered/internal records survive as
diagnostic summaries in a versioned project manifest. Nothing here mutates or
reduces the pure decoder output.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any, Literal, NotRequired, TypedDict

from quantized.datastruct import DataStruct
from quantized.io.origin_project.curve_style_fill_between import fill_between_undrawn
from quantized.io.origin_project.graph_preview import PreviewDiagnostic
from quantized.io.origin_project.integrity import ContainerIntegrity
from quantized.io.origin_project.opju_curve_token_x import HIDDEN_IN_ORIGIN
from quantized.io.origin_project.opju_second_axis import _coincide

__all__ = [
    "assess_origin_figures",
    "book_source_names",
    "origin_figure_decode_failure",
    "with_data_diagnostics",
]

FidelityStatus = Literal["exact", "best_effort", "reference_only", "unresolved"]


class FigureFidelity(TypedDict):
    status: FidelityStatus
    recovered: list[str]
    omissions: list[str]


class FilteredFigure(TypedDict):
    index: int
    name: str
    layer: int | None
    reason: str


class OriginFidelityManifest(TypedDict):
    version: int
    container: Literal["opj", "opju"]
    status: FidelityStatus
    graph_records_total: int
    graph_records_actionable: int
    graph_records_filtered: int
    omissions: list[str]
    filtered_figures: list[FilteredFigure]
    preview_diagnostics: list[PreviewDiagnostic]
    # Per-dataset reasons behind the DATA omissions (a worksheet dataset or a
    # matrix that was not imported). Present only when there are any.
    data_diagnostics: NotRequired[list[dict[str, str]]]
    # File length vs the size its header records (``integrity.py``); added by
    # ``integrity.apply_container_integrity`` at import time.
    container_integrity: NotRequired[ContainerIntegrity]
    # The ``.opju`` worksheet decode's loss summary
    # (``worksheet_fidelity.worksheet_fidelity_summary``), added at import time.
    worksheet: NotRequired[dict[str, object]]
    # ``.opju`` graph pages present in the file but not recovered as figures
    # (``opju_graph_pages``): their total, and the first pages with Origin's
    # saved image where one is attributable. Added at import time.
    unrecovered_graph_count: NotRequired[int]
    unrecovered_graphs: NotRequired[list[dict[str, object]]]
    # ``.opju`` graphs embedded in a workbook (fit-report / sparkline graphs,
    # ``opju_embedded_graphs``) not recovered: total and the first listed.
    embedded_graph_count: NotRequired[int]
    embedded_graphs: NotRequired[list[dict[str, str]]]


def origin_figure_decode_failure(
    *, container: Literal["opj", "opju"]
) -> OriginFidelityManifest:
    """Manifest used when optional graph decode fails but workbooks survive."""
    return {
        "version": 1,
        "container": container,
        "status": "unresolved",
        "graph_records_total": 0,
        "graph_records_actionable": 0,
        "graph_records_filtered": 0,
        "omissions": ["figure_decode_error"],
        "filtered_figures": [],
        "preview_diagnostics": [],
    }


_ALWAYS_OMITTED = [
    "graphic_objects",
    "rich_text_run_formatting",
    "advanced_axis_types",
]


def book_source_names(books: Iterable[DataStruct]) -> set[str]:
    """Every name a figure's source hint may use for an imported book: its
    Origin short name and its display title (``assess_origin_figures``'s
    ``source_names``)."""
    return {
        str(name)
        for book in books
        for name in (
            book.metadata.get("origin_book", ""),
            book.metadata.get("origin_book_long", ""),
        )
        if name
    }


def _normalized_sources(source_names: Iterable[str]) -> tuple[str, ...]:
    return tuple(s.strip().lower() for s in source_names if s.strip())


def _source_resolves(fig: dict[str, Any], sources: tuple[str, ...]) -> bool:
    hint = str(fig.get("source_hint") or "").strip().lower()
    return bool(hint) and any(hint == s or hint in s or s in hint for s in sources)


def _filter_reason(fig: dict[str, Any], sources: tuple[str, ...]) -> str | None:
    drawn = fig.get("curves") or fig.get("map") or fig.get("ternary") or fig.get("data_marks")
    if drawn or fig.get("curve_sheet_omitted"):  # data_marks: floating bars / arrows (F-233)
        return None
    if _source_resolves(fig, sources):
        # A layer whose curves were all left out is a real user
        # graph: it stays, and its fidelity says why it has no curves.
        return None
    hint = str(fig.get("source_hint") or "").strip()
    return (
        f'source hint "{hint}" did not match an imported workbook'
        if hint
        else "no bound curves or source hint"
    )


_STAT_LAYER_DRAWN = "stat_layer_drawn"  # opju_stat_layer: a layer drawn as a stat panel


def _omitted_reasons(fig: dict[str, Any]) -> list[str]:
    notes = fig.get("curve_sheet_omitted") or []
    drawn = bool(fig.get("stat_layer"))  # the omission stays for older readers; it is no loss here
    return [
        _STAT_LAYER_DRAWN
        if drawn and isinstance(n, dict) and n.get("reason") == "stat_layer_in_multi_layer_page"
        else (str(n.get("reason", "")) if isinstance(n, dict) else "")
        for n in notes
    ]


# `.opju` curves left out (`curve_sheet_omitted`), by what is not proven.
# The per-curve detail rides on the figure. Only a sheet that is NOT proven
# is `curve_sheet_unresolved`; most omissions are on a proven sheet.
_SHEET_UNPROVEN = frozenset({"sheet_unknown", "x_sheet_unproven"})  # opju_curve_sheets
_ERROR_BAR_PLOT = "error_bar_plot"  # opju_error_bars: an error-bar plot not attached
# opju_error_bars: an error-bar plot naming no curve of its layer (Origin draws nothing)
_ERROR_BAR_NO_CURVE = "error_bar_no_curve"
_ERROR_FIELDS = ("yErr", "yErrPlus", "xErr", "xErrPlus")  # opju_error_bars: bars on a curve


def _left_out_codes(reasons: list[str]) -> list[str]:
    """Fidelity codes for a figure's omitted curves. A plot Origin itself
    hides (`hidden_in_origin`), or an error-bar plot it draws nothing for
    (`error_bar_no_curve`), is not a loss."""
    codes = []
    if any(r in _SHEET_UNPROVEN for r in reasons):
        codes.append("curve_sheet_unresolved")
    if _ERROR_BAR_PLOT in reasons:
        codes.append("error_bar_plots")
    not_lost = {HIDDEN_IN_ORIGIN, _ERROR_BAR_PLOT, _ERROR_BAR_NO_CURVE, _STAT_LAYER_DRAWN}
    if any(r not in _SHEET_UNPROVEN | not_lost for r in reasons):
        codes.append("curves_left_out")  # X, rows, plot kind or data not proven
    return codes


def _recovered_groups(fig: dict[str, Any]) -> list[str]:
    recovered = ["axis_ranges", "axis_scales"]
    if fig.get("saved_preview"):
        recovered.append("saved_graph_preview")
    if fig.get("curves"):
        recovered.extend(("curve_bindings", "curve_order"))
    if fig.get("map") or fig.get("ternary"):  # opju_map_plots
        recovered.append("map_binding")
    if fig.get("stat_layer"):  # opju_stat_layer: a violin layer of a multi-layer page
        recovered.append("stat_layer")
    if fig.get("map_scale"):  # opju_map_scale: levels and colours
        recovered.append("map_scale")
    if fig.get("map_colorbar_of"):  # opju_map_colorbar: the layer is the bar of its page's map
        recovered.append("map_colorbar")
    if fig.get("x_title") is not None or fig.get("y_title") is not None:
        recovered.append("axis_titles")
    if fig.get("legend_labels"):
        recovered.append("legend_labels")
    if fig.get("legend_title"):
        recovered.append("legend_title")
    if fig.get("annotation_marks"):
        recovered.append("positioned_annotations")
    if fig.get("region_shades"):
        recovered.append("region_shades")
    # opju_ref_lines (F-1560); "layer": lines of a layer the plot cannot carry (_lines_not_carried)
    if fig.get("ref_lines") and "layer" not in fig.get("ref_lines_not_drawn", ()):
        recovered.append("reference_lines")
    if fig.get("drawn_shapes"):  # opju_drawn_shapes: lines, arrows, rectangles, ellipses
        recovered.append("drawn_objects")
    if fig.get("frame") and fig.get("page"):
        recovered.append("layer_geometry")
    if HIDDEN_IN_ORIGIN in _omitted_reasons(fig):
        # plots hidden in Origin, left out as `hidden_in_origin` (decoded:
        # `opju_curve_token_x.token_hidden`); each one rides on the figure
        recovered.append("curve_visibility")
    curves = fig.get("curves")
    if isinstance(curves, list) and curves:
        if any(isinstance(c, dict) and c.get("style") for c in curves):
            recovered.append("curve_style")
        if any(isinstance(c, dict) and c.get("color") for c in curves):
            recovered.append("curve_color")
        if any(isinstance(c, dict) and c.get("symbol") for c in curves):
            recovered.append("marker_shape")
        if any(isinstance(c, dict) and c.get("lineWidth") for c in curves):
            recovered.append("line_width")
        if any(isinstance(c, dict) and c.get("symbolSize") for c in curves):
            recovered.append("symbol_size")
        if any(isinstance(c, dict) and c.get("style") == "line_symbol" for c in curves):
            recovered.append("line_symbol_mode")
        if any(isinstance(c, dict) and any(c.get(k) for k in _ERROR_FIELDS) for c in curves):
            recovered.append("error_bars")  # opju_error_bars: plot -> its curve's bars
    return recovered


# the plot types a layer of one of which opens on the Stat Stage (lib/originFigureSelection)
_STAT_KINDS = frozenset(
    {"histogram", "box", "violin", "half_violin", "strip", "paired", "ridgeline",
     "marginal", "qq", "pareto"}  # fmt: skip
)


def _statistics_layer(fig: dict[str, Any]) -> bool:
    """Whether the app draws this layer's plot itself (the Stat Stage or a statistics panel), so
    a reference line across it is not drawn (a line on the frame's edge is the plot's own frame)."""
    if fig.get("stat_layer") or fig.get("bar_categories"):
        return True
    curves = fig.get("curves") or []
    kinds = {c.get("plotType") for c in curves if isinstance(c, dict)}
    if len(kinds) != 1:
        return False
    kind = kinds.pop()
    return kind in _STAT_KINDS or (kind == "column" and bool(fig.get("bar_layout")))


def _lines_not_carried(figures: list[dict[str, Any]]) -> set[int]:
    """The indices of the layers whose reference lines the app does not draw: statistics layers,
    X and Y exchanged,
    the upper layer of a top-X pair (``lib/originOverlayFigure.ts``), or a third or higher Y axis
    (``lib/originMultiYLayers.ts``). The apply names the same layers when the page is opened."""
    pages: dict[str, list[int]] = {}
    for i, fig in enumerate(figures):
        pages.setdefault(str(fig.get("name")), []).append(i)
    out: set[int] = set()
    for family in pages.values():
        family.sort(key=lambda i: figures[i].get("layer") or 1)
        host = figures[family[0]]
        for place, i in enumerate(family):
            fig = figures[i]
            if not fig.get("ref_lines"):
                continue
            a, b = host.get("frame"), fig.get("frame")
            stacked = bool(place and a and b and _coincide(a, b))
            same_x, same_y = (
                all(host.get(f"{ax}_{end}") == fig.get(f"{ax}_{end}") for end in ("from", "to"))
                for ax in ("x", "y")
            )
            top_x = len(family) == 2 and same_y and not same_x
            third_y = place >= 2 and not same_y and "y" not in fig.get("tick_labels_hidden", ())
            across = _statistics_layer(fig) and any("edge" not in ln for ln in fig["ref_lines"])
            if across or fig.get("axes_exchanged") or (stacked and (top_x or third_y)):
                out.add(i)
    return out


def _figure_fidelity(fig: dict[str, Any]) -> FigureFidelity:
    omissions = list(_ALWAYS_OMITTED)
    if not fig.get("saved_preview"):
        omissions.append("saved_graph_preview")
    curves = fig.get("curves")
    if not curves and not (fig.get("map") or fig.get("ternary")):
        omissions.append("exact_curve_bindings")
    elif isinstance(curves, list):
        if any(not isinstance(c, dict) or not c.get("style") for c in curves):
            omissions.append("some_curve_styles")
        if any(not isinstance(c, dict) or not c.get("color") for c in curves):
            omissions.append("some_curve_colors")
    if not (fig.get("frame") and fig.get("page")):
        omissions.append("layer_geometry")
    if fig.get("y_log") and isinstance(curves, list) and any(
        isinstance(c, dict) and c.get("yOffset") for c in curves
    ):
        # F-450: drawn on a linear Y axis; on a log axis Origin's unit is not proven
        omissions.append("curve_offset_not_drawn")
    if isinstance(curves, list) and any(
        isinstance(c, dict)
        and ((c.get("barFill") == "gradient" and not c.get("barGradient")) or c.get("barByPoint"))
        for c in curves
    ):
        # a gradient nothing read (a colour map or a lightness ramp that decodes is drawn: F-1360,
        # F-1390) / a colour per point (curve_style_bar)
        omissions.append("bar_fill_not_decoded")
    flagged = isinstance(curves, list) and any(
        isinstance(c, dict) and c.get("lineFillNotDrawn") for c in curves
    )
    if flagged or fill_between_undrawn(fig):
        # Fill Area Under Curve, not the between-plots one (F-1352), or a between-plots fill whose
        # plots the canvas cannot band together: several books, a curve left out (F-1361)
        omissions.append("line_fill_not_drawn")
    if fig.get("off_page"):
        omissions.append("off_page_layer")  # lies wholly outside its page: not drawn as a panel
    if fig.get("layers_not_read"):  # another layer of the page (opju_unread_layers)
        omissions.append("layers_not_read")
    if fig.get("curve_sheet_notes"):
        # The per-curve detail is the figure's own `curve_sheet_notes`; the
        # frontend words it against the books that were actually imported.
        omissions.append("curve_sheet_mismatch")
    omissions.extend(_left_out_codes(_omitted_reasons(fig)))
    # opju_special_ticks (F-1701): labels typed on single ticks that are not drawn, by axis
    omissions.extend(f"typed_tick_labels_{s}" for s in fig.get("typed_ticks_not_drawn") or ())
    omissions.extend(f"custom_number_format_{s}" for s in fig.get("number_format_not_drawn") or ())
    if fig.get("second_y_unread"):  # opju_second_axis: attached curves, scale not read
        omissions.append("second_axis_curves_drawn_on_first_scale")
    if fig.get("marker_encoding_not_decoded"):
        # bubble / colour-mapped scatter: X/Y drawn, size/colour map not
        # (`opju_layer_kind`)
        omissions.append("marker_encoding_not_decoded")
    for note in (
        "histogram_bins_not_decoded", "box_marks_not_decoded", "marker_scale_not_decoded",
        "map_scale_not_decoded", "map_plot_not_decoded",  # opju_map_plots
        "bar_width_not_decoded", "bar_marks_not_decoded",  # opju_hist_cumulative / opju_bar_kinds
        "pie_marks_not_decoded",  # opju_pie: theme colours, percent labels
        "data_marks_not_decoded",  # opju_float_vector: bar colours, arrowheads
        "script_objects_not_drawn",  # LabTalk buttons (figure_layers._is_script_object)
        "axis_scale_not_drawn",  # opju_scale_wire: a scale type the app cannot draw (F-831)
        "scale_marks_not_drawn",  # opju_scale_wire: objects placed on a non-linear axis
        "drawn_shapes_refused",  # opju_drawn_shapes: an object the app cannot draw as Origin does
        "box_whisker_rule_differs",  # opju_stat_box_settings: a box range / style the stage lacks
        "box_quantile_not_read",  # opju_stat_box_settings: linear quartiles, Origin's rule unread
        "legend_unmatched",  # opju_plot_numbers: captions not read, curves keep column names
        "point_looks_not_drawn",  # opju_special_points: a point with a symbol of its own
        "ref_lines_not_drawn",  # opju_ref_lines: a formula line, a filled band, an unread table
    ):
        if fig.get(note):  # drawn with quantized's own bins / box marks (`opju_stat_plots`)
            omissions.append(note)
    out: FigureFidelity = {
        # No current decoder proves every visual property, so "exact" is
        # deliberately reserved for a future preview/oracle comparison gate.
        "status": "best_effort",
        "recovered": _recovered_groups(fig),
        "omissions": omissions,
    }
    return out


def assess_origin_figures(
    figures: list[dict[str, Any]],
    *,
    container: Literal["opj", "opju"],
    source_names: Iterable[str] = (),
    preview_diagnostics: list[PreviewDiagnostic] | None = None,
) -> tuple[list[dict[str, Any]], OriginFidelityManifest]:
    """Return actionable annotated figures plus a loss-aware project manifest."""
    actionable: list[dict[str, Any]] = []
    filtered: list[FilteredFigure] = []
    project_omissions: set[str] = set()
    sources = _normalized_sources(source_names)
    uncarried = _lines_not_carried(figures)
    for index, fig in enumerate(figures):
        reason = _filter_reason(fig, sources)
        if reason is not None:
            layer = fig.get("layer")
            filtered.append(
                {
                    "index": index,
                    "name": str(fig.get("name") or "SYSTEM"),
                    "layer": int(layer) if isinstance(layer, int) else None,
                    "reason": reason,
                }
            )
            continue
        if index in uncarried:
            said = {*fig.get("ref_lines_not_drawn", ()), "layer"}
            fig = {**fig, "ref_lines_not_drawn": sorted(said)}
        fidelity = _figure_fidelity(fig)
        project_omissions.update(fidelity["omissions"])
        actionable.append({**fig, "fidelity": fidelity})

    if not figures:
        project_omissions.add("no_graph_records")
    elif filtered:
        project_omissions.add("filtered_internal_graph_records")
    status: FidelityStatus = "best_effort" if actionable else "unresolved"
    manifest: OriginFidelityManifest = {
        "version": 1,
        "container": container,
        "status": status,
        "graph_records_total": len(figures),
        "graph_records_actionable": len(actionable),
        "graph_records_filtered": len(filtered),
        "omissions": sorted(project_omissions),
        "filtered_figures": filtered,
        "preview_diagnostics": preview_diagnostics or [],
    }
    return actionable, manifest


def with_data_diagnostics(
    manifest: OriginFidelityManifest, diagnostics: object
) -> OriginFidelityManifest:
    """Fold a reader's DATA diagnostics into the project manifest.

    The graph assessment above knows nothing about worksheet or matrix
    data; a reader that omitted a dataset says so in
    ``metadata["origin_data_diagnostics"]`` (``{"omissions": [one line per
    kind of loss], "details": [{category, dataset, reason}]}`` — see
    ``opj_scan.summarize_problems``). Each omission line joins the
    manifest's ``omissions`` (so every surface that lists what was not
    recovered lists it), the details ride along as ``data_diagnostics``.
    Anything not shaped like that is ignored; a clean read returns
    ``manifest`` itself, unchanged.
    """
    if not isinstance(diagnostics, dict):
        return manifest
    lines = [x for x in diagnostics.get("omissions") or [] if isinstance(x, str) and x]
    details = [
        {str(k): str(v) for k, v in item.items()}
        for item in diagnostics.get("details") or []
        if isinstance(item, dict)
    ]
    if not lines and not details:
        return manifest
    out: OriginFidelityManifest = {**manifest}
    out["omissions"] = sorted({*manifest["omissions"], *lines})
    if details:
        out["data_diagnostics"] = details
    return out
