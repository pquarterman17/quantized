"""A Y axis carrying several series exports the title the screen shows.

The canvas (``frontend/src/lib/sharedAxisTitle.ts``) titles such an axis with
a JOINT title grouped by unit ("R1, R2 (ohm) / V (V)"); "quantity (unit)"
when every series shares both. Both legs read the cases in
``tests/fixtures/wire/shared_axis_title.json``.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_labels import shared_axis_title
from quantized.calc.plotting import PlotSeries
from quantized.routes.export_figures_labels import solo_axis_label
from quantized.unit_display import with_unit

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "shared_axis_title.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]

client = TestClient(app)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_shared_axis_title_matches_the_screen_rule(case: dict[str, Any]) -> None:
    series = [PlotSeries(label, unit, np.zeros(2)) for label, unit in case["series"]]
    assert shared_axis_title(series, strip_source=bool(case.get("source"))) == case["title"]


LONE = json.loads(FIXTURE.read_text(encoding="utf-8"))["lone"]


@pytest.mark.parametrize("case", LONE, ids=[c["name"] for c in LONE])
def test_a_lone_curve_title_matches_the_screen_rule(case: dict[str, Any]) -> None:
    rows = case["series"]
    series = [PlotSeries(label, unit, np.zeros(2), axis) for label, unit, axis in rows]
    lone = next(i for i, r in enumerate(rows) if r[2] == case["axis"])
    legends: list[str | None] = [None] * len(rows)
    legends[lone] = case.get("legend")
    pairs = zip(legends, series, strict=True)
    names = [lg if lg is not None else with_unit(s.label, s.unit) for lg, s in pairs]
    got = solo_axis_label(case.get("typed"), names, series, case["axis"], None, legends)
    assert got == case["title"]


def _payload(units: list[str], labels: list[str]) -> dict[str, Any]:
    return {
        "dataset": {
            "time": [0.0, 1.0, 2.0],
            "values": [[1.0, 2.0], [2.0, 3.0], [3.0, 5.0]],
            "labels": labels,
            "units": units,
            "metadata": {},
        },
        "y_keys": [0, 1],
        "fmt": "svg",
        # Legend renames, so any data-derived text in the SVG is the axis title.
        "series_styles": [{"legend": "Loop 1"}, {"legend": "Loop 2"}],
        "overrides": {"legend": {"show": True, "loc": "upper right"}},
        "filename": "shared",
    }


def _svg(payload: dict[str, Any]) -> str:
    resp = client.post("/api/export/figure", json=payload)
    assert resp.status_code == 200, resp.text
    return resp.content.decode("utf-8", "ignore")


def test_two_series_sharing_a_unit_export_it_as_the_y_title() -> None:
    # One column per file, one unit.
    assert "a.dat, b.dat (emu)" in _svg(_payload(["emu", "emu"], ["a.dat", "b.dat"]))


def test_series_with_different_units_export_a_joint_y_title() -> None:
    # Origin gap audit 2 #11: a mixed-unit axis used to export no title.
    assert "M (emu) / T (K)" in _svg(_payload(["emu", "K"], ["M", "T"]))


def test_a_user_y_title_still_wins() -> None:
    payload = _payload(["emu", "emu"], ["a.dat", "b.dat"])
    payload["y_label"] = "Signal"
    svg = _svg(payload)
    assert "Signal" in svg
    assert "emu" not in svg


def test_an_overlay_of_several_sheets_exports_the_title_without_sheet_prefixes() -> None:
    svg = _svg(_payload(["emu", "emu"], ["Book7: Magnetic", "Book2: Magnetic"]))
    assert "Magnetic (emu)" in svg
    assert "Book7: Magnetic, Book2" not in svg


def test_a_typed_title_keeps_its_prefix() -> None:
    payload = _payload(["emu", "emu"], ["Book7: Magnetic", "Book2: Magnetic"])
    payload["y_label"] = "Book7: Magnetic"
    assert "Book7: Magnetic" in _svg(payload)


def test_a_lone_y2_curve_of_a_multi_sheet_page_exports_without_its_sheet_prefix() -> None:
    payload = _payload(["au", "cm"], ["Book7: Intensity", "Book2: absorption"])
    payload["y2_keys"] = [1]
    payload["series_styles"] = [{}, {}]  # no legend renames: the axis titles are the data's
    payload["overrides"] = {"legend": {"show": False}}  # the legend keeps the prefix
    svg = _svg(payload)
    assert "absorption (cm)" in svg
    assert "Book2: absorption" not in svg


def test_a_long_list_of_one_quantity_exports_its_stem_not_a_count() -> None:
    # SLD uncertainty bands: five curves too long to list, one quantity, one unit.
    labels = ["SLD median", "SLD 2.5%", "SLD 97.5%", "SLD 16%", "SLD 84%"]
    payload = _payload(["Å⁻²"] * 5, labels)
    payload["dataset"]["values"] = [[float(i + j) for j in range(5)] for i in range(3)]
    payload["y_keys"] = [0, 1, 2, 3, 4]
    payload["series_styles"] = [{"legend": f"s{i}"} for i in range(5)]
    svg = _svg(payload)
    assert "SLD (Å⁻²)" in svg or "SLD (Å" in svg
    assert "channels" not in svg
