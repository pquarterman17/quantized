"""``qz.fit_model`` p0 entries that are ``None`` are guessed from the data being fitted.

A recorded pipeline step keeps the starts the user typed and exports the rest
as ``None`` (pass 20, U3), so a script run on another dataset guesses from ITS
data, as the app's replay does. Pinned against the public ``auto_guess``.
"""

from __future__ import annotations

import numpy as np
import pytest

import quantized.api as qz
from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_start_auto import start_with_auto

X = np.linspace(0.0, 10.0, 40)


def test_none_entries_take_the_guess_on_this_data_and_typed_ones_stay() -> None:
    y = 3.0 * X + 1.0
    guess = auto_guess("Linear", X, y)
    start = start_with_auto("Linear", [None, 0.25], X, y, None, None)
    assert start[1] == 0.25
    np.testing.assert_allclose(start[0], guess[0])
    other = start_with_auto("Linear", [None, 0.25], X, 7.0 * X, None, None)
    assert abs(other[0] - start[0]) > 1.0  # a different sheet guesses a different start


def test_guess_is_clipped_into_the_bounds_and_all_typed_is_unchanged() -> None:
    y = 3.0 * X + 1.0
    assert start_with_auto("Linear", [None, 0.0], X, y, [0.0, 0.0], [1.0, 1.0])[0] == 1.0
    assert start_with_auto("Linear", [2.0, 5.0], X, y, None, None) == [2.0, 5.0]
    whole = start_with_auto("Linear", None, X, y, None, None)
    np.testing.assert_allclose(whole, auto_guess("Linear", X, y))


def test_fit_model_accepts_a_none_start_and_still_fits() -> None:
    y = 3.0 * X + 1.0
    r = qz.fit_model("Linear", X, y, p0=[None, 0.25])
    np.testing.assert_allclose(r["params"], [3.0, 1.0], rtol=1e-6, atol=1e-6)
    with pytest.raises(ValueError, match="entries"):
        qz.fit_model("Linear", X, y, p0=[None])
