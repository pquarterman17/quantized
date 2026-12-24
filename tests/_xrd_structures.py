"""Atom lists of structures the phase database does not tabulate (test oracles)."""

from __future__ import annotations


def _r(points: list[tuple[float, float, float]]) -> list[tuple[float, float, float]]:
    """R centering, obverse setting on hexagonal axes."""
    shifts = [(0, 0, 0), (2 / 3, 1 / 3, 1 / 3), (1 / 3, 2 / 3, 2 / 3)]
    return [((x + a) % 1, (y + b) % 1, (z + c) % 1) for x, y, z in points for a, b, c in shifts]


def corundum_atoms(metal: str = "Al", z: float = 0.3522, x: float = 0.3063) -> list[list]:
    """R-3c: metal on 12c (0 0 z), O on 18e (x 0 1/4)."""
    m = _r([(0, 0, z), (0, 0, 0.5 - z), (0, 0, -z), (0, 0, 0.5 + z)])
    o = _r([(x, 0, 0.25), (0, x, 0.25), (-x, -x, 0.25), (-x, 0, 0.75), (0, -x, 0.75), (x, x, 0.75)])
    return [[metal, *p] for p in m] + [["O", *p] for p in o]


CORUNDUM = {"a": 4.7589, "b": 4.7589, "c": 12.991, "gamma": 120.0}
