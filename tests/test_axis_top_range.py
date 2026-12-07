"""A typed top X range over an AUTOSCALED bottom axis (item 54): the export half.

``tests/fixtures/wire/axis_top_range.json`` is read by this file and by
``frontend/src/lib/axisTopRange.test.ts``: the screen and the export resolve the typed
From / To against the bottom range they draw to the SAME map and the SAME tick labels.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.axis_style import apply_axis_style  # noqa: E402
from quantized.calc.axis_top import top_ticks  # noqa: E402
from quantized.calc.axis_top_range import has_top_range, top_at_range  # noqa: E402

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "axis_top_range.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_resolved_map_and_ticks_match_the_wire_fixture(case: dict[str, Any]) -> None:
    got = top_at_range(case["top"], *case["range"])
    assert got.get("factor") == pytest.approx(case["resolved"]["factor"])
    assert got.get("shift") == pytest.approx(case["resolved"]["shift"])
    ticks = top_ticks(got, *case["range"])
    assert [t[2] for t in ticks] == [t["label"] for t in case["ticks"]]
    assert [round(t[0], 9) for t in ticks] == pytest.approx([t["pos"] for t in case["ticks"]])


def test_a_saved_factor_and_shift_document_is_not_touched() -> None:
    top = {"kind": "linear", "factor": 20, "shift": 100, "title": "q"}
    assert not has_top_range(top)
    assert top_at_range(top, 3, 9) == top


def _labels(ax: Any) -> list[str]:
    ax.figure.canvas.draw()
    (sec,) = ax.child_axes
    return [t.get_text() for t in sec.get_xticklabels() if t.get_text()]


@pytest.mark.parametrize("xs", [(0.0, 10.0), (3.0, 9.0)])
def test_the_export_resolves_the_range_after_the_autoscale(xs: tuple[float, float]) -> None:
    """No ``set_xlim``: matplotlib autoscales the bottom axis; the top axis follows THAT range."""
    fig, ax = plt.subplots()
    ax.plot(xs, [0, 1])
    ax.margins(x=0)  # the autoscale is exactly the data range
    top = {"kind": "linear", "rangeFrom": 100, "rangeTo": 300}
    apply_axis_style(ax, "x", {"mode": "auto", "digits": 2, "top": top}, side="bottom")
    lo, hi = ax.get_xlim()
    want = [t[2] for t in top_ticks(top_at_range(top, lo, hi), lo, hi)]
    shown = _labels(ax)
    assert shown == want
    assert (shown[0], shown[-1]) == ("100", "300")  # the bottom minimum reads From, its maximum To
    plt.close(fig)


def test_the_request_schema_keeps_the_range() -> None:
    from quantized.routes.export_figures_schema import TopAxisSpec

    spec = TopAxisSpec(kind="linear", rangeFrom=1, rangeTo=1000, log=True).model_dump()
    assert spec["rangeFrom"] == 1 and spec["rangeTo"] == 1000
