"""The marginal's "N points below the bin start are not shown" note and the strip's full domain
(wave 34 stat-look34, U1 and C4), pinned to ``tests/fixtures/wire/stat_marginal_below.json``.

The note is one sentence for the screen's status line and the export's footnote
(``statplots_binwidth.below_start_note``; the frontend half is
``frontend/src/lib/statMarginalBelow.test.ts``). The domain reaches the last bin edge, so the
last bin is drawn whole on both. Counts are checked against numpy, not against the code under test.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.figure_statplots import render_statplot_figure
from quantized.calc.statplots_binwidth import below_start_note, widen_to_edges
from quantized.calc.statplots_marginal import marginal_series

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_marginal_below.json").read_text("utf-8")
)
_SVG = "{http://www.w3.org/2000/svg}"


def _texts(svg: bytes) -> list[str]:
    root = ET.fromstring(svg)
    return ["".join(t.itertext()) for t in root.iter(f"{_SVG}text")]


def _svg(options: dict[str, Any]) -> bytes:
    req = FX["request"]
    return render_statplot_figure(
        "marginal", req["data"], dist2=options, fmt="svg", style="default",
    )


def test_the_response_is_what_the_request_computes() -> None:
    req = FX["request"]
    got = marginal_series(
        req["data"][0], req["data"][1], bin_x=req["options"]["bin_x"], bin_y=req["options"]["bin_y"]
    )
    assert below_start_note(got["marginals"]) == FX["note"]
    for ax in ("x", "y"):
        np.testing.assert_allclose(got["domain"][ax], FX["response"]["domain"][ax], rtol=1e-12)


def test_the_note_counts_match_numpy() -> None:
    x, y = (np.asarray(c) for c in FX["request"]["data"])
    nx, ny = int(np.sum(x < 4.0)), int(np.sum(y < 0.5))
    assert FX["note"] == (
        f"{nx} points below the x bin start are not shown; "
        f"{ny} points below the y bin start are not shown"
    )


def test_one_point_is_singular_and_none_is_no_note() -> None:
    assert below_start_note({"x": {"below_start": 1}, "y": {}}) == (
        "1 point below the x bin start is not shown"
    )
    assert below_start_note({"x": {}, "y": {"below_start": 0}}) is None


@pytest.mark.parametrize("axis", ["x", "y"])
def test_the_domain_reaches_the_last_bin_edge(axis: str) -> None:
    resp = FX["response"]
    edges = resp["marginals"][axis]["edges"]
    lo, hi = resp["domain"][axis]
    assert lo <= edges[0] and hi >= edges[-1]
    data = np.asarray(FX["request"]["data"][0 if axis == "x" else 1])
    assert edges[-1] > data.max()  # the case: the last bin sticks out past the data
    assert hi == pytest.approx(edges[-1])


def test_a_named_rule_keeps_its_padded_domain() -> None:
    x = np.linspace(0.0, 10.0, 40)
    out = marginal_series(x, x[::-1].copy())
    assert out["domain"]["x"] == pytest.approx([-0.5, 10.5])
    assert widen_to_edges([0.0, 1.0], [0.2, 0.9]) == [0.0, 1.0]
    assert widen_to_edges([0.0, 1.0], [-0.5, 2.0]) == [-0.5, 2.0]


def test_the_export_carries_the_note_as_a_footnote() -> None:
    texts = _texts(_svg(FX["request"]["options"]))
    assert FX["note"] in texts


def test_a_complete_histogram_has_no_footnote() -> None:
    texts = _texts(_svg({"kind": "histogram", "bin_x": {"width": 2}}))
    assert not any("not shown" in t for t in texts)
