"""Whether two axes stand on one frame: a panel and its second Y axis (:func:`same_frame`).

``get_position`` of a second axis is the panel's own, taken apart and put together again, so its
last digits may differ. Compared exactly, a right axis was then no part of its panel: its numbers
were not evened, and its lost title was not named. Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from typing import Any

__all__ = ["same_frame"]

_SAME = 1e-6  # of the page


def same_frame(a: Any, b: Any) -> bool:
    """Whether the axes ``a`` and ``b`` have the same frame on their figure."""
    if a is b:
        return True
    p, q = a.get_position(), b.get_position()
    pairs = ((p.x0, q.x0), (p.y0, q.y0), (p.x1, q.x1), (p.y1, q.y1))
    return all(abs(u - v) <= _SAME for u, v in pairs)
