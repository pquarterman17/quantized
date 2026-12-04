"""The Stat histogram's shared wire fixture (``tests/fixtures/wire/stat_hist_opts.json``): the hand
counts equal what the server module makes (the screen's result), and the matplotlib export draws the
same bars and cumulative points. Frontend half: ``Stage/statHistWire.test.ts``."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_hist_multi import draw_histogram_multi  # noqa: E402
from quantized.calc.statplots_hist_opts import histogram_options  # noqa: E402

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_hist_opts.json").read_text("utf-8")
)


@pytest.mark.parametrize("case", FX["cases"], ids=lambda c: c["name"])
def test_server_result_equals_the_hand_counts(case: dict[str, Any]) -> None:
    r = histogram_options([case["values"]], **case["wire"])
    np.testing.assert_allclose(r["edges"], case["edges"], rtol=1e-12)
    np.testing.assert_allclose(r["series"][0]["raw"], case["raw"])
    np.testing.assert_allclose(r["series"][0]["counts"], case["heights"], rtol=1e-12)
    assert r["outside"] == case["outside"] and r["note"] == case["note"]
    assert r["caption"] == case["caption"]
    if "cumulative" in case:
        np.testing.assert_allclose(r["series"][0]["cumulative"], case["cumulative"], rtol=1e-12)
    else:
        assert "cumulative" not in r["series"][0]


@pytest.mark.parametrize("case", FX["cases"], ids=lambda c: c["name"])
def test_export_draws_the_same_numbers(case: dict[str, Any]) -> None:
    fig, ax = plt.subplots()
    opts = {**case["wire"], "stack": False}
    draw_histogram_multi(ax, [case["values"]], ["v"], "fd", None, opts=opts)
    bars = [p.get_height() for p in ax.containers[0].patches]
    np.testing.assert_allclose(bars, case["heights"], rtol=1e-12)
    left = [p.get_x() for p in ax.containers[0].patches]
    np.testing.assert_allclose(left, case["edges"][:-1])
    if "cumulative" in case:
        np.testing.assert_allclose(fig.axes[1].lines[0].get_ydata(), case["cumulative"], rtol=1e-12)
    plt.close(fig)
