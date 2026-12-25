"""Gap masking of a complete image whose pixels are much longer than wide."""

from __future__ import annotations

from dataclasses import replace

import numpy as np
import pytest

from quantized.calc.map import map_from_datastruct
from test_map_audit5 import _map


@pytest.mark.parametrize("aspect", [4.0, 8.0])
def test_gap_mask_keeps_a_complete_image_with_long_pixels(aspect: float) -> None:
    x, y = np.arange(30.0), np.arange(20.0) * aspect
    ds = _map(np.ones((20, 30)), x, y)
    ds = replace(ds, metadata={**ds.metadata, "map_mask_gaps": True, "map_grid": "rows"})
    got = map_from_datastruct(ds, 0, 1, 2)
    assert np.isfinite(got.z_grid).mean() == 1.0
