"""Local-overlap correlation on a large constant offset, against the known shift."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.map_correlate import correlate_maps
from quantized.calc.map_ops import read_grid
from test_map_audit5 import _map


def test_local_correlation_ignores_a_large_offset() -> None:
    base = np.random.default_rng(5).standard_normal((48, 48))
    u = np.arange(32.0)
    a = read_grid(_map(base[8:40, 8:40] + 1e5, u, u))
    b = read_grid(_map(base[8:40, 3:35] + 1e5, u, u))  # b[:, i] = a[:, i - 5]
    _, peak = correlate_maps(a, b, normalize="local")
    assert abs(peak.offset_x) == pytest.approx(5.0, abs=0.05)
    assert peak.offset_y == pytest.approx(0.0, abs=0.05)
    assert peak.value == pytest.approx(1.0, abs=1e-6)
