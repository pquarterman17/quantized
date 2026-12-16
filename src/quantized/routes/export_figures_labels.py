"""Legend/axis label resolution for the figure-export routes (BUG-014).

Split out of ``routes.export_figures`` along its own seam, to stay under the
500-line god-module ceiling and because this is a self-contained question:
given the resolved series and the request's presentation fields, what text
does each series -- and each solo axis -- carry?

Route layer, deliberately: the only thing here that is not pure string work
is reading ``FigureRequest.series_styles``, which is a list of LOOSE dicts
(see that field's own doc: an unrecognized value must degrade, never 422 the
whole export), i.e. raw wire shape. The actual composition rule lives one
layer down in ``calc.figure_labels.series_display_name``, so the renderer
and every route share one definition of "label (unit), unless the user
renamed it".

BUG-014 in one line: a legend rename used to ride the wire as a rewritten
``dataset.labels[ch]``, and the backend appended the channel's unit to it a
second time ("Loop 1" -> "Loop 1 (au)"). The rename now rides its own
per-series presentation field, ``series_styles[i].legend``, and the wire's
``dataset`` keeps the DATA's labels and units -- a rename is a presentation
choice, not a data edit.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import replace
from typing import Any

from quantized.calc.axis_categories import XAxisKind
from quantized.calc.figure_bar_kinds import percent_title
from quantized.calc.figure_excluded import EXCLUDED_SUFFIX
from quantized.calc.figure_labels import (
    overlays_sheets,
    series_display_name,
    shared_axis_title,
    strip_sheet,
)
from quantized.calc.plot_log_offsets import log_offset_decades, log_offset_suffix
from quantized.calc.plotting import PlotSeries, _resolve
from quantized.datastruct import DataStruct

__all__ = [
    "derived_axis_label",
    "legend_unit_on_axis",
    "series_legends",
    "series_names",
    "channel_axis_title",
    "solo_axis_label",
]


def series_legends(
    series_styles: Sequence[Mapping[str, Any] | None] | None,
    count: int,
) -> list[str | None]:
    """Each plotted series' legend override, aligned 1:1 with ``y_keys``.

    ``series_styles`` is the request's per-series presentation list (the same
    list ``color``/``width``/``line``/``marker`` ride). ``None`` for a series
    with no override -- which is every series of every request that predates
    BUG-014, so the derived "label (unit)" stays the default.

    A non-string ``legend`` is dropped rather than raising, matching the
    degrade-gracefully contract the rest of that dict already follows
    (``calc.plotting.resolve_style_channels``: "an export must never 500 on a
    bad style hint").
    """
    out: list[str | None] = [None] * count
    if not series_styles:
        return out
    for i, spec in enumerate(series_styles[:count]):
        if not spec:
            continue
        legend = spec.get("legend")
        if isinstance(legend, str):
            out[i] = legend
    return out


def legend_unit_on_axis(
    metadata: Mapping[str, Any] | None, series: Sequence[PlotSeries]
) -> bool:
    """UX8-C: the dataset's display-only flag that its legend omits the unit.

    The frontend's linked-graph assembly (``lib/linkedCurves.ts``) sets
    ``metadata["legend_unit_on_axis"] = True`` when every curve shares one
    unit; the on-screen legend then reads "MH_010K", not "MH_010K (emu)"
    (``lib/legendUnitOnAxis.ts``), because the Y title carries the unit. The
    data's units are untouched. Only a literal ``True`` counts, and only while
    every exported ``series`` really shares one non-empty unit: the flag can
    outlive its curves (a duplicated graph keeps the metadata, then gains a
    column in another unit), exactly the re-check the screen makes."""
    if metadata is None or metadata.get("legend_unit_on_axis") is not True:
        return False
    units = {s.unit for s in series}
    return len(units) == 1 and next(iter(units)) != ""


def series_names(
    series: Sequence[PlotSeries],
    legends: Sequence[str | None],
    *,
    unit_on_axis: bool = False,
) -> list[str]:
    """The legend text for every resolved series, in display order.

    ``unit_on_axis`` (``legend_unit_on_axis``) drops the unit from an
    UN-renamed series' derived name; a rename is still used verbatim."""
    return [
        series_display_name(
            s.label, "" if unit_on_axis else s.unit, legends[i] if i < len(legends) else None
        )
        for i, s in enumerate(series)
    ]


def apply_offset_disclosure_to_renames(
    names: Sequence[str],
    legends: Sequence[str | None],
    log_offsets: Sequence[object] | None,
) -> list[str]:
    """P2.3 review finding 6: ``series_display_name`` uses a RENAMED legend
    verbatim, so the log-offset disclosure ``calc.plot_log_offsets.
    apply_log_offsets`` already appended to the auto-derived label (before
    ``series_names`` resolved it) never reaches a series a user renamed --
    the export would hide the very offset it drew. Append the SAME suffix
    to a renamed series' resolved name too; an un-renamed series already
    carries it via its label, so this touches only the ones
    ``series_display_name`` used verbatim."""
    if not log_offsets:
        return list(names)
    return [
        name + log_offset_suffix(log_offset_decades(log_offsets[i]))
        if i < len(legends) and legends[i] is not None and i < len(log_offsets)
        else name
        for i, name in enumerate(names)
    ]


def y_title_series(series: Sequence[PlotSeries], kinds: Sequence[XAxisKind]) -> list[PlotSeries]:
    """The curves as their Y titles read them: on a date or clock axis (``kinds[s.axis]``: the left
    Y, Y2, then each Y3+) the raw "s" is no unit of its ticks (as on X, ``x_title_unit``; on screen
    ``lib/dateAxisUnit.ts``). The legend keeps its own names."""

    def hide(s: PlotSeries) -> bool:
        k = kinds[s.axis] if 0 <= s.axis < len(kinds) else None
        return bool(k and (k.is_datetime or k.is_clock) and s.unit == "s")

    return [replace(s, unit="") if hide(s) else s for s in series]


def derived_axis_label(explicit: str | None, label: str, unit: str) -> str:
    """An explicit caller override wins; otherwise derive "label (unit)"."""
    return explicit if explicit is not None else series_display_name(label, unit)


def solo_axis_label(
    explicit: str | None,
    names: Sequence[str],
    series: Sequence[PlotSeries],
    axis: int,
    overlays: Sequence[bool] | None = None,
    legends: Sequence[str | None] | None = None,
) -> str:
    """A Y axis' title: the caller's override, else the ONE series on that
    axis named exactly as the legend names it, else what its series share
    (``calc.figure_labels.shared_axis_title``; blank when nothing is shared).

    Reading the name out of ``names`` rather than recomposing it from the
    channel is what keeps a renamed solo series' axis title equal to its
    legend text -- the same rule ``uplotOpts.buildOpts``'s ``soloLabel``
    applies on screen, where the axis title is literally ``labels[idx]``.

    A lone curve of a page that overlays several sheets (``overlays_sheets``) drops its
    "Book7: " sheet prefix when its legend is not renamed (``legends``); a typed title or a
    rename is never touched.

    ``overlays`` (``FigureRequest.analysis_overlays``, aligned to ``series``)
    marks the client's fit / band / baseline / peak series: they never count,
    as on the canvas, whose title comes from the plotted channels alone.
    """
    if explicit is not None:
        return explicit
    flags = list(overlays or [])
    idxs = [
        i for i, s in enumerate(series)
        if s.axis == axis
        and not (i < len(flags) and flags[i])
        # a grey companion never names the axis: by its channel label (the unit follows the
        # suffix in its legend name) or by a renamed legend that carries the suffix
        and not s.label.endswith(EXCLUDED_SUFFIX)
        and not names[i].endswith(EXCLUDED_SUFFIX)
    ]
    if len(idxs) == 1:
        i = idxs[0]
        page = [
            s.label for j, s in enumerate(series)
            if not (j < len(flags) and flags[j]) and not s.label.endswith(EXCLUDED_SUFFIX)
        ]
        auto = legends is not None and i < len(legends) and legends[i] is None
        # a lone curve of a multi-sheet page: no sheet prefix
        strip = auto and overlays_sheets(page)
        return strip_sheet(names[i], series[i].label) if strip else names[i]
    return shared_axis_title([series[i] for i in idxs], strip_source=True)


class _Channel:
    """A plotted channel as ``shared_axis_title`` reads it: the data's label and unit."""

    def __init__(self, label: str, unit: str) -> None:
        self.label = label
        self.unit = unit


def channel_axis_title(explicit: str | None, ds: DataStruct, keys: Sequence[int | str]) -> str:
    """The Y title of a figure whose series are split per level (a colour / symbol encoding or a
    group column): the caller's title, else what the plotted CHANNELS share
    (``calc.figure_labels.shared_axis_title``), as the canvas titles that axis. The split
    series' own names ("Rxy (T=10)") and a legend rename never count."""
    if explicit is not None:
        return explicit
    idx = [_resolve(ds, k) for k in keys]
    chans = [_Channel(ds.labels[i], str(ds.units[i] or "")) for i in idx]
    return shared_axis_title(chans)


def percent_titles(
    req: Any,
    styles: Sequence[Mapping[str, Any] | None] | None,
    plot_series: Sequence[PlotSeries],
    y_label: str,
    y2_label: str,
) -> tuple[str, str]:
    """The Y and Y2 titles with a 100 % stack's axis titled as such
    (``calc.figure_bar_kinds.percent_title``), unless the request gave a title or the axis
    is log."""
    axes = [s.axis for s in plot_series]
    scale = "log" if req.y_scale == "log" or (req.y_scale is None and req.y_log) else "linear"
    scale2 = "log" if req.y2_scale == "log" else "linear"
    return (
        percent_title(req.y_label, y_label, styles, axes, 0, scale),
        percent_title(req.y2_label, y2_label, styles, axes, 1, scale2),
    )
