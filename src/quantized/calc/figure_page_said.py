"""What a page of panels says about its text: that it was made smaller (:func:`smaller_note`), and
which panels lie on each other where that costs text (:func:`overlap_note`).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_page_shown import Shown, shown_on
from quantized.calc.figure_reduction import reduction

__all__ = ["overlap_note", "smaller_note"]


def smaller_note(fig: Any, shown: Shown | None = None) -> list[str]:
    """That the page's text was made smaller to fit it (``figure_page_plan``, the band rule); that
    it fits is said only where no text touches another and none is cut or covered."""
    plan = getattr(fig, "qz_band_plan", None)
    share = plan.scale if plan is not None else 1.0
    if reduction(fig) < 1.0:  # as its numbers came out: neither rule makes them too small to read
        share = min(
            (
                float(ticks[0].label1.get_fontsize()) * reduction(fig) / was
                for axis, was in getattr(fig, "qz_full_pt", ())
                if (ticks := axis.get_major_ticks())
            ),
            default=reduction(fig),
        )
    if share >= 1.0:
        return []
    now = shown or shown_on(fig)
    end = "" if now.touching or now.cut or now.covered else " so that it fits"
    return [f"The text of this page was made smaller ({round(share * 100)} %){end}."]


def overlap_note(shown: Shown, names: Sequence[str]) -> list[str]:
    """The panels a user has placed on each other, where text of one touches or hides text of the
    other: in one line, with the way out."""

    def meet(i: int, j: int) -> bool:
        a, b = shown.frames[i], shown.frames[j]
        return min(a[2], b[2]) - max(a[0], b[0]) > 1 and min(a[3], b[3]) - max(a[1], b[1]) > 1

    pairs = sorted(tuple(sorted(p)) for p in shown.clashing | shown.covered if len(p) == 2)
    said = [f"panel {names[i]} and panel {names[j]}" for i, j in pairs if meet(i, j)]
    if not said:
        return []
    who = ", ".join(said)
    return [
        f"P{who[1:]} overlap, so some of their text touches or is covered. "
        "Move them apart or make them smaller."
    ]
