"""Scatter plots with marginal histograms of a ``.opju`` page (plan item 51, F-147).

Origin's ``plot_marginal`` X-Function builds ONE page of three layers (specimen
``marginal``, Origin 2026b COM, 2026-11-29): the scatter (plot 201) and, for
``top:=hist`` / ``right:=hist``, two histogram layers (plot 219, no X: ``xof``
is the row-index ``_A``) that plot the scatter's own X column (top strip) and
Y column (right strip, ``axes_exchanged``). The layers carry their template as
a path in their records: ``Marginal_Scatter.otpu`` on the scatter,
``Marginal_Hist.otpu`` on both strips (the page's own token is the cut
``Marginal_``, which would not tell a histogram strip from a box or rug one).

Imported as layers, only the scatter drew and the two strips were left out.
Such a page is now ONE figure whose curve is tagged ``plotType`` ``"marginal"``
(the Stat Stage's marginal plot, histogram strips): the strips are taken from
the scatter's own columns, never from the strip layers' records. Everything
else keeps the old outcome (``Marginal_Box`` / rug templates have no specimen;
a page whose strips do not plot exactly the scatter's X and Y columns, or whose
layer count differs, is left as layers). The figure carries
``histogram_bins_not_decoded``: Origin's bin width is not decoded.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opju_stat_plots import HISTOGRAM_BINS_NOT_DECODED
from quantized.io.origin_project.opju_text_frames import layer_text

__all__ = ["apply_marginal"]

_SCATTER = "marginal_scatter.otpu"
_HIST = "marginal_hist.otpu"


def _templates(layer: dict[str, Any]) -> set[str]:
    """The ``.otpu`` template file names (lower case, no directory) in the layer."""
    out: set[str] = set()
    for a in layer_text(layer):
        if isinstance(a, str) and a.lower().endswith(".otpu"):
            out.add(a.replace("\\", "/").rpartition("/")[2].lower())
    return out


def _strip_of(layer: dict[str, Any], book: object, column: object, exchanged: bool) -> bool:
    """``True`` when ``layer`` is a histogram strip of exactly ``(book, column)``."""
    omitted = layer.get("curve_sheet_omitted") or []
    return (
        _templates(layer) == {_HIST}
        and not layer.get("curves")
        and bool(layer.get("axes_exchanged")) is exchanged
        and len(omitted) == 1
        and omitted[0].get("book") == book
        and omitted[0].get("y") == column
    )


def _marginal_page(layers: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The scatter layer retagged as a marginal plot, or ``None`` (module docstring)."""
    if len(layers) != 3 or [f.get("layer") for f in layers] != [1, 2, 3]:
        return None
    scatter, top, right = layers
    curves = scatter.get("curves") or []
    if _templates(scatter) != {_SCATTER} or len(curves) != 1 or scatter.get("axes_exchanged"):
        return None
    c = curves[0]
    if c.get("plotType") or not c.get("x") or not c.get("y") or c["x"] == c["y"]:
        return None
    if not _strip_of(top, c.get("book"), c["x"], False):
        return None
    if not _strip_of(right, c.get("book"), c["y"], True):
        return None
    return {
        **scatter,
        "curves": [{**{k: v for k, v in c.items() if k != "style"}, "plotType": "marginal"}],
        HISTOGRAM_BINS_NOT_DECODED: "marginal",
    }


def apply_marginal(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figs`` with each Origin marginal-histogram page folded into one figure."""
    by_page: dict[str, list[dict[str, Any]]] = {}
    for f in figs:
        if f.get("name"):
            by_page.setdefault(str(f["name"]), []).append(f)
    folded: dict[str, dict[str, Any]] = {}
    for name, layers in by_page.items():
        one = _marginal_page(layers)
        if one is not None:
            folded[name] = one
    if not folded:
        return figs
    out: list[dict[str, Any]] = []
    for f in figs:
        name = str(f.get("name") or "")
        if name not in folded:
            out.append(f)
        elif f.get("layer") == 1:
            out.append(folded[name])
    return out
