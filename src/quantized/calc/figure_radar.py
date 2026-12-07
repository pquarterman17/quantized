"""Radar (spider) publication figure: a spoke per worksheet row, a closed polygon per column.

The export twin of the Stage's radar canvas (``frontend/src/components/Stage/radarDraw.ts``,
geometry in
``lib/radarOptions.ts`` / ``lib/radarModel.ts``). Everything that could be derived two ways is
carried EXPLICITLY on the wire
(``routes.export_figures_radar.RadarSpec``) and only drawn here:

* ``spoke_deg`` -- each spoke's SCREEN angle (degrees counter-clockwise from 3 o'clock), so the
  direction and the first spoke's
  place are already folded in; the polar axes are used with matplotlib's own default frame (east,
  counter-clockwise);
* ``scales`` -- each spoke's ``[from, to]``; a value's place on its spoke is ``(v - from) / (to -
  from)`` clamped to 0..1, a
  missing value (NaN) has none: it BREAKS the line and the fill and is never read as zero;
* ``rings`` / ``ring_labels`` -- ring ``j`` stands at ``j / rings`` of the radius; the texts are
  made by the frontend, per labelled
  spoke, so each spoke's tick labels are true for that spoke;
* ``names`` -- the spoke names (wrapped here at ``WRAP`` characters, never cut), ``curve_names`` --
  the legend texts, ``note`` --
  the sentence under the plot (rows left out, values on the edge).

The web is polygons (rings and spokes), as the canvas draws it. Pure layer: ndarray in, bytes out.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any, cast

import matplotlib as mpl
import numpy as np
from matplotlib.projections.polar import PolarAxes
from numpy.typing import ArrayLike, NDArray

from quantized.calc.figure import _plot_kwargs, style_rc
from quantized.calc.figure_greyscale import apply_greyscale
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_marks import warn_marks_not_drawn
from quantized.calc.figure_narrow import Fit, fit_narrow, overlapping
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_ring_fit import paper_halo, ring_number_place
from quantized.calc.figure_side_legend import footer, side_legend_layout
from quantized.calc.figure_styles import figure_style

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
WRAP = 18  # the canvas' RADAR_WRAP
MAX_SPOKES = 60  # the canvas' RADAR_MAX_SPOKES
WEB_GID = "radar-web"  # tags the rings and spokes (the tests tell the web from the curves)
FILL_ALPHA = 0.25  # the canvas' RADAR_FILL_ALPHA (an area's translucency)


def wrap_name(name: str, width: int = WRAP) -> list[str]:
    """Break at spaces so no line passes ``width`` characters; a longer word stays whole.

    The same rule as ``lib/radarOptions.wrapName``."""
    out: list[str] = []
    line = ""
    for word in name.split():
        if line and len(line) + 1 + len(word) > width:
            out.append(line)
            line = word
        else:
            line = f"{line} {word}" if line else word
    if line:
        out.append(line)
    return out or [name]


def runs(places: Sequence[float | None]) -> list[tuple[list[int], bool]]:
    """Runs of drawn spokes (``lib/radarOptions.radarRuns``).

    No gap = one closed run; the wrap joins the last run to the first."""
    n = len(places)
    if n == 0:
        return []
    if all(p is not None for p in places):
        return [(list(range(n)), True)]
    out: list[list[int]] = []
    cur: list[int] = []
    for k in range(n):
        if places[k] is None:
            if cur:
                out.append(cur)
            cur = []
        else:
            cur.append(k)
    if cur:
        out.append(cur)
    if len(out) > 1 and places[0] is not None and places[n - 1] is not None:
        out[0] = out.pop() + out[0]
    return [(r, False) for r in out]


def places_of(values: ArrayLike, scales: Sequence[tuple[float, float]]) -> list[float | None]:
    """Each value's place on its own spoke, 0..1; ``None`` where the cell is missing."""
    v = np.asarray(values, dtype=float)
    out: list[float | None] = []
    for k, (lo, hi) in enumerate(scales):
        x = v[k]
        out.append(None if not np.isfinite(x) else float(min(1.0, max(0.0, (x - lo) / (hi - lo)))))
    return out


