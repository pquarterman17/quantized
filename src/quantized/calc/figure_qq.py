"""The Q-Q plot's drawing (matplotlib twin of ``Stage/statRenderQQ.ts``).

``qq_geometry`` turns a ``calc.statplots.qq_plot`` result into the vertices both the canvas
and this export draw, so the two agree (pinned by ``tests/fixtures/wire/stat_qq.json``, asserted
by ``tests/test_stat_qq.py`` and ``statQQParity.test.ts``):

- points ``(theo_i, sample_i)``;
- the reference line between the smallest and the largest ``theo``;
- with a band, the ``lower`` and ``upper`` polylines ``(theo_i, edge_i)``.

``orientation="data"`` puts the sample on X and the theoretical quantiles on Y: every vertex
``(x, y)`` becomes ``(y, x)``. The default has the theoretical quantiles on X.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from quantized.calc.figure_dash import dash_linestyle
from quantized.calc.figure_qq_stats import qq_stats_lines
from quantized.calc.figure_stat_rule import QQ_POINT_AREA
from quantized.calc.statplots import qq_plot

__all__ = [
    "QQ_KINDS",
    "QQ_ORIENTATIONS",
    "draw_qq",
    "qq_geometry",
    "qq_linestyle",
    "qq_options_apply",
]

QQ_KINDS = ("qq", "probability")  # the plot kinds that draw a Q-Q and take its options

QQ_ORIENTATIONS = ("theory", "data")
_QQ_KEYS = {
    "type", "orientation", "line", "band", "level", "stats", "log",
    "point_color", "line_color", "band_color", "line_dash", "band_dash", "legend",
}  # fmt: skip


def qq_options_apply(opts: dict[str, Any]) -> bool:
    """``True`` when ``opts`` holds only Q-Q options (another plot's options never reach a Q-Q)."""
    return opts.get("type", "qq") == "qq" and set(opts) <= _QQ_KEYS


def qq_geometry(res: dict[str, Any], orientation: str = "theory") -> dict[str, list[list[float]]]:
    """Vertices of the points, the line and the band edges, in plot (x, y) order."""
    if orientation not in QQ_ORIENTATIONS:
        raise ValueError(f"orientation must be one of {QQ_ORIENTATIONS}")
    theo = [float(t) for t in res["theoretical_quantiles"]]
    obs = [float(o) for o in res["sample_quantiles"]]
    t0, t1 = min(theo), max(theo)
    slope, intercept = float(res["slope"]), float(res["intercept"])

    def at(t: float) -> float:  # a log plot's line is ln y = slope * t + intercept
        return math.exp(slope * t + intercept) if res.get("log") else slope * t + intercept

    geo: dict[str, list[list[float]]] = {
        "points": [[t, o] for t, o in zip(theo, obs, strict=True)],
        "line": [[t0, at(t0)], [t1, at(t1)]],
    }
    band = res.get("band")
    if band:
        if band.get("axis") == "sample":  # Origin's vertical interval, at the sample value
            geo["lower"] = [[e, o] for e, o in zip(band["lower"], obs, strict=True)]
            geo["upper"] = [[e, o] for e, o in zip(band["upper"], obs, strict=True)]
        else:
            geo["lower"] = [[t, e] for t, e in zip(theo, band["lower"], strict=True)]
            geo["upper"] = [[t, e] for t, e in zip(theo, band["upper"], strict=True)]
    if orientation == "data":
        geo = {k: [[y, x] for x, y in v] for k, v in geo.items()}
    return geo


def qq_linestyle(kind: str | None, linewidth: float, default: Any) -> Any:
    """matplotlib's ``linestyle`` of a dash kind (``None``: ``default``): the legacy kinds keep
    matplotlib's own pattern, the newer ones Origin's lengths (``calc.figure_dash``)."""
    if not kind:
        return default
    legacy = {"solid": "-", "dashed": "--", "dotted": ":"}
    if kind in legacy:
        return legacy[kind]
    return dash_linestyle({"line": kind}, linewidth) or "-"


def _legend(ax: Any, names: list[str]) -> None:
    """The opt-in legend (F-932) right of the frame, top-aligned, where Origin's Q-Q page keeps it
    (F-1013; ``tight_layout`` makes room for it): one row per artist drawn (the band edges only
    when a band is), named in order."""
    if not names:
        return
    gids = ["qq-points", "qq-line", "qq-band-lower", "qq-band-upper"]
    art = {a.get_gid(): a for a in [*ax.collections, *ax.lines]}
    rows = [(art[g], n) for g, n in zip(gids, names, strict=False) if g in art]
    if rows:
        ax.legend(
            *zip(*rows, strict=True),
            loc="upper left",
            bbox_to_anchor=(1.01, 1.0),
            borderaxespad=0.0,
            fontsize="small",
            framealpha=1.0,
        )


def draw_qq(
    ax: Any,
    sample: Any,
    dist: str,
    opts: dict[str, Any] | None,
    *,
    color: str | None,
    line_width: float,
) -> None:
    """Scatter the points, the reference line and (opt-in) the band on ``ax``.

    ``opts`` is the request's ``{"type": "qq", "orientation", "line", "band", "level"}``
    (absent: the default plot); the numbers come from ``qq_plot``, the screen route's own
    function, so a refusal there is a refusal here.
    """
    o = opts or {}
    res = qq_plot(
        np.asarray(sample, dtype=float),
        dist=dist,
        line=o.get("line", "ls"),
        band=o.get("band"),
        level=o.get("level", 0.95),
        log=bool(o.get("log")),
    )
    geo = qq_geometry(res, o.get("orientation", "theory"))
    px, py = zip(*geo["points"], strict=True)
    ax.scatter(px, py, s=QQ_POINT_AREA, color=o.get("point_color") or color, gid="qq-points")
    lx, ly = zip(*geo["line"], strict=True)
    ax.plot(
        lx,
        ly,
        color=o.get("line_color") or "0.4",
        linewidth=line_width,
        linestyle=qq_linestyle(o.get("line_dash"), line_width, "-"),
        gid="qq-line",
    )
    for key in ("lower", "upper"):
        if key in geo:
            ex, ey = zip(*geo[key], strict=True)
            ax.plot(
                ex,
                ey,
                color=o.get("band_color") or "0.4",
                linewidth=line_width * 0.75,
                linestyle=qq_linestyle(o.get("band_dash"), line_width * 0.75, ":"),
                gid=f"qq-band-{key}",
            )
    _legend(ax, o.get("legend") or [])
    rows = o.get("stats") or []
    if rows:
        lines = qq_stats_lines(res["sample_quantiles"], rows, dist)
        ax.text(
            0.03,
            0.97,
            "\n".join(lines),
            transform=ax.transAxes,
            ha="left",
            va="top",
            fontsize="small",
            linespacing=1.3,
            gid="qq-stats",
            bbox={
                "boxstyle": "square,pad=0.4",
                "facecolor": "white",
                "edgecolor": "0.4",
                "linewidth": 0.6,
                "alpha": 0.9,
            },
        )
