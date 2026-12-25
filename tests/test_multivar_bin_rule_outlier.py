"""One far value makes the Freedman-Diaconis rule ask for billions of bins; the corner and
scatter-matrix panels cap their bin count, so they must not allocate those edges first."""

import numpy as np
import pytest

from quantized.calc import figure_corner, figure_multivar


@pytest.mark.parametrize(("module", "cap"), [(figure_corner, 60), (figure_multivar, 40)])
def test_far_outlier_is_capped_without_allocating(module, cap: int, monkeypatch) -> None:
    v = np.append(np.linspace(0.0, 1.0, 100), 9.9e37)
    real = np.histogram_bin_edges

    def guarded(a, bins="auto", *args, **kwargs):
        assert bins != "fd", "the unbounded rule reached numpy"
        return real(a, bins, *args, **kwargs)

    monkeypatch.setattr(np, "histogram_bin_edges", guarded)
    edges = module._bin_edges(v, "fd")
    assert edges.size - 1 == cap
    assert edges[0] == v.min() and edges[-1] == v.max()
