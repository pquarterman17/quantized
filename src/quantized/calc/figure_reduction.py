"""A page that is laid out wider and written smaller as a whole.

A crowded page is laid out wider and drawn smaller (``figure_page_plan``), as a printer reduces a
page: every text, line, gap and symbol by the one factor ``fig.qz_reduced``. Layout happens at the
wide size; only the written file is reduced, so nothing is measured twice. A raster is written at
the dpi times the factor (its pixels, and the dpi it states, are those of the small page). A
vector file is scaled as a whole by its own backend (``figure_reduced``). Sizes in points mean the
wide page while a figure is laid out, so a rule with a smallest size asks :func:`least_pt`.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

__all__ = [
    "LEAST_LEGEND_PT",
    "LEAST_PT",
    "least_legend_pt",
    "least_pt",
    "least_share",
    "reduced_kwargs",
    "reduction",
]

LEAST_PT = 5.0  # text under this is hard to read (figure_page_scale.SMALL_TEXT_PT)
LEAST_LEGEND_PT = 4.0  # on a reduced page: a small legend beats one across an axis title
_VECTOR = ("pdf", "svg", "eps")
_BACKEND = "module://quantized.calc.figure_reduced"


def reduction(fig: Any) -> float:
    """The factor ``fig`` is written at (1 = as laid out)."""
    return float(getattr(fig, "qz_reduced", 1.0))


def least_pt(fig: Any, least: float = LEAST_PT) -> float:
    """The smallest size a text of ``fig`` may be laid out at to be ``least`` points as written."""
    return least / reduction(fig)


def least_legend_pt(fig: Any) -> float:
    """:func:`least_pt` for the names of a legend."""
    return least_pt(fig) if reduction(fig) == 1.0 else least_pt(fig, LEAST_LEGEND_PT)


def least_share(fig: Any, size: float, least: float, pt: float = LEAST_PT) -> float:
    """How far a rule may shrink one text of ``size`` points on its own: to its share ``least``,
    but on a page that is written smaller as a whole never under ``pt`` points as written."""
    k = reduction(fig)
    return least if k == 1.0 else max(least, min(1.0, pt / (size * k)))


def reduced_kwargs(fig: Any, fmt: str, kwargs: Mapping[str, Any]) -> dict[str, Any]:
    """``savefig``'s keyword arguments for ``fig``: unchanged unless it is reduced."""
    k = reduction(fig)
    if k == 1.0:
        return dict(kwargs)
    dpi = float(kwargs.get("dpi") or fig.dpi)
    out = {**kwargs, "dpi": dpi * k}
    if fmt in _VECTOR:
        out["backend"] = _BACKEND
    else:
        out["pil_kwargs"] = {**(kwargs.get("pil_kwargs") or {}), "dpi": (dpi, dpi)}
    return out
