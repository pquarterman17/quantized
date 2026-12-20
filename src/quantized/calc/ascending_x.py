"""Search a trace in ascending x, whatever order it is stored in.

The peak finders, the background estimators and the fits take a step from x (a width in
samples, a window, the SNIP clip) and walk the trace from low x to high x. An infrared,
Raman or XPS file is usually stored high to low, so ``median(diff(x))`` is negative and a
width of ``0.01 / step`` becomes ten billion samples: no peak is ever found, and the
background is the trace itself. The functions decorated here sort the trace by x first and
hand every array they return back in the order the trace came in. Peak and dip lists are
always by ascending centre, so reversing a file's arrays changes none of its results.
"""

from __future__ import annotations

import functools
from collections.abc import Callable
from typing import Any, Literal, TypeVar

import numpy as np
from numpy.typing import NDArray

__all__ = ["ascending_permutation", "ascending_x", "unsort"]

F = TypeVar("F", bound=Callable[..., Any])


def ascending_permutation(x: Any) -> NDArray[np.intp] | None:
    """The stable sort order of ``x``, or ``None`` when it is already non-decreasing."""
    xv = np.asarray(x, dtype=float).ravel()
    if xv.size < 2 or not bool(np.any(np.diff(xv) < 0)):
        return None
    return np.argsort(xv, kind="stable")


def unsort(order: NDArray[np.intp], values: Any) -> NDArray[np.float64]:
    """``values`` (in sorted order) put back in the order ``order`` was taken from."""
    arr = np.asarray(values, dtype=float)
    restored = np.empty_like(arr)
    restored[order] = arr
    return restored


def ascending_x(shape: Literal["array", "tuple"] = "tuple", *, at: int = 1) -> Callable[[F], F]:
    """Run ``fn(x, y, ...)`` on the trace sorted by x.

    ``shape="array"``: ``fn`` returns one array the length of the trace (a background).
    ``shape="tuple"``: ``fn`` returns a tuple whose item ``at`` is that array (a finder's
    ``(peaks, background)``); the other items are passed through."""

    def decorate(fn: F) -> F:
        @functools.wraps(fn)
        def wrapper(x: Any, y: Any, *args: Any, **kwargs: Any) -> Any:
            order = ascending_permutation(x)
            yv = np.asarray(y, dtype=float).ravel()
            if order is None or yv.size != order.size:
                return fn(x, y, *args, **kwargs)
            xs = np.asarray(x, dtype=float).ravel()[order]
            out = fn(xs, yv[order], *args, **kwargs)
            if shape == "array":
                return unsort(order, out)
            parts = list(out)
            parts[at] = unsort(order, parts[at])
            return tuple(parts)

        return wrapper  # type: ignore[return-value]

    return decorate
