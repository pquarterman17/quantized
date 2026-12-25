"""Publication rendering of an SPC control chart (WORKBENCH gap audit 3.2).

Pure layer: the ``/api/stats/control-chart`` result in -> image bytes out. It draws the
SAME per-point arrays the table and the on-screen chart carry (``ucl`` / ``lcl`` as
stepped lines, one step per subgroup, so a limit that changes with the subgroup size
is a staircase and never a slanted segment; ``center_line`` when the centre varies,
as on the R / S panel of an unequal-size chart). Phase I / II (``phases``) are told
apart by a vertical boundary and legend entries: "Phase I (limits computed)" and
"Phase II (baseline limits applied)" (or "Phase II (frozen limits applied)" when a
frozen set was applied to new data). Signals (``beyond_limits`` and ``flagged``) are
drawn in the signal colour. Lines carry svg ``gid``s (``spc-ucl-<panel>`` ...).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from matplotlib.figure import Figure
from matplotlib.lines import Line2D
from matplotlib.patches import Patch

from quantized.calc.figure_fonts import font_family_rc
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_styles import figure_style

__all__ = ["draw_spc_chart", "phase_legend_labels", "render_spc_chart_figure"]

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
_INK, _SIGNAL, _LIMIT = "#1f2933", "#c0392b", "#7b8794"
_SHADE = {"before": "#9aa5b1", "I": "#3e7cb1", "II": "#e0a030"}


def _arr(v: Sequence[float | None] | None, k: int) -> np.ndarray:
    if v is None:
        return np.full(k, np.nan)
    return np.array([np.nan if x is None else x for x in v], dtype=float)


def phase_legend_labels(phases: Sequence[str] | None, limits_mode: str) -> list[tuple[str, str]]:
    """``[(phase, label)]`` for the phases present, in order of appearance."""
    names = {
        "before": "Before baseline (limits applied)",
        "I": "Phase I (limits computed)",
        "II": "Phase II (frozen limits applied)"
        if limits_mode == "frozen"
        else "Phase II (baseline limits applied)",
    }
    return [(p, names.get(p, p)) for p in dict.fromkeys(phases or [])]


def draw_spc_chart(
    fig: Figure,
    panels: list[dict[str, Any]],
    *,
    phases: Sequence[str] | None = None,
    limits_mode: str = "computed",
    point_labels: Sequence[str] | None = None,
    title: str = "",
) -> list[Any]:
    """Draw every panel on ``fig`` (inside a ``render_scope``); returns the axes."""
    axes = fig.subplots(len(panels), 1, sharex=True, squeeze=False)[:, 0]
    k = len(panels[0]["values"])
    x = np.arange(1, k + 1, dtype=float)
    legend: list[Any] = []
    for ax, p in zip(axes, panels, strict=True):
        y, ucl, lcl = _arr(p["values"], k), _arr(p["ucl"], k), _arr(p["lcl"], k)
        name = str(p["name"])
        if p.get("center_line"):
            ax.step(
                x,
                _arr(p["center_line"], k),
                where="mid",
                color=_INK,
                lw=1.0,
                gid=f"spc-center-{name}",
            )
        else:
            ax.axhline(p["center"], color=_INK, lw=1.0, gid=f"spc-center-{name}")
        ax.step(x, ucl, where="mid", color=_LIMIT, lw=1.1, ls="--", gid=f"spc-ucl-{name}")
        ax.step(x, lcl, where="mid", color=_LIMIT, lw=1.1, ls="--", gid=f"spc-lcl-{name}")
        ax.plot(x, y, color="#3e4c59", lw=0.8, marker="o", ms=3.0, gid=f"spc-points-{name}")
        sig = sorted(set(p.get("beyond_limits", [])) | set(p.get("flagged", [])))
        if sig:
            ax.plot(
                x[sig],
                y[sig],
                ls="none",
                marker="o",
                ms=5.5,
                color=_SIGNAL,
                gid=f"spc-signals-{name}",
            )
        ax.set_ylabel(safe_mathtext_label(name))
        if phases is not None:
            for ph in dict.fromkeys(phases):
                idx = [i for i in range(k) if phases[i] == ph]
                ax.axvspan(
                    idx[0] + 0.5,
                    idx[-1] + 1.5,
                    color=_SHADE.get(ph, "#9aa5b1"),
                    alpha=0.13,
                    lw=0,
                    gid=f"spc-phase-{ph}",
                )
            bounds = [i for i in range(1, k) if phases[i] != phases[i - 1]]
            for i in bounds:
                ax.axvline(i + 0.5, color=_INK, lw=0.9, ls=":", gid="spc-phase-boundary")
    labels = phase_legend_labels(phases, limits_mode)
    for ph, lab in labels:
        legend.append(Patch(facecolor=_SHADE.get(ph, "#9aa5b1"), alpha=0.35, label=lab))
    legend += [
        Line2D([], [], color=_LIMIT, ls="--", label="Control limits (UCL / LCL)"),
        Line2D([], [], color=_SIGNAL, marker="o", ls="none", label="Signal"),
    ]
    single = str(panels[0]["name"]).startswith(("Individuals", "EWMA", "CUSUM"))
    axes[-1].set_xlabel("Observation" if single else "Subgroup")
    if point_labels and len(point_labels) == k and k <= 25:
        axes[-1].set_xticks(x)
        axes[-1].set_xticklabels(
            [safe_mathtext_label(str(s)) for s in point_labels], rotation=45, ha="right"
        )
    fig.legend(handles=legend, loc="lower center", ncol=min(len(legend), 3), frameon=False)
    if title:
        fig.suptitle(safe_mathtext_label(title))
    fig.tight_layout(rect=(0, 0.09 + 0.03 * ((len(legend) - 1) // 3), 1, 1))
    return list(axes)


def render_spc_chart_figure(
    panels: list[dict[str, Any]],
    *,
    phases: Sequence[str] | None = None,
    limits_mode: str = "computed",
    point_labels: Sequence[str] | None = None,
    title: str = "",
    fmt: str = "pdf",
    style: str = "default",
    dpi: int | None = None,
    width_in: float | None = None,
    height_in: float | None = None,
) -> bytes:
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if not panels or any(len(p["values"]) == 0 for p in panels):
        raise ValueError("nothing to draw: the chart has no points")
    if len({len(p["values"]) for p in panels}) != 1:
        raise ValueError("every panel must have one entry per subgroup")
    for p in panels:
        for key in ("ucl", "lcl"):
            if len(p[key]) != len(p["values"]):
                raise ValueError(f"panel {p['name']!r}: {key} must have one value per point")
    if phases is not None and len(phases) != len(panels[0]["values"]):
        raise ValueError("phases must have one label per point")
    st = figure_style(style)
    rc: dict[str, Any] = {
        **font_family_rc(st),
        "font.size": st.font_size,
        "axes.labelsize": st.font_size,
        "axes.titlesize": st.title_font_size,
    }
    figsize = (width_in or max(st.fig_width_in, 7.0), height_in or 2.6 * len(panels) + 1.6)
    with render_scope(rc):
        fig = new_figure(figsize=figsize)
        draw_spc_chart(
            fig,
            panels,
            phases=phases,
            limits_mode=limits_mode,
            point_labels=point_labels,
            title=title,
        )
        return savefig_bytes(fig, fmt, dpi=int(dpi) if dpi is not None else int(st.dpi))
