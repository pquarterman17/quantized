"""Whether a ``.opju`` layer draws a legend at all, and which curves it lists (F-501).

**The gap.** The import drew quantized's default legend on every layer, listing every curve.
Origin draws a legend only where the layer holds a ``Legend`` object that is shown, and that
object lists the plots its text names (``\\l(n)`` lines): a page without one has no legend
(XPS_in_situ `Br_3d` opened with 15 entries where Origin's page has none), and a fit curve
the legend text does not name has no row (`Figure 5BC` `Graph2`, "Book10@3: Linear Fit").

**Presence.** In one layer's window the objects named ``Legend`` (or ``legend``) are counted.
None: the layer has no legend, ``show_legend`` is ``False``. One whose rectangle record
carries the HIDDEN flag (the same record and bit as an axis title's, ``opju_axis_frames``):
``False`` as well. A layer with no ``Legend`` but a visible ``Text`` object of ``\\l(n)`` lines
draws that object as its legend (``opju_legend_names``): no statement. A hidden one stays hidden.
Anything else (two objects of that name, an unproven flag, a window with no axis objects:
a tail cut off at a size cap) leaves the figure as it was.
Origin's own read-back (``legend_oracle``: ``exist`` and ``show`` of the layer's legend) is the
judge: ``tools/plot_corpus/legend_presence_judge.py``.

**Listing.** A figure whose legend text names plots keeps ``legend_unlisted``: the indices of
its curves that the text does not name. The apply gives each an EMPTY caption, which the
legend drops as a row while the curve stays plotted (screen and export alike).

Pure library: bytes and figures in, figures out.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opju_axis_frames import _HIDDEN, _flag
from quantized.io.origin_project.opju_figure_text import _object_headers
from quantized.io.origin_project.opju_legend_names import adopted_legends
from quantized.io.origin_project.opju_text_records import text_records

__all__ = ["adopted_legend_pt", "apply_legend_listing", "legend_presence"]


# The axis objects a layer window holds. A layer needs the bottom X title object and at least one
# more: a categorical page (`sm_pair_changed`: category names on the left, no left title object)
# has `YR`, `XT`, `XB` but no `YL` (F-1460), so `YL` is not required.
_AXIS_OBJECTS = frozenset({"xb", "yl", "yr", "xt"})


def _is_layer_window(names: set[str]) -> bool:
    return "xb" in names and len(names & _AXIS_OBJECTS) >= 2


def legend_presence(b: bytes, start: int, end: int) -> dict[str, Any]:
    """``{"show_legend": False}`` for a layer window proven to draw no legend, else ``{}``."""
    names = [(pos, name.lower()) for pos, name in _object_headers(b, start, end)]
    if not _is_layer_window({n for _, n in names}):
        return {}  # a window that shows no axis objects is not a layer window (a cut-off tail)
    flags = [_flag(b, pos) for pos, name in names if name == "legend"]
    if not flags:
        # a Text object that holds the legend lines IS the legend (opju_legend_names, F-640)
        headers = _object_headers(b, start, end)
        if adopted_legends(headers, text_records(b, start, end)):
            return {}
        return {"show_legend": False}
    if len(flags) == 1 and flags[0] in _HIDDEN:
        return {"show_legend": False}
    return {}


def adopted_legend_pt(b: bytes, start: int, end: int) -> dict[str, int]:
    """``{"legend": size}``: the point size of a layer's single ``Text`` object adopted as its
    legend (F-640), when the layer has no ``Legend`` object and the record states a size."""
    headers = _object_headers(b, start, end)
    if any(n.lower() == "legend" for _, n in headers):
        return {}
    found = adopted_legends(headers, text_records(b, start, end))
    return {"legend": found[0][1].font} if len(found) == 1 and found[0][1].font > 0 else {}


def apply_legend_listing(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figs`` with ``legend_unlisted`` on each figure whose legend text leaves curves out."""
    out: list[dict[str, Any]] = []
    for fig in figs:
        labels = fig.get("legend_labels") or []
        curves = fig.get("curves") or []
        if fig.get("show_legend") is False or not any(labels) or not curves:
            out.append(fig)
            continue
        unlisted = [i for i in range(len(curves)) if i >= len(labels) or not labels[i]]
        out.append({**fig, "legend_unlisted": unlisted} if unlisted else fig)
    return out
