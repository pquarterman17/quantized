"""Which rows count as repeated readings of one x: clearly different x values never do.

Reference: the row-to-row central difference written out below, and arithmetic on the typed values."""

import numpy as np
import pytest

from quantized.calc.processing import derivative, log_derivative
from quantized.calc.repeated_readings import reading_groups


def _row_to_row(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    g = [(y[1] - y[0]) / (x[1] - x[0])]
    g += [(y[i + 1] - y[i - 1]) / (x[i + 1] - x[i - 1]) for i in range(1, len(x) - 1)]
    g.append((y[-1] - y[-2]) / (x[-1] - x[-2]))
    return np.array(g)


@pytest.mark.parametrize(
    ("x", "power"),
    [
        ([*range(2, 11), 300], 1.5),
        ([10, 12, 14, 16, 300], 2.0),
        ([1, 10, 100, 1000, 10000], 2.0),
    ],
    ids=["short-run-and-far-point", "x2-and-far-point", "decades"],
)
def test_distinct_x_values_are_differentiated_row_to_row(x: list[int], power: float) -> None:
    xv = np.array(x, dtype=float)
    y = xv**power
    assert reading_groups(xv) is None
    np.testing.assert_allclose(derivative(xv, y), _row_to_row(xv, y), rtol=1e-12)
    np.testing.assert_allclose(log_derivative(xv, y), xv / y * _row_to_row(xv, y), rtol=1e-12)


@pytest.mark.parametrize("jitter", [0.0, 1e-4], ids=["exact", "noisy"])
def test_log_spaced_x_read_three_times_is_grouped(jitter: float) -> None:
    rng = np.random.default_rng(3)
    centres = np.logspace(0, 3, 60)
    x = np.repeat(centres, 3) * (1 + jitter * rng.standard_normal(180))
    gid = reading_groups(x)
    assert gid is not None
    np.testing.assert_array_equal(gid, np.repeat(np.arange(60), 3))
    got = log_derivative(x, x**2)
    assert np.all(np.abs(got[3:-3] - 2) < 0.05)


def test_noisy_readings_at_zero_field_and_a_large_offset() -> None:
    x = np.repeat([-200.0, -100, 0, 100, 200], 3) + np.tile([-0.1, 0.1, 0.05], 5)
    gid = reading_groups(x)
    assert gid is not None
    np.testing.assert_array_equal(gid, np.repeat(np.arange(5), 3))
    assert reading_groups(np.arange(8000.0, 8011)) is None
    assert reading_groups(np.array([296.0, 297, 298, 299])) is None


def test_a_sweep_turning_on_a_repeated_x_stays_finite() -> None:
    x = np.array([*range(1, 11), *range(10, 0, -1)], dtype=float)
    d = derivative(x, x**2)
    assert np.all(np.isfinite(d))
    # one-sided at the turn: (100 - 81) / (10 - 9)
    assert d[9] == d[10] == pytest.approx(19.0)
    assert log_derivative(x, x**2)[9:11] == pytest.approx([1.9, 1.9])
