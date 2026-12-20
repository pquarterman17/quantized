"""A force curve as a publication figure: force against separation. Pure
(matplotlib is imported lazily and only here).

The figure is the deliverable of a force-curve measurement, so it carries its
own key: approach and retract are named in the legend, the baseline is the zero
line, the contact point is the vertical line at separation zero, and the
adhesion is a marker on the retract whose legend entry states the value. There
is no free-floating text, so nothing can sit on a curve or an axis.

With no force (spring constant or sensitivity missing) or no contact point the
axes are what the numbers support: deflection against Z, named as such.
"""

from __future__ import annotations

import numpy as np

from quantized.calc.force_curve import ForceResult

__all__ = ["render_force_figure"]

# Okabe-Ito blue and vermilion: they stay apart in greyscale and for colour-blind readers
_APPROACH = "#0072B2"
_RETRACT = "#D55E00"


def _axes_for(res: ForceResult) -> tuple[str, str, str, str]:
    """(x kind, y kind, x label, y label) from what the result can support."""
    have_sep = all(b.sep is not None for b in res.branches)
    have_force = all(b.force is not None for b in res.branches)
    if have_sep and have_force:
        return "sep", "force", "Tip-sample separation (nm)", "Force (nN)"
    if have_sep:
        return "sep", "defl", "Tip-sample separation (nm)", f"Deflection ({res.unit})"
    if have_force:
        return "z", "force", "Z position (nm)", "Force (nN)"
    return "z", "defl", "Z position (nm)", f"Deflection ({res.unit})"


def render_force_figure(
    res: ForceResult,
    *,
    title: str = "",
    fmt: str = "png",
    style: str = "default",
    dpi: int | None = None,
    width_in: float | None = None,
    height_in: float | None = None,
) -> bytes:
    from quantized.calc.figure_fonts import font_family_rc
    from quantized.calc.figure_labels import safe_mathtext_label
    from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
    from quantized.calc.figure_styles import figure_style

    if fmt not in ("png", "pdf", "svg"):
        raise ValueError("fmt must be png, pdf or svg")
    st = figure_style(style)
    xk, yk, xl, yl = _axes_for(res)
    rc = {
        **font_family_rc(st),
        "font.size": st.font_size,
        "axes.labelsize": st.font_size,
        "axes.titlesize": st.title_font_size,
        "legend.fontsize": st.legend_font_size,
    }
    with render_scope(rc):
        fig = new_figure(figsize=(width_in or st.fig_width_in, height_in or st.fig_height_in))
        ax = fig.subplots()
        colours = {"approach": _APPROACH, "retract": _RETRACT}
        for b in res.branches:
            x = b.sep if xk == "sep" else b.z
            y = b.force if yk == "force" else (b.u - b.baseline)
            if x is None or y is None:
                continue
            ax.plot(
                np.asarray(x),
                np.asarray(y),
                color=colours[b.name],
                lw=st.line_width,
                label=b.name.capitalize(),
            )
        ax.axhline(0.0, color="0.45", lw=st.line_width_thin, ls="--", label="Baseline (zero)")
        if xk == "sep":
            ax.axvline(0.0, color="0.15", lw=st.line_width_thin, ls=":", label="Contact point")
        adh = res.q.get("adhesion_force")
        retract = next((b for b in res.branches if b.name == "retract"), None)
        if (
            adh is not None
            and adh.value is not None
            and retract is not None
            and yk == "force"
            and retract.force is not None
        ):
            i = int(np.argmin(retract.force))
            xi = retract.sep[i] if xk == "sep" and retract.sep is not None else retract.z[i]
            err = f" \u00b1 {adh.error:.2g}" if adh.error is not None else ""
            ax.plot(
                [xi],
                [retract.force[i]],
                "o",
                ms=st.marker_size + 2,
                mfc="none",
                mec="0.1",
                mew=1.2,
                label=safe_mathtext_label(f"Adhesion {adh.value:.3g}{err} nN"),
            )
        ax.set_xlabel(safe_mathtext_label(xl))
        ax.set_ylabel(safe_mathtext_label(yl))
        if title:
            ax.set_title(safe_mathtext_label(title))
        if st.grid_alpha > 0:
            ax.grid(alpha=st.grid_alpha)
        leg = ax.legend(loc="best", frameon=st.legend_box)
        leg.set_zorder(5)
        fig.tight_layout()
        return savefig_bytes(fig, fmt, dpi=int(dpi) if dpi is not None else int(st.dpi))
