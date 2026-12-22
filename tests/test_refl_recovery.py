"""Recovery with pulls: the fitted values and error bars of the several-data-set and
instrument features are honest.

For each experiment of ``_refl_recovery`` (one film in four fields with a magnetic SLD per
field; the same with a second domain and its factor per field; an angle offset; a sample
broadening) 30 seeds of noise are fitted and ``(fit - truth) / error`` is collected: its mean
must be near 0 and its spread near 1. A fit that slipped to another fringe (reduced
chi-squared above 2) is not counted; at least 60 % must not slip. The same experiments at
200 seeds gave mean pulls within +-0.08 and spreads 0.91 to 1.08 (2026-12-22).
"""

from __future__ import annotations

import numpy as np
import pytest

from _refl_recovery import EXPERIMENTS, pulls

SEEDS = 30


@pytest.mark.parametrize("name", sorted(EXPERIMENTS))
def test_pulls_are_centred_and_of_unit_size(name: str) -> None:
    truth, chans = EXPERIMENTS[name]()
    runs = [r for s in range(SEEDS) if (r := pulls(truth, chans, s)) is not None]
    assert len(runs) >= 0.6 * SEEDS
    for key in sorted({k for r in runs for k in r}):
        v = np.array([r[key] for r in runs if key in r])
        if v.size < 15:
            continue
        assert abs(v.mean()) < 0.5, (name, key, v.mean())
        assert 0.6 < v.std() < 1.6, (name, key, v.std())
    assert {"fields": "S4.L1.msld", "domains": "S4.mix.moment_scale",
            "offset": "theta_offset", "broadening": "sample_broadening"}[name] in runs[0]
