"""A right-hand Y axis on a box or violin figure (ledger F-967; canvas twin
``frontend/src/components/Stage/statRightSpace.ts`` and ``statRightAxisPaint.ts``).

``box_layout["right"]`` = ``{"on": [bool per group], "lim": [lo, hi], "title": str,
"step": float}``: the groups flagged ``on`` are drawn against a right axis spanning ``lim``; the
others against the left axis, whose span is the request's ``y_domain``. Both drawings are linear,
so a group on the right is mapped ONTO the left axis' span (``right_spaced``: every quartile,
whisker, kernel and point moves by the same affine map, which commutes with them) and the
right axis is a twin whose ticks read the true values (``add_right_axis``). The numbers a figure
prints (n, the axis table) come from the request, never from the mapped data.

Pure layer: numpy and matplotlib only.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib.ticker import FixedLocator
from numpy.typing import ArrayLike

from quantized.calc.figure_labels import safe_mathtext_label

__all__ = ["add_right_axis", "facet_right", "right_spaced"]

_KINDS = ("box", "violin")


def _spec(
    kind: str, n: int, y_domain: Sequence[float] | None, box_layout: Mapping[str, Any] | None
) -> tuple[list[bool], tuple[float, float], tuple[float, float], str] | None:
    """``(on, left span, right span, title)`` of a request that carries a right axis, else None;
    a malformed one raises ``ValueError`` (a 422 on the route), never a silently one-axis figure."""
    right = (box_layout or {}).get("right")
    if not right:
        return None
    if kind not in _KINDS:
        raise ValueError(f"a right-hand Y axis applies to {_KINDS}, not {kind!r}")
    on = [bool(v) for v in right.get("on") or []]
    lim, left = right.get("lim"), y_domain
    if len(on) != n:
        raise ValueError("the right-axis flags must be one per group")
    if left is None or len(left) != 2 or not float(left[1]) > float(left[0]):
        raise ValueError("a right-hand Y axis needs the left span (y_domain)")
    if lim is None or len(lim) != 2 or not float(lim[1]) > float(lim[0]):
        raise ValueError("the right-hand Y axis needs a span with lo < hi")
    return (
        on, (float(left[0]), float(left[1])), (float(lim[0]), float(lim[1])),
        str(right.get("title") or ""),
    )


def facet_right(panel: Mapping[str, Any]) -> dict[str, Any] | None:
    """A facet panel's ``right`` as the ``box_layout`` the flat figure takes (None: it has none).
    The assignment (``on``) is per column and the same in every panel; the span is the panel's own
    (autoscaled over its right-hand columns) unless the request typed one, and then every panel
    carries that one, as the left axis of a grid does."""
    right = panel.get("right")
    return {"right": right} if right else None


def right_spaced(
    data: list[ArrayLike] | ArrayLike,
    kind: str,
    y_domain: Sequence[float] | None,
    box_layout: Mapping[str, Any] | None,
) -> list[ArrayLike] | ArrayLike:
    """``data`` with the groups drawn on the right axis mapped onto the left axis' span."""
    spec = box_layout and (box_layout.get("right") or None)
    if not spec:
        return data
    if not isinstance(data, list):
        raise ValueError("a right-hand Y axis needs a list of groups")
    found = _spec(kind, len(data), y_domain, box_layout)
    assert found is not None
    on, (l0, l1), (r0, r1), _ = found
    k = (l1 - l0) / (r1 - r0)
    return [
        (l0 + (np.asarray(g, dtype=float) - r0) * k) if flag else g
        for g, flag in zip(data, on, strict=True)
    ]


def add_right_axis(
    ax: Any,
    kind: str,
    n: int,
    y_domain: Sequence[float] | None,
    box_layout: Mapping[str, Any] | None,
) -> Any | None:
    """The twin axis carrying the right-hand ticks and title (None: the request has none)."""
    found = _spec(kind, n, y_domain, box_layout)
    if found is None:
        return None
    _, _, (r0, r1), title = found
    step = (box_layout or {}).get("right", {}).get("step")
    twin = ax.twinx()
    twin.set_ylim(r0, r1)
    if step:  # Origin's ticks: from the first end, one step apart
        n = int((r1 - r0) / float(step) + 1e-9)
        twin.yaxis.set_major_locator(FixedLocator([r0 + k * float(step) for k in range(n + 1)]))
    if title:  # reads downward, as Origin's right title does
        twin.set_ylabel(safe_mathtext_label(title), rotation=270, va="bottom")
    ax.tick_params(axis="y", which="both", right=False)  # the right ticks are the twin's
    for side in ("top", "left", "bottom"):
        twin.spines[side].set_visible(False)
    twin.spines["right"].set_visible(True)
    return twin
