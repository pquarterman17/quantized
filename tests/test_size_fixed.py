"""Size by a column, fixed range and square root (wave 53) -- screen == export, the BACKEND half.

``frontend/src/lib/sizeFixedFixture.test.ts`` records the diameter the canvas gives each row and
the wire keys the request carries;
``calc.figure_sizes.size_diameters`` must give the same diameters from those keys.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.figure_sizes import size_diameters

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "size_fixed.json").read_text(encoding="utf-8")
)["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_export_sizes_what_the_canvas_sizes(case: dict[str, Any]) -> None:
    spec = {"size_by": case["size_by"], **case["wire"]}
    got = size_diameters(spec, len(case["size_by"]))
    assert got is not None
    np.testing.assert_allclose(got, case["diameters"], rtol=0, atol=1e-9)
