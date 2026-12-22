"""Recovery with pulls on the 24-curve case: one film of seven layers in six fields, four cross
sections each, a second domain, 20 free values, started 10 % of each range off the truth.

Six seeds here (about 4 s each). 30 seeds (2026-12-22): every fit converged, median 3.7 s and
at most 5.9 s; all 584 pulls have mean +0.08, spread 0.95, largest 3.4; per value the spread is
0.5 to 1.1 and the mean within +-0.35, except a 1 A roughness against its lower bound 0 (+0.83,
19 of 30 have an error bar: the others end on the bound and are reported as such)."""

from __future__ import annotations

import numpy as np

from _refl_recovery import pulls, six_fields


def test_pulls_on_the_24_curve_case_are_centred_and_of_unit_size() -> None:
    truth, chans = six_fields()
    runs = [r for s in range(6) if (r := pulls(truth, chans, s, reach=0.1)) is not None]
    assert len(runs) >= 5
    every = np.array([v for r in runs for v in r.values()])
    assert abs(every.mean()) < 0.35 and 0.6 < every.std() < 1.5
    assert {"L2.thickness", "S6.L2.msld", "S6.mix.fraction", "mix.moment_scale"} <= set(runs[0])
