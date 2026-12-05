# ruff: noqa: E501
"""The significance-mark cases of the text-overlap gallery: the brackets are the client's own layout
(`statCompareLayout`) for three significant pairs, so the export draws what the screen lays out."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any


def box_marks(
    stat: Callable[..., dict[str, Any]], w: float, h: float, typed: bool = False
) -> dict[str, Any]:
    """Boxes with the client's layout; `typed`: a 12 pt bracket text size."""
    y = (3.39048, 3.84288, 4.71752) if typed else (3.39048, 3.69048, 4.224312)
    return stat(
        "box",
        width_in=w,
        height_in=h,
        show_n=True,
        comparisons={
            "note": "Tukey HSD (all pairs, p adjusted), familywise alpha = 0.05; * p<0.05 ** p<0.01 *** p<0.001",
            "brackets": [
                {"a": 0, "b": 1, "y": y[0], "label": "***"},
                {"a": 1, "b": 2, "y": y[1], "label": "****"},
                {"a": 0, "b": 2, "y": y[2], "label": "**"},
            ],
            "tick": 0.06032,
            "top": 5.59216 if typed else 4.749096,
            **({"look": {"size": 12}} if typed else {}),
        },
    )


def bar_marks(
    cat: Callable[..., dict[str, Any]], w: float, h: float, typed: bool = False
) -> dict[str, Any]:
    """Bars with the client's own layout for three significant pairs (a typed bracket text size of
    12 pt reserves more room)."""
    y = (12.42368, 17.22368, 21.37088) if typed else (10.820096, 15.620096, 18.066944)
    marks: dict[str, Any] = {
        "note": "Tukey HSD",
        "brackets": [
            {"a": 0, "b": 1, "y": y[0], "label": "***"},
            {"a": 1, "b": 2, "y": y[1], "label": "****"},
            {"a": 0, "b": 2, "y": y[2], "label": "**"},
        ],
        "tick": 0.27648,
        "top": 25.37984 if typed else 20.47232,
    }
    if typed:
        marks["look"] = {"size": 12}
    return cat(
        width_in=w,
        height_in=h,
        series=["Hex"],
        values=[[4.8], [7.8], [12.5]],
        errors=[[0.7], [0.2], [0.3]],
        counts=[[10], [10], [10]],
        comparisons=marks,
    )
