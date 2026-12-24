"""Map-stack fit: why the pixel loop is NOT parallelised (it is order dependent, by design).

A pixel whose fit did not converge from its own automatic start is retried from the last
pixel that did converge (``fit_map_stack``, "Starts" in its header). So a pixel's result can
depend on which pixels were fitted before it. Fitting pixels in parallel (or in another
order) would make the maps depend on scheduling. This test pins that dependence on a real
stack: the same two curves, in the two orders, give a different outcome for the noisy one.

Found by a seed search over a Gaussian curve (seed 39: the noisy pixel converges only when
it follows the clean one).
"""

from __future__ import annotations

import numpy as np

from quantized.calc.fit_models import evaluate
from quantized.calc.map_ops import MapGrid
from quantized.calc.map_stack_fit import fit_map_stack

X = np.linspace(0, 10, 12)
SEED = 39


def _stack(first: np.ndarray, second: np.ndarray) -> list[MapGrid]:
    """One data row (two pixels, ``first`` then ``second``) and one all-NaN row."""
    layers = []
    for k in range(X.size):
        z = np.array([[first[k], second[k]], [np.nan, np.nan]])
        layers.append(MapGrid(
            x=np.arange(2, dtype=float), y=np.arange(2, dtype=float), z=z,
            x_label="x", x_unit="mm", y_label="y", y_unit="mm", z_unit="cts", metadata={},
        ))
    return layers


def _curves() -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(SEED)
    base = np.asarray(evaluate("Gaussian", X, np.array([0, 1, 5, 1.0])), float)
    clean = base + rng.normal(0, 0.02, X.size)
    q = np.array([0, 1, 5, 1.0]) * (1 + 0.05 * rng.standard_normal(4))
    noisy = np.asarray(evaluate("Gaussian", X, q), float) + rng.normal(0, 0.6, X.size)
    return clean, noisy


def test_a_pixel_can_converge_only_when_it_follows_a_converged_neighbour() -> None:
    clean, noisy = _curves()
    after = fit_map_stack(_stack(clean, noisy), X, "Gaussian")  # noisy is pixel (0, 1)
    first = fit_map_stack(_stack(noisy, clean), X, "Gaussian")  # noisy is pixel (0, 0)
    assert np.isfinite(after.params[:, 0, 1]).all()
    assert np.isnan(first.params[:, 0, 0]).all()
    # The clean pixel is unaffected by the order, as it converges from its own start.
    np.testing.assert_allclose(after.params[:, 0, 0], first.params[:, 0, 1], rtol=1e-6)
    assert first.summary["n_failed"] == 1 and after.summary["n_failed"] == 0
