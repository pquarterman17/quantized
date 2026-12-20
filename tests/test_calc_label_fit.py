"""calc/label_fit.py against the wire fixture it shares with frontend lib/labelFit.ts (S18 A-6)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.calc.label_fit import FitOpts, fit_labels
from quantized.calc.label_placement import PlaceItem, Rect

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "wire" / "label_fit.json").read_text())


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: c["name"])
def test_label_fit_matches_the_shared_fixture(case: dict) -> None:
    items = [PlaceItem(i["ax"], i["ay"], i["w"], i["h"], 0.0) for i in case["items"]]
    stems = [tuple(s) for s in case["stems"]]
    got = fit_labels(items, Rect(**FIXTURE["rect"]), FitOpts(**FIXTURE["opts"]), stems)
    expect = [None if e is None else tuple(e) for e in case["expect"]]
    assert got == expect
