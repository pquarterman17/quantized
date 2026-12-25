"""The MATLAB-port starting guesses do not depend on the order of the rows."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_models import evaluate

X = np.linspace(0.5, 10.0, 96)
CASES = {
    "Linear": [2.0, 1.0],
    "Exponential Decay": [5.0, 2.0, 1.0],
    "Tanh": [3.0, 1.0, 5.0, 0.0],
    "Logistic": [5.0, 1.5, 4.0, 1.0],
    "Gaussian": [5.0, 4.0, 0.8],
    "Curie-Weiss": [2.0, -3.0],
}


@pytest.mark.parametrize("model", CASES)
def test_guess_is_the_same_for_any_row_order_and_with_gaps(model: str) -> None:
    y = evaluate(model, X, CASES[model])
    expected = auto_guess(model, X, y)
    shuffle = np.random.default_rng(1).permutation(X.size)
    assert auto_guess(model, X[::-1], y[::-1]) == pytest.approx(expected, rel=1e-12)
    assert auto_guess(model, X[shuffle], y[shuffle]) == pytest.approx(expected, rel=1e-12)
    gapped_x = np.concatenate([[np.nan], X, [3.0]])
    gapped_y = np.concatenate([[1.0], y, [np.nan]])
    assert auto_guess(model, gapped_x, gapped_y) == pytest.approx(expected, rel=1e-12)


def test_repeated_x_gives_a_finite_sigmoid_rate() -> None:
    x = np.repeat(X, 2)
    guess = auto_guess("Logistic", x, evaluate("Logistic", x, CASES["Logistic"]))
    assert np.all(np.isfinite(guess))
