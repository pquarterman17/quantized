"""A fitted curve over log-spaced bins is scaled by the bin width where it is drawn."""

from __future__ import annotations

import numpy as np
import pytest
from scipy import stats as sps

from quantized.calc.statplots_hist_opts import histogram_options


@pytest.mark.parametrize(
    ("height", "total"), [("count", None), ("percent", 100.0), ("probability", 1.0)]
)
def test_curve_is_the_expected_bar_of_the_bin_at_x(height: str, total: float | None) -> None:
    # fixed sample: the lognormal's own quantiles
    v = sps.lognorm.ppf((np.arange(400) + 0.5) / 400, 1.2, scale=50.0)
    out = histogram_options([v], bins=20, height=height, fit="lognorm", log=True)
    edges = np.asarray(out["edges"])
    x, y = np.asarray(out["fit"]["x"]), np.asarray(out["fit"]["pdf"])
    shape, loc, scale = sps.lognorm.fit(v, floc=0)
    n_or_total = float(v.size) if total is None else total
    centres = np.sqrt(edges[:-1] * edges[1:])
    want = n_or_total * sps.lognorm.pdf(centres, shape, loc, scale) * np.diff(edges)
    got = np.interp(np.log(centres), np.log(x), y)
    np.testing.assert_allclose(got, want, rtol=5e-3)
    # and it follows the bars (before: off by orders of magnitude at one end)
    bars = np.asarray(out["series"][0]["counts"])
    assert np.max(np.abs(got - bars)) < 0.15 * bars.max()
