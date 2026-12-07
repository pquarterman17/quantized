"""The look of the violins of a plain violin plot on the export (plan item 53, S30-S32).

The export twin of ``frontend/src/components/Stage/statViolinLookPaint.ts``: both read ONE wire
object per violin (``frontend/src/lib/statModeLookWire.ts``'s ``ViolinLookWire``: every colour a
hex, widths in points, the violin's width in slot units) and the same rule for the lines inside a
violin (their length is the violin's width at that value, linearly interpolated: :func:`width_at`,
pinned by ``tests/fixtures/wire/violin_inner.json``). A violin with a look has its body restyled
and its inner marks drawn here; one with none is drawn exactly as before, so a plot nobody touched
is byte-identical. The kernel bandwidth is matplotlib's ``bw_method``. Pure layer: no pydantic."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib.colors import to_rgba

from quantized.calc.figure_box_look import _stroke, draw_mark
from quantized.calc.figure_stat_marks import draw_violin_inner
from quantized.calc.figure_stat_rule import VIOLIN_BAR_PT, VIOLIN_DOT_EDGE_PT, VIOLIN_DOT_PT

__all__ = ["draw_violin_marks", "draw_violins", "inner_lines", "width_at"]

_MEDIAN_PT = 2.0
_QUARTILE_PT = 1.0
_QUARTILE_DASH = (4.0, 3.0)


def width_at(
    values: Sequence[float] | np.ndarray, widths: Sequence[float] | np.ndarray, v: float
) -> float:
    """The width of an outline (``widths`` at ``values``, in either order) at ``v``, linearly
    interpolated; 0 outside it. The twin of ``statMarkRule.widthAt``."""
    for i in range(1, len(values)):
        a, b = float(values[i - 1]), float(values[i])
        if min(a, b) <= v <= max(a, b):
            span = b - a
            if span == 0:
                return float(widths[i - 1])
            return float(widths[i - 1]) + (v - a) / span * (float(widths[i]) - float(widths[i - 1]))
    return 0.0


def inner_lines(
    kind: str,
    q: Sequence[float],
    values: Sequence[float] | np.ndarray,
    widths: Sequence[float] | np.ndarray,
) -> list[dict[str, Any]]:
    """The lines of ``inner`` ``median`` / ``quartiles`` / ``both``: value, half width, dashed."""
    rows: list[dict[str, Any]] = []
    if kind in ("median", "both"):
        rows.append({"value": q[1], "half": width_at(values, widths, q[1]), "dashed": False})
    if kind in ("quartiles", "both"):
        rows += [
            {"value": q[0], "half": width_at(values, widths, q[0]), "dashed": True},
            {"value": q[2], "half": width_at(values, widths, q[2]), "dashed": True},
        ]
    return rows


def draw_violins(
    ax: Any,
    groups: Sequence[np.ndarray],
    ticks: Sequence[float],
    mk: Any,
    layout: Mapping[str, Any] | None,
    log: bool = False,
) -> dict[str, Any]:
    """``ax.violinplot`` for the groups, with the look's widths and kernel bandwidth when the
    layout carries them (otherwise the exact call this always was). ``log`` (a log value axis,
    ``calc.statplots_log``): the density is estimated on ln(value) and the drawn shapes are
    carried back to the values, so the violin is the one a log axis shows."""
    widths: Any = mk.box_width or 0.5
    looks = (layout or {}).get("violins")
    if looks:
        widths = [float(look["width"]) if look else float(widths) for look in looks]
    extra: dict[str, Any] = {}
    if (layout or {}).get("bandwidth") is not None:
        extra["bw_method"] = (layout or {})["bandwidth"]
    parts: dict[str, Any] = ax.violinplot(
        [np.log(g) for g in groups] if log else list(groups),
        positions=list(ticks),
        widths=widths,
        showmeans=not mk.violin_quartiles and not log,  # an ln-mean is no mean of the values
        showextrema=not mk.violin_quartiles,
        **extra,
    )
    if log:
        _carry_back(parts)
    return parts


def _carry_back(parts: Mapping[str, Any]) -> None:
    """Exponentiate the Y of every drawn artist of a violin estimated on ln(value)."""
    for body in parts["bodies"]:
        for path in body.get_paths():
            path.vertices[:, 1] = np.exp(path.vertices[:, 1])
    for key in ("cbars", "cmins", "cmaxes"):
        lines = parts.get(key)
        if lines is not None:
            lines.set_segments(
                [np.column_stack([s[:, 0], np.exp(s[:, 1])]) for s in lines.get_segments()]
            )


def _body_profile(body: Any, tick: float) -> tuple[np.ndarray, np.ndarray]:
    """The right half of a drawn violin body: its values (ascending) and half widths."""
    verts = np.asarray(body.get_paths()[0].vertices, dtype=float)
    right = verts[verts[:, 0] > tick + 1e-12]
    order = np.argsort(right[:, 1], kind="stable")
    return right[order, 1], right[order, 0] - tick


def draw_violin_marks(
    ax: Any,
    ticks: Sequence[float],
    stats: Sequence[Mapping[str, Any]],
    parts: Mapping[str, Any],
    layout: Mapping[str, Any] | None,
) -> None:
    """The inner glyph of every violin: the inner box as always for a violin with no look, and the
    look's body, inner marks and mean marker for the others."""
    looks = (layout or {}).get("violins") or [None] * len(ticks)
    plain = [i for i, look in enumerate(looks) if look is None]  # no look: the box as always
    if plain:
        draw_violin_inner(ax, [ticks[i] for i in plain], [dict(stats[i]) for i in plain])
    for i, look in enumerate(looks):
        if look is None:
            continue
        tick, b = float(ticks[i]), stats[i]
        body = parts["bodies"][i]
        body.set_alpha(None)
        body.set_facecolor(to_rgba(look["fill"], float(look["fill_alpha"])))
        body.set_edgecolor(look["edge"])
        body.set_linewidth(float(look["edge_width"]))
        ink = look.get("inner_color") or "black"
        width = look.get("inner_width")
        kind = str(look["inner"])
        if kind == "box":
            ax.plot(
                [tick, tick],
                [b["q1"], b["q3"]],
                color=ink,
                linewidth=float(width or VIOLIN_BAR_PT),
                solid_capstyle="butt",
                zorder=3,
                gid="violin-quartiles",
            )
            ax.plot(
                [tick],
                [b["median"]],
                marker="o",
                linestyle="None",
                markersize=VIOLIN_DOT_PT,
                markerfacecolor="white",
                markeredgecolor=ink,
                markeredgewidth=VIOLIN_DOT_EDGE_PT,
                zorder=3.5,
                gid="violin-median",
            )
        elif kind != "none":
            values, widths = _body_profile(body, tick)
            for row in inner_lines(kind, [b["q1"], b["median"], b["q3"]], values, widths):
                w = float(width or (_QUARTILE_PT if row["dashed"] else _MEDIAN_PT))
                dash = _QUARTILE_DASH if row["dashed"] else None
                half = float(row["half"])
                _stroke(
                    ax, [[(tick - half, row["value"]), (tick + half, row["value"])]], ink, w, dash
                )
        if look.get("mean") and np.isfinite(b["mean"]):
            draw_mark(ax, look["mean"], tick, float(b["mean"]))
