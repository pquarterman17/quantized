"""Pure plot-series builder: DataStruct + PlotState -> arrays ready for uPlot.

Pure layer — returns ndarrays; the wire (NaN -> null, column packing) is the
routes layer's job. No fastapi/pydantic imports.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.axis_categories import x_category_labels
from quantized.calc.figure_greyscale import GREY_SLOT_KEY
from quantized.calc.figure_labels import series_display_name
from quantized.calc.figure_vectors_rules import resolve_vectors
from quantized.datastruct import DataStruct, is_categorical, level_of
from quantized.sims_depths import measured_masks
from quantized.unit_display import with_unit

__all__ = [
    "PlotData",
    "PlotSeries",
    "PlotState",
    "apply_waterfall_offsets",
    "build_grouped_series",
    "build_series",
    "resolve_style_channels",
    "validate_y2_subset",
]


@dataclass(frozen=True, slots=True)
class PlotState:
    """Minimal plot selection/config (M1 subset of the full W6 model).

    ``y2_keys`` names the channels drawn against a secondary (right) Y axis —
    the dual-Y feature. Channels not listed there default to the primary axis.
    """

    x_key: int | str | None = None
    y_keys: tuple[int | str, ...] | None = None
    y2_keys: tuple[int | str, ...] | None = None
    x_log: bool = False
    y_log: bool = False


@dataclass(frozen=True, slots=True)
class PlotSeries:
    label: str
    unit: str
    values: NDArray[np.float64]
    axis: int = 0  # 0 = primary (left) Y axis, 1 = secondary (right)


@dataclass(frozen=True, slots=True)
class PlotData:
    x: NDArray[np.float64]
    x_label: str
    x_unit: str
    series: tuple[PlotSeries, ...]
    x_log: bool
    y_log: bool


def _resolve(ds: DataStruct, key: int | str) -> int:
    """A channel key as an index into ``ds.values`` columns. An index outside
    the dataset, or a label it does not have, is a ``ValueError`` naming the
    key and what exists (the export route 422s it) -- never a bare
    "tuple index out of range"."""
    n = len(ds.labels)
    if isinstance(key, int):
        if not 0 <= key < n:
            plural = "s" if n != 1 else ""
            have = f"{n} channel{plural} (valid indices 0..{n - 1})" if n else "no channels"
            raise ValueError(f"channel {key} does not exist: the dataset has {have}")
        return key
    if key not in ds.labels:
        raise ValueError(f"channel {key!r} not found; available channels: {list(ds.labels)!r}")
    return ds.labels.index(key)


def validate_y2_subset(
    y_keys: Sequence[int | str] | None, y2_keys: Sequence[int | str] | None
) -> None:
    """``y2_keys`` (the channels drawn on the secondary/right Y axis, MAIN
    y2-export-parity) must be a SUBSET of ``y_keys`` (the full plotted
    list) -- raises ``ValueError`` (the export route maps it to a 422)
    rather than silently intersecting or dropping the mismatched entries.
    ``y_keys is None`` means "every channel" (:func:`build_series`'s own
    default), so any ``y2_keys`` passes here; an out-of-range channel is
    still caught later by the normal channel-resolution error path
    (:func:`_resolve`, via ``ValueError``/``KeyError``/``IndexError``)."""
    if not y2_keys or y_keys is None:
        return
    y_set = set(y_keys)
    bad = [k for k in y2_keys if k not in y_set]
    if bad:
        raise ValueError(f"y2_keys must be a subset of y_keys (not in y_keys: {bad!r})")


def _default_x_label(ds: DataStruct) -> str:
    """Label for the default x axis (``ds.time``, i.e. ``state.x_key is None``).

    Mirrors what every frontend reader of this same metadata shows for the
    same case -- ``lib/plotdata.ts``, ``lib/plotspec.ts``, ``lib/
    panelwindow.ts``, ``Inspector/ChannelsCard.tsx``, and ``lib/
    quickFigureMapping.ts`` all evaluate ``x_column_long || x_column_name``
    (JS truthiness: an empty-string long name falls through too, hence
    Python ``or`` here rather than a plain default). This is the backend's
    only chokepoint for that same default label, shared by ``build_series``
    (``/api/plot/series``, the on-screen plot) and ``build_grouped_series``
    (the Graph-Builder group-split path, also reachable from the vector
    publication export) so the two can never again disagree the way they
    did before this fix: an Origin import's on-screen plot showed the long
    display name (e.g. "Theta") while the exported SVG/PDF baked in the raw
    short column identifier ("A") -- reproduced on RockingCurve.opju,
    Moke.opj, MnN_Diffusion_PNR.opj, XRD.opj, and the app's own
    qz_written.opj. No camelCase ``xColumnLong`` variant exists anywhere in
    the codebase (verified by grep), so unlike some other metadata readers
    (the ``_meta_get``-style helpers), there is no second key spelling to
    also check here.

    An Origin text-X book whose X column name was not recovered
    (``x_column_name == ""`` with ``x_category_labels``) plots its cells as
    categories; its ``"Row"`` placeholder names no column, so the title is
    blank (Origin's exports of Moke Graph6 / XMCD Graph17 show none). Twin:
    ``lib/categoricalTicks.ts originCategoryX``.
    """
    if not ds.metadata.get("x_column_name") and x_category_labels(ds.metadata, None, ds.time):
        return ""
    return str(ds.metadata.get("x_column_long") or ds.metadata.get("x_column_name") or "x")


def build_series(ds: DataStruct, state: PlotState | None = None) -> PlotData:
    """Select x + y channels per ``state``; default x = ds.time, y = all channels."""
    state = state or PlotState()

    if state.x_key is None:
        x = ds.time
        x_label = _default_x_label(ds)
        x_unit = str(ds.metadata.get("x_column_unit", ""))
    else:
        xi = _resolve(ds, state.x_key)
        x = ds.values[:, xi]
        x_label = ds.labels[xi]
        x_unit = ds.units[xi]

    if state.y_keys is None:
        y_indices = list(range(ds.n_channels))
    else:
        y_indices = [_resolve(ds, k) for k in state.y_keys]

    y2 = {_resolve(ds, k) for k in state.y2_keys} if state.y2_keys is not None else set()
    series = tuple(
        PlotSeries(
            label=ds.labels[i],
            unit=ds.units[i],
            values=ds.values[:, i],
            axis=1 if i in y2 else 0,
        )
        for i in y_indices
    )
    return PlotData(
        x=x,
        x_label=x_label,
        x_unit=x_unit,
        series=series,
        x_log=state.x_log,
        y_log=state.y_log,
    )


def _format_level(level: float) -> str:
    """Format a group-column LEVEL value to match the frontend's
    ``${level}`` template-literal coercion (JS ``Number.prototype.
    toString``), NOT Python's ``str(float)`` -- the two diverge exactly on
    whole numbers: JS has one numeric type, so ``(2.0).toString() ===
    "2"``, while Python's float ``str``/``repr`` always shows the trailing
    ``.0`` (``str(2.0) == "2.0"``). Every other case (a genuinely
    fractional level) already matches -- both languages print the shortest
    round-trip decimal digits. See ``plans/GUI_INTERACTION_PLAN.md`` #12
    Slice 5: the level is the RAW numeric group value, never a resolved
    category text label -- ``buildXY`` doesn't resolve one either, so this
    port doesn't "improve" on it."""
    return str(int(level)) if float(level).is_integer() else str(level)


def _ordered_levels(
    ds: DataStruct, channel: int, finite_group: NDArray[np.float64]
) -> NDArray[np.float64]:
    """The group levels in DISPLAY order — ascending by code unless the dataset
    carries a ``level_order`` for this channel (JMP_GAP J1).

    THE PORT CONTRACT this function exists to keep: ``build_grouped_series`` is
    a faithful port of the frontend's ``lib/plotspec.ts`` ``buildXY``, "so a
    Graph Builder 'group' zone renders identically on screen and in a
    publication export" (this module's own docstring). The frontend orders
    through ``lib/categorical.ts``'s ``orderLevels``; without the same rule
    here, the moment a user set an order the screen and the exported PDF would
    disagree about series colours, legend order and z-order.

    Mirrors ``orderLevels`` exactly, including its two load-bearing rules:
    a named code appears only if it is actually PRESENT (an order must not
    invent an empty category), and every present code the order does not name
    follows, ascending — FAILING OPEN, so a level that appeared after the order
    was saved still renders rather than hiding behind a stale preference. The
    result is therefore always the same SET as the plain ascending sort."""
    present = np.sort(np.unique(finite_group))
    order = (ds.level_order or {}).get(channel)
    # `.get` can only yield None or a NON-EMPTY tuple on a constructed
    # DataStruct (the normalizer rejects an empty code tuple and the wire
    # parser drops one), so the empty half of this test is defensive, not
    # covered behaviour — don't read it as a documented case.
    if not order:
        return present
    remaining = list(present)
    out: list[float] = []
    for code in order:
        for i, value in enumerate(remaining):
            if value == code:
                out.append(value)
                del remaining[i]
                break
    out.extend(remaining)
    return np.asarray(out, dtype=float)


def build_grouped_series(
    ds: DataStruct,
    x_key: int | str | None,
    y_keys: Sequence[int | str],
    group_col: int | str,
    y_legends: Sequence[str | None] | None = None,
) -> PlotData:
    """Faithful port of the frontend's ``lib/plotspec.ts`` ``buildXY``
    colour split (GUI_INTERACTION #12 Slice 5): each ``y_keys`` channel
    becomes one masked series PER LEVEL of ``group_col`` instead of one
    series per channel, so a Graph Builder "group" zone renders identically
    on screen and in a publication export. ``calc.figure.draw_series_axes``
    needs no changes for this -- it already renders an arbitrary
    ``series: Sequence[tuple[label, array]]`` with no concept of "channel"
    at all; the gap was entirely at this resolve step.

    Algorithm (matches ``buildXY`` exactly -- verified against the frontend
    source, not "improved"):
      - ``levels`` = the SORTED unique FINITE values of the group column
        (ascending numeric sort; a non-finite group value is dropped, never
        becomes its own level/series).
      - One series per ``(yChannel, level)`` pair, nested outer-to-inner as
        ``yChannel`` (in the given order) then ``level`` (sorted) -- this
        exact nesting is what keeps the screen and the export series lists
        aligned.
      - Each series value is the y value where the row's group column
        equals the level AND the y value is itself finite; NaN everywhere
        else (``buildXY`` uses ``null`` for the same rows -- the wire
        layer's existing NaN -> null conversion covers this series the
        same way it covers every other one; this pure layer stays NaN,
        like :func:`build_series`).
      - Label: ``f"{y_label} ({group_label}={level})"`` -- where
        ``y_label`` is the channel's own label unless ``y_legends`` supplies
        a per-``y_keys`` legend override for it (BUG-014's presentation
        field, aligned 1:1 with ``y_keys``; ``None``/absent entries keep the
        channel label, which is every pre-BUG-014 request). ``level`` is the
        RAW numeric group value (see :func:`_format_level`), never a
        resolved category text label -- UNLESS ``group_col`` is a P1.4
        categorical channel (:func:`quantized.datastruct.is_categorical`),
        in which case ``level`` is the channel's string label for that code
        (:func:`quantized.datastruct.level_of`), matching the frontend's
        ``buildXY``/``levelLabel`` pairing (P4-4). Grouping EQUALITY always
        stays code-based (the numeric fast path below is unchanged either
        way) -- only the rendered label text differs. A non-categorical
        channel's output is completely unchanged by this addition.
      - Every series stays on axis 0 -- ``buildXY`` never assigns
        ``axis: 1`` to a grouped series; a request combining a group split
        with a secondary axis is rejected earlier, at the route layer
        (``routes.export_figures._figure_series``).

    Raises ``ValueError`` when ``group_col`` (or any entry of ``y_keys``/
    ``x_key``) doesn't resolve to a real channel -- caught by the same
    route-layer ``except (ValueError, ...)`` every other malformed channel
    index already goes through.
    """
    if x_key is None:
        x = ds.time
        x_label = _default_x_label(ds)
        x_unit = str(ds.metadata.get("x_column_unit", ""))
    else:
        xi = _resolve(ds, x_key)
        x = ds.values[:, xi]
        x_label = ds.labels[xi]
        x_unit = ds.units[xi]

    gi = _resolve(ds, group_col)
    if not (0 <= gi < ds.n_channels):
        raise ValueError(f"group_col {group_col!r} is out of range")
    group_vals = ds.values[:, gi]
    finite_group = group_vals[np.isfinite(group_vals)]
    levels = _ordered_levels(ds, gi, finite_group)
    g_label = ds.labels[gi]
    group_is_categorical = is_categorical(ds, gi)

    own = measured_masks(ds.metadata, list(ds.labels), np.asarray(ds.time, dtype=float))
    series: list[PlotSeries] = []
    for k, yk in enumerate(y_keys):
        yi = _resolve(ds, yk)
        legend = y_legends[k] if y_legends is not None and k < len(y_legends) else None
        y_label = ds.labels[yi] if legend is None else legend
        y_unit = ds.units[yi]
        y_vals = ds.values[:, yi]
        for lvl in levels:
            mask = (group_vals == lvl) & np.isfinite(y_vals)
            if yi in own:  # a SIMS element: only its own measured rows are points (sims_depths)
                mask &= own[yi]
            masked = np.where(mask, y_vals, np.nan)
            level_text = level_of(ds, gi, float(lvl)) if group_is_categorical else None
            if level_text is None:
                level_text = _format_level(float(lvl))
            series.append(
                PlotSeries(
                    label=f"{y_label} ({g_label}={level_text})",
                    unit=y_unit,
                    values=np.asarray(masked, dtype=float),
                    axis=0,
                )
            )

    return PlotData(
        x=x,
        x_label=x_label,
        x_unit=x_unit,
        series=tuple(series),
        x_log=False,
        y_log=False,
    )


def resolve_style_channels(
    ds: DataStruct,
    y_keys: Sequence[int | str] | None,
    series_styles: Sequence[Mapping[str, Any] | None] | None,
) -> list[dict[str, Any] | None] | None:
    """Resolve per-series style CHANNEL REFERENCES (MAIN #13's ``fill: {"vs":
    <channel>}`` and MAIN #14's ``color_by: <channel>``) against ``ds`` and
    the actual plotted channel order -- so ``calc.figure`` (and
    ``calc.figure_page``) never touch the raw ``DataStruct``, only resolved
    values (they stay format-only: numbers in, bytes out).

    ``fill.vs`` (a dataset channel index -- the SAME semantic the frontend's
    ``SeriesStyle.fill`` uses) resolves to the DISPLAY POSITION of that
    channel among the plotted series -- dropped silently (no band) when the
    channel isn't currently plotted, mirroring uPlot's own band mechanism,
    which can only fill between two DRAWN series (see the frontend's
    ``lib/uplotFill.ts``).

    ``color_by`` (a dataset channel index) resolves to that channel's
    concrete value array -- any channel, not required to be otherwise
    plotted, since it's an auxiliary z-column, not an x/y series pick.

    ``None`` (no styles requested) passes through unchanged; a malformed
    style dict entry is left as-is (rendering degrades gracefully -- an
    export must never 500 on a bad style hint).
    """
    if series_styles is None:
        return None
    plotted = list(range(ds.n_channels)) if y_keys is None else [_resolve(ds, k) for k in y_keys]
    out: list[dict[str, Any] | None] = []
    for spec in series_styles:
        if not spec:
            out.append(None)
            continue
        resolved: dict[str, Any] = dict(spec)  # shallow copy -- never mutate the caller's dict
        # A greyscale slot is set server-side only (calc.plotting_encoded), never from the wire.
        resolved.pop(GREY_SLOT_KEY, None)
        fill = resolved.get("fill")
        if isinstance(fill, Mapping) and "vs" in fill:
            try:
                vs_pos = plotted.index(int(fill["vs"]))
            except (ValueError, TypeError):
                resolved.pop("fill", None)
            else:
                resolved["fill"] = {**fill, "vs": vs_pos}  # above / below ride along (F-950)
        color_by = resolved.get("color_by")
        if isinstance(color_by, int) and not isinstance(color_by, bool):
            if 0 <= color_by < ds.n_channels:
                resolved["color_by"] = ds.values[:, color_by].tolist()
                resolved["color_bar_title"] = with_unit(
                    ds.labels[color_by] if color_by < len(ds.labels) else f"channel {color_by}",
                    ds.units[color_by] if color_by < len(ds.units) else "",
                )
                if isinstance(resolved.get("color_scale"), dict):
                    # Wave 53: the key reads the column's name, as the canvas' key does.
                    names = ds.labels
                    name = names[color_by] if color_by < len(names) else f"channel {color_by}"
                    resolved["color_label"] = name
            else:
                resolved.pop("color_by", None)
        if resolved.get("vectors") is not None:
            resolve_vectors(ds, resolved)
        size_by = resolved.get("size_by")  # N5: marker size from a column
        if isinstance(size_by, int) and not isinstance(size_by, bool):
            if 0 <= size_by < ds.n_channels:
                resolved["size_by"] = ds.values[:, size_by].tolist()
                lab = ds.labels[size_by] if size_by < len(ds.labels) else f"channel {size_by}"
                unit = ds.units[size_by] if size_by < len(ds.units) else ""
                resolved["size_label"] = series_display_name(lab, unit)
            else:
                resolved.pop("size_by", None)
        elif size_by is not None:
            resolved.pop("size_by", None)  # junk (a stored style): drawn without, never a 500
        out.append(resolved)
    return out


def apply_waterfall_offsets(
    series: Sequence[tuple[str, NDArray[np.float64]]],
    offsets: Sequence[float] | None,
) -> list[tuple[str, NDArray[np.float64]]]:
    """Shift each plotted series up by its own vertical offset -- the export
    half of a WATERFALL view (BUG-013), where the on-screen canvas staggers
    overlapping curves so they stay readable.

    ``offsets`` is aligned to the plotted series order (the request's
    ``y_keys``) and carries offsets already RESOLVED in Y data units by the
    client (``frontend/src/lib/waterfallOffset.ts``). They are deliberately not
    re-derived here from the fraction the user set: that fraction is a share
    of the y-range of the canvas' own display payload, which includes hidden
    series and excluded rows that never reach this request -- so recomputing
    it server-side would stagger the exported figure by a different amount
    than the screen shows, which is the very divergence this closes.

    ``None``/empty passes ``series`` through unchanged (the no-waterfall
    case, byte-identical to the pre-BUG-013 render). A missing or non-finite
    entry offsets that series by zero rather than poisoning its values with
    NaN -- an export must degrade, never 500, on a malformed hint (the same
    rule ``resolve_style_channels`` follows for a bad style dict).
    """
    if not offsets:
        return list(series)
    out: list[tuple[str, NDArray[np.float64]]] = []
    for i, (label, values) in enumerate(series):
        dy = float(offsets[i]) if i < len(offsets) else 0.0
        arr = np.asarray(values, dtype=float)
        if dy != 0.0 and math.isfinite(dy):
            arr = np.asarray(arr + dy, dtype=float)
        out.append((label, arr))
    return out
