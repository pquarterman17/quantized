"""A bin rule cut to the drawn limit is said on screen data and in an export."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.statplots import histogram, histogram_multi
from quantized.calc.statplots_hist_breaks import hist_cut_note
from quantized.calc.statplots_hist_opts import histogram_options

FAR = [*np.random.default_rng(0).normal(size=20_000).tolist(), 10_000.0]


def _expected() -> str:
    # numpy's Freedman-Diaconis width, worked out here: 2 IQR n^(-1/3)
    q75, q25 = np.percentile(FAR, [75, 25])
    bins = int(np.ceil(np.ptp(FAR) / (2.0 * (q75 - q25) * len(FAR) ** (-1 / 3))))
    assert bins > 10_000
    return f"The fd rule gives {bins:,} bins; 10,000 used, so one far value may be hiding detail."


@pytest.mark.parametrize(
    "result",
    [
        lambda: histogram(FAR),
        lambda: histogram_multi([FAR]),
        lambda: histogram_options([FAR], height="percent"),
    ],
    ids=["one", "multi", "options"],
)
def test_the_result_says_the_rule_was_cut(result: Any) -> None:
    out = result()
    assert out["n_bins"] == 10_000
    assert out["note"] == _expected()


def test_a_rule_within_the_limit_has_no_note() -> None:
    assert "note" not in histogram(FAR[:-1])
    assert histogram_options([FAR[:-1]], height="percent")["note"] is None
    assert hist_cut_note([FAR[:-1]], "fd", None) is None


@pytest.mark.parametrize("opts", [None, {"height": "percent"}], ids=["plain", "options"])
def test_the_export_footnote_says_it_too(opts: dict[str, Any] | None) -> None:
    assert hist_cut_note([FAR], "fd", opts) == _expected()


def test_an_exported_figure_carries_the_note() -> None:
    r = TestClient(create_app()).post(
        "/api/export/statplot-figure",
        json={"kind": "histogram", "data": FAR, "fmt": "svg", "svg_text_as_paths": False},
    )
    assert r.status_code == 200, r.text
    assert "one far value may be hiding detail" in " ".join(r.text.split())