def render_radar_figure(
    values: ArrayLike,
    *,
    names: Sequence[str],
    curve_names: Sequence[str],
    spoke_deg: Sequence[float],
    scales: Sequence[tuple[float, float]],
    rings: int,
    label_spokes: Sequence[int],
    ring_labels: Sequence[Sequence[str]],
    fills: Sequence[bool],
    note: str | None = None,
    grid: bool = True,
    title: str = "",
    fmt: str = "pdf",
    style: str = "default",
    series_styles: Sequence[Mapping[str, Any] | None] | None = None,
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    transparent: bool = False,
    greyscale: bool = False,
    svg_text_as_paths: bool = False,
) -> bytes:
    """Render ``values`` (rows = spokes, columns = curves) as a radar chart; returns the bytes."""
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    arr: NDArray[np.float64] = np.asarray(values, dtype=float)
    if arr.ndim != 2:
        raise ValueError("values must be rows x curves")
    n, m = arr.shape
    if not 3 <= n <= MAX_SPOKES:
        raise ValueError(f"a radar chart needs 3 to {MAX_SPOKES} spokes; this has {n}")
    if m < 1:
        raise ValueError("a radar chart needs at least one curve")
    for what, seq in (("spoke_deg", spoke_deg), ("scales", scales), ("names", names)):
        if len(seq) != n:
            raise ValueError(f"{what} must have one entry per spoke ({n})")
    if len(curve_names) != m:
        raise ValueError(f"curve_names must have one entry per curve ({m})")
    if any(not (hi > lo) for lo, hi in scales):
        raise ValueError("every scale needs from below to")
    if not 1 <= rings <= 20:
        raise ValueError("rings must be 1 to 20")
    if len(label_spokes) != len(ring_labels) or any(len(r) != rings + 1 for r in ring_labels):
        raise ValueError("ring_labels must hold rings + 1 texts per labelled spoke")
    if any(not 0 <= k < n for k in label_spokes):
        raise ValueError("label_spokes must name spokes")
    warn_marks_not_drawn(series_styles, "radar figures")
    if greyscale:
        series_styles = apply_greyscale(series_styles, m)
    st = figure_style(style)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)
    th = np.radians(np.asarray(spoke_deg, dtype=float))
    base_pt = float(mpl.rcParams["font.size"])

    def draw(size: tuple[float, float], fit: Fit) -> tuple[Any, float, bool]:
        """The whole figure at ``size`` with the texts sized as ``fit`` says."""
        fig = new_figure(figsize=size)
        texts: list[Any] = []
        ax = cast(PolarAxes, fig.subplots(subplot_kw={"projection": "polar"}))
        ax.set_ylim(0.0, 1.0)
        ax.grid(False)
        ax.set_xticks([])
        ax.set_yticks([])
        ax.spines["polar"].set_visible(False)
        # The web is the other plots' grid: matplotlib's grid colour and width at the style's grid
        # translucency (0.25 when the style has none); the rim a little stronger.
        web = mpl.rcParams["grid.color"]
        web_lw = float(mpl.rcParams["grid.linewidth"])
        web_alpha = st.grid_alpha if st.grid_alpha > 0 else 0.25
        closed_th = np.append(th, th[0])
        for j in range(1, rings + 1):
            if grid or j == rings:
                rim = j == rings
                ax.plot(
                    closed_th,
                    np.full(n + 1, j / rings),
                    color=web,
                    linewidth=web_lw * (1.6 if rim else 1.0),
                    alpha=min(1.0, web_alpha * (2.0 if rim else 1.0)),
                    zorder=1,
                    gid=WEB_GID,
                )
        if grid:
            for t in th:
                ax.plot(
                    [t, t],
                    [0.0, 1.0],
                    color=web,
                    linewidth=web_lw,
                    alpha=web_alpha,
                    zorder=1,
                    gid=WEB_GID,
                )
        for k in range(n):
            c, s = float(np.cos(th[k])), float(np.sin(th[k]))
            texts.append(
                ax.annotate(
                    safe_mathtext_label("\n".join(wrap_name(names[k], fit.wrap or WRAP))),
                    xy=(th[k], 1.0),
                    xytext=(8 * c, 8 * s),
                    textcoords="offset points",
                    ha="left" if c > 0.25 else "right" if c < -0.25 else "center",
                    va="bottom" if s > 0.25 else "top" if s < -0.25 else "center",
                    annotation_clip=False,
                    multialignment="center",
                    fontsize=fit.size(base_pt),
                )
            )
        for i, k in enumerate(label_spokes):
            for j, text in enumerate(ring_labels[i]):
                if fit.thin and j % 2 != rings % 2:  # every second ring, counted from the rim
                    continue
                ring_pt = fit.pt(max(6.0, st.legend_font_size - 2))
                offset, ha, va = ring_number_place(float(th[k]), n, ring_pt, text)
                texts.append(
                    ax.annotate(
                        safe_mathtext_label(text),
                        xy=(th[k], j / rings),
                        xytext=offset,
                        textcoords="offset points",
                        ha=ha,
                        va=va,
                        fontsize=ring_pt,
                        color="0.35",
                        path_effects=paper_halo(fig),
                    )
                )
        for i in range(m):
            spec = series_styles[i] if series_styles and i < len(series_styles) else None
            kw = _plot_kwargs(st.line_width, st.marker_size, spec)
            pl = places_of(arr[:, i], scales)
            first = True
            for spokes, closed in runs(pl):
                r = np.array([cast(float, pl[k]) for k in spokes])
                t = th[spokes]
                color = kw.get("color")
                if i < len(fills) and fills[i] and len(spokes) > 1:
                    ft, fr = (t, r) if closed else (np.append(t, t[0]), np.append(r, 0.0))
                    poly = ax.fill(
                        ft,
                        fr,
                        alpha=FILL_ALPHA,
                        linewidth=0,
                        zorder=2,
                        **({"color": color} if color else {}),
                    )
                    if not color:
                        kw["color"] = poly[0].get_facecolor()[:3]
                        color = kw["color"]
                if closed:
                    t, r = np.append(t, t[0]), np.append(r, r[0])
                line_kw = dict(kw)
                if closed and "marker" in kw:  # the closing point is not a second symbol
                    ax.plot(
                        t[:-1],
                        r[:-1],
                        zorder=3,
                        linestyle="none",
                        **{k: v for k, v in kw.items() if k.startswith("marker") or k == "color"},
                    )
                    line_kw.pop("marker")
                ax.plot(
                    t,
                    r,
                    zorder=3,
                    label=safe_mathtext_label(curve_names[i]) if first else None,
                    **line_kw,
                )
                first = False
        if title:
            # the normal title gap above the top spoke's name block (its lines and 8 pt)
            top_lines = max(
                (
                    len(wrap_name(names[k], fit.wrap or WRAP))
                    for k in range(n)
                    if np.sin(th[k]) > 0.25
                ),
                default=0,
            )
            gap = 6.0 + (
                8.0 + top_lines * 1.25 * float(mpl.rcParams["font.size"]) if top_lines else 0.0
            )
            texts.append(
                ax.set_title(safe_mathtext_label(title), pad=gap, fontsize=fit.size(base_pt * 1.2))
            )
        foot = footer(
            fig,
            [safe_mathtext_label(note)] if note else [],
            fontsize=fit.pt(max(6.0, st.legend_font_size - 2)),
        )
        side_legend_layout(
            fig,
            ax,
            frameon=st.legend_box,
            fontsize=fit.pt(st.legend_font_size),
            bottom=foot,
            max_chars=fit.legend_chars,
            max_h=fit.legend_max_h,
        )
        fig.canvas.draw()
        centre = ax.transData.transform((0.0, 0.0))
        vertex = ax.transData.transform((float(th[0]), 1.0))
        diameter = 2.0 * float(np.hypot(*(vertex - centre))) / float(fig.bbox.width)
        return fig, diameter, overlapping(fig, texts)

    with render_scope(style_rc(st, {})):
        fig = fit_narrow(
            draw,
            width_in=width_in or st.fig_width_in,
            height_in=height_in,
            default_height_in=st.fig_height_in,
        )
        return savefig_bytes(
            fig, fmt, dpi=resolved_dpi, transparent=transparent, svg_text_as_paths=svg_text_as_paths
        )
