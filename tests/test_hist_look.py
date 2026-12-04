"""A histogram series takes the look of a bar on the export, as on the canvas: fill, opacity,
pattern, border (``figure_bar_look``). Pinned by ``tests/fixtures/wire/hist_look.json`` (frontend
half: ``frontend/src/lib/histLook.test.ts``); also its own X range, a typed limit overrides it."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.colors import to_rgba  # noqa: E402

from quantized.calc.figure_hist import draw_hist, resolve_hist  # noqa: E402

FX = json.loads((Path(__file__).parent / "fixtures" / "wire" / "hist_look.json").read_text("utf-8"))
HIST = {"begin": 0.0, "end": 4.0, "width": 1.0, "closed": "left", "lastBin": "full"}
VALUES = [0.5, 1.5, 1.5, 2.5, 3.5]


def _draw(wire: dict[str, Any]) -> tuple[Any, Any, Any]:
    style = {"hist": HIST, **wire}
    series = [("v", VALUES)]
    resolved = resolve_hist(series, [style])
    assert resolved is not None
    fig, ax = plt.subplots()
    bars, face = draw_hist(ax, "v", {"color": FX["colour"], "linewidth": 1.5}, resolved[0])
    return fig, ax, bars


@pytest.mark.parametrize("case", FX["cases"], ids=lambda c: c["name"])
def test_the_export_bars_carry_the_look(case: dict[str, Any]) -> None:
    fig, _ax, bars = _draw(case["wire"])
    want = case["export"]
    for patch in bars.patches:
        face = want["face"]
        np.testing.assert_allclose(
            patch.get_facecolor(), to_rgba("none") if face == "none" else face, atol=1e-9
        )
        edge = want["edge"]
        got = patch.get_edgecolor()
        if edge == "none":
            assert patch.get_linewidth() == 0
        else:
            np.testing.assert_allclose(got, to_rgba(edge), atol=1e-9)
            assert patch.get_linewidth() == pytest.approx(want["linewidth"])
        assert (patch.get_hatch() or None) == want["hatch"]
        if want["hatch"]:
            np.testing.assert_allclose(
                np.asarray(patch.get_hatchcolor()).reshape(-1)[:4], to_rgba(want["hatchcolor"])
            )
    plt.close(fig)


def test_the_legend_entry_is_the_first_bar_in_its_look() -> None:
    fig, ax, bars = _draw(FX["cases"][1]["wire"])
    leg = ax.legend()
    box = leg.get_patches()[0]  # the legend entry
    np.testing.assert_allclose(box.get_facecolor(), bars.patches[0].get_facecolor())
    assert box.get_hatch() == "//"
    plt.close(fig)


def test_the_bins_own_range_has_no_margin_and_a_typed_limit_wins() -> None:
    fig, ax, _bars = _draw({})
    assert ax.get_xlim() == (0.0, 4.0)
    ax.set_xlim(-1, 5)  # figure.py applies a typed limit after the series
    assert ax.get_xlim() == (-1, 5)
    plt.close(fig)
