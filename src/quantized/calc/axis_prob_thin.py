"""Which labels a probability axis keeps when it is too short for all of them.

The twin of ``thinProbTicks`` in ``frontend/src/lib/axisScales.ts`` (pinned by
``tests/fixtures/wire/axis_scales.json``). The majors are chosen by IMPORTANCE and in pairs, so an
axis reads symmetrically and its middle is never the one that gives way: 50 first, then 1 / 99,
10 / 90, 5 / 95, 25 / 75, 20 / 80, 30 / 70, 40 / 60, then the far tails, the nearer to the middle
first. A group (1 and 99) is labelled whole or not at all; each member must sit at least
``PROB_MIN_GAP_PX`` from every label already kept. Pure.
"""

from __future__ import annotations

from collections.abc import Sequence

__all__ = ["PROB_MIN_GAP_PX", "thin_by_importance"]

PROB_MIN_GAP_PX = 20.0
"""The least gap (px at 96 to the inch) between two probability labels."""

_PRIORITY = (50.0, 1.0, 10.0, 5.0, 25.0, 20.0, 30.0, 40.0)


def _rank(share: float) -> float:
    return _PRIORITY.index(share) if share in _PRIORITY else len(_PRIORITY) + 1000 - share


def thin_by_importance(shares: Sequence[float], zs: Sequence[float], ppz: float) -> list[int]:
    """The indices kept, ascending. ``shares[i]`` is the distance of tick ``i`` from its nearer
    end in percent (``min(p, 100 - p)``, 9 significant digits), ``zs[i]`` its position and
    ``ppz`` the pixels per unit of position."""
    groups: dict[float, list[int]] = {}
    for i, s in enumerate(shares):
        groups.setdefault(s, []).append(i)

    def fits(i: int, among: list[int]) -> bool:
        return all(abs(zs[i] - zs[j]) * ppz >= PROB_MIN_GAP_PX - 1e-9 for j in among)

    kept: list[int] = []
    for s in sorted(groups, key=_rank):
        add: list[int] = []
        for i in groups[s]:
            if fits(i, kept) and fits(i, add):
                add.append(i)
        if len(add) == len(groups[s]):
            kept.extend(add)
    return sorted(kept)
