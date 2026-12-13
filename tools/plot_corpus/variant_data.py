"""Planted, seeded data for the variant specimens (same bytes every run).

A family builds ONE worksheet shape; every variant of the family starts from a
fresh project holding exactly this data, so the saved projects differ only in
the property the variant changes.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np

__all__ = ["DataSpec", "build_columns", "build_sheet", "DATA_KINDS"]

ROWS = 12


@dataclass(frozen=True)
class DataSpec:
    """``kind`` picks the value pattern; ``ny`` Y-like columns follow the X."""

    kind: str
    ny: int
    # LabTalk ``wks.colN.type`` per column (1 Y, 4 X, 6 Z); default X then Y...
    designations: tuple[int, ...] | None = None


def _rng() -> np.random.Generator:
    return np.random.default_rng(35)


def _x(n: int = ROWS) -> list[Any]:
    return [float(v) for v in np.arange(1.0, n + 1)]


def _uniform(ny: int) -> list[list[Any]]:
    r = _rng()
    return [_x()] + [[round(float(v), 3) for v in r.uniform(1, 5, ROWS)] for _ in range(ny)]


def _steps(ny: int) -> list[list[Any]]:
    return [_x(), [2.0, 5.0, 3.0, 7.0, 4.0, 8.0, 3.0, 6.0, 9.0, 5.0, 7.0, 4.0][:ROWS]]


def _vector(ny: int) -> list[list[Any]]:
    """X, Y, then (angle deg, magnitude) for XYAM or (x2, y2) for XYXY."""
    r = _rng()
    x = np.tile(np.arange(1.0, 5.0), 3)
    y = np.repeat(np.arange(1.0, 4.0), 4)
    return [
        [float(v) for v in x],
        [float(v) for v in y],
        [round(float(v), 2) for v in r.uniform(0, 180, ROWS)],
        [round(float(v), 2) for v in r.uniform(0.3, 1.0, ROWS)],
    ][: ny + 1]


def _vector_xyxy(ny: int) -> list[list[Any]]:
    cols = _vector(3)
    x2 = [round(a + 0.5 * m, 3) for a, m in zip(cols[0], cols[3], strict=True)]
    y2 = [round(a + 0.3 * m, 3) for a, m in zip(cols[1], cols[3], strict=True)]
    return [cols[0], cols[1], x2, y2]


def _ridge(ny: int) -> list[list[Any]]:
    x = np.linspace(0.0, 10.0, 41)
    cols: list[list[Any]] = [[float(v) for v in x]]
    for mu in (3.0, 5.0, 7.0)[:ny]:
        cols.append([round(float(v), 5) for v in np.exp(-0.5 * ((x - mu) / 1.2) ** 2)])
    return cols


def _dist(ny: int) -> list[list[Any]]:
    r = _rng()
    n = 40
    cols: list[list[Any]] = [[float(v) for v in np.arange(1.0, n + 1)]]
    for mu, sd in ((10, 2), (13, 3), (8, 1.5))[:ny]:
        cols.append([round(float(v), 4) for v in r.normal(mu, sd, n)])
    return cols


def _xy(ny: int) -> list[list[Any]]:
    r = _rng()
    x = np.round(r.normal(0, 1, 60), 4)
    return [[float(v) for v in x], [round(float(v), 4) for v in 0.6 * x + r.normal(0, 0.8, 60)]]


def _labels(ny: int) -> list[list[Any]]:
    """Raw category labels repeated by their count (Pareto of raw data)."""
    labels = ["alpha"] * 42 + ["beta"] * 27 + ["gamma"] * 15 + ["delta"] * 9 + ["eps"] * 4
    return [list(labels)]


# Integer samples for the histogram-layer specimens: every column holds values EXACTLY on
# the interior bin edges (-10, 10, 30, 50, 70 for begin -30 / width 20) and at the range
# ends (-30, 80), all inside -30..80. A column "X" (1..14) is the scatter's X.
HIST_SAMPLES: tuple[tuple[int, ...], ...] = (
    (-30, -10, -10, 0, 10, 10, 15, 30, 30, 45, 50, 50, 60, 80),
    (-25, -10, -5, 5, 10, 20, 30, 35, 40, 50, 55, 70, 75, 80),
    (-30, -20, -10, 10, 10, 25, 30, 30, 50, 50, 65, 70, 70, 80),
)


def _hist(ny: int) -> list[list[Any]]:
    n = len(HIST_SAMPLES[0])
    return [[float(i) for i in range(1, n + 1)]] + [
        [float(v) for v in col] for col in HIST_SAMPLES[:ny]
    ]


# Samples whose AUTOMATIC bins (AutoBin 1) Origin draws as begin -5 / width 5, the shape of the
# SOP_meas carriers of ledger F-280; see ``variant_recipes_hist``. Minimum -4.2, maximum 36.4.
HIST_SMALL_SAMPLES: tuple[tuple[float, ...], ...] = (
    (-4.2, -1.5, 0.8, 3.1, 6.6, 9.9, 12.3, 15.8, 19.4, 23.0, 26.7, 30.1, 33.5, 36.4),
    (-3.8, -0.6, 1.9, 4.4, 7.7, 10.2, 13.9, 17.1, 20.5, 24.4, 27.8, 31.2, 34.9, 35.9),
    (-2.9, 0.4, 2.2, 5.5, 8.3, 11.6, 14.4, 18.8, 21.9, 25.3, 28.6, 32.0, 34.1, 36.1),
)


def _hist_small(ny: int) -> list[list[Any]]:
    n = len(HIST_SMALL_SAMPLES[0])
    return [[float(i) for i in range(1, n + 1)]] + [list(c) for c in HIST_SMALL_SAMPLES[:ny]]


# Box settings (wave 49): column 1 doubles at every row, so its quartiles differ under every
# percentile rule (n = 12: 4/8 at the first quartile, 256/512 at the third); column 2 has one value
# far past its fences (40 against 3..9) so an outlier exists. Column X is 1..12.
BOX_SKEW: tuple[tuple[float, ...], ...] = (
    (1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048),
    (3, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 40),
)


# Both outlier tiers in one column (lane stat-looks, F-1010): 18 sits past the 1.5 x IQR fence
# (15) and 40 past the 3 x IQR fence, so a mild outlier AND an extreme one are drawn in every box.
BOX_TIERS: tuple[float, ...] = (3, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 18, 40)


def _box_tiers(ny: int) -> list[list[Any]]:
    return [[float(i) for i in range(1, len(BOX_TIERS) + 1)]] + [
        [v + 2.0 * k for v in BOX_TIERS] for k in range(ny)
    ]


# The extreme-outlier FENCE (F-1011): 38 base values put Q1 = 5, the median 7 and Q3 = 9 (IQR 4)
# whatever the four tail values do (they sit above rank 38 of 42), so the whisker fence is 15 and a
# 3 x IQR fence is 21. Column 2 is the mirror (12 - v), so the tail is below Q1 there.
FENCE_BASE: tuple[float, ...] = (3.0,) * 3 + (5.0,) * 12 + (7.0,) * 10 + (9.0,) * 13
FENCE_TAIL: tuple[float, ...] = (14.5, 16.0, 20.5, 21.5)


def _box_fence(ny: int) -> list[list[Any]]:
    up = [*FENCE_BASE, *FENCE_TAIL]
    cols = [up, [12.0 - v for v in up]]
    return [[float(i) for i in range(1, len(up) + 1)]] + cols[:ny]


def _box_skew(ny: int) -> list[list[Any]]:
    return [_x()] + [[float(v) for v in col] for col in BOX_SKEW[:ny]]


def _box_even(ny: int) -> list[list[Any]]:
    """``ny`` columns of the same spread, each shifted up, so every box is big enough to see."""
    spread = (0.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 12.0, 13.0, 15.0, 19.0)
    return [_x()] + [[10.0 * k + v + 3.0 * (k % 2) for v in spread] for k in range(ny)]


DATA_KINDS: dict[str, Any] = {
    "box_skew": _box_skew,
    "box_even": _box_even,
    "box_tiers": _box_tiers,
    "box_fence": _box_fence,
    "hist": _hist,
    "hist_small": _hist_small,
    "uniform": _uniform,
    "steps": _steps,
    "vector": _vector,
    "vector_xyxy": _vector_xyxy,
    "ridge": _ridge,
    "dist": _dist,
    "xy": _xy,
    "labels": _labels,
}


X_FIRST_KINDS = ("ridge", "dist", "box_skew", "box_even", "box_tiers", "box_fence")


def build_columns(spec: DataSpec) -> list[list[Any]]:
    return DATA_KINDS[spec.kind](spec.ny)  # type: ignore[no-any-return]


def default_designations(spec: DataSpec, ncols: int) -> tuple[int, ...]:
    if spec.designations is not None:
        return spec.designations
    if spec.kind == "labels":
        return (1,)
    return (4,) + (1,) * (ncols - 1)


def build_sheet(session: Any, spec: DataSpec) -> str:
    """Fresh book ``Specimen`` filled with ``spec``; returns its short name.
    Leaves every Y-like column selected (the X column excluded for ridge/dist
    shapes, whose recipes plot the selection)."""
    cols = build_columns(spec)
    desig = default_designations(spec, len(cols))
    session.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = str(session.lts('"%H"'))
    session.lt(f"wks.ncols = {len(cols)};")
    for ci, (col, d) in enumerate(zip(cols, desig, strict=True), start=1):
        if isinstance(col[0], str):
            session.lt(f"wks.col{ci}.format = 2;")
        session.lt(f"wks.col{ci}.type = {d};")
        session.app.PutWorksheet(f"[{short}]1", [[v] for v in col], 0, ci - 1)
    first = 2 if spec.kind in X_FIRST_KINDS else 1
    session.lt(f"win -a {short}; worksheet -s {first} 0 {len(cols)} 0;")
    return short
