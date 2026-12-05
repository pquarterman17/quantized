"""The polar angle's unit on the export: the label rule and the caption.

The canvas' ``polarOptions.radianLabel`` and ``figure_polar.radian_label`` are one rule; the
shared wire fixture (``tests/fixtures/wire/polar_options.json``, read by
``test_export_polar_options.py``) pins every spoke label of the cases that use it. Here: the
rule on its own table, the default caption naming the unit, and a refused unit.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.projections.polar import PolarAxes

from quantized.app import app
from quantized.calc.figure_polar import radian_label

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "polar_options.json").read_text(encoding="utf-8")
)["cases"]
PI = "\N{GREEK SMALL LETTER PI}"


def test_radian_label_names_a_fraction_of_pi_or_gives_radians() -> None:
    got = [radian_label(d) for d in (0, 30, 45, 60, 90, 120, 135, 180, 270, 330)]
    assert got == ["0", f"{PI}/6", f"{PI}/4", f"{PI}/3", f"{PI}/2", f"2{PI}/3", f"3{PI}/4", PI,
                   f"3{PI}/2", f"11{PI}/6"]
    assert [radian_label(d) for d in (22.5, 36, 15)] == [f"{PI}/8", f"{PI}/5", f"{PI}/12"]
    assert [radian_label(d) for d in (10, 1, 5)] == ["0.175", "0.0175", "0.0873"]


def _caption(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> str:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    assert client.post("/api/export/figure", json=body).status_code == 200
    monkeypatch.undo()
    (ax,) = [a for a in kept[-1].axes if isinstance(a, PolarAxes)]
    return str(ax.get_xlabel())


def test_the_default_caption_names_the_label_unit(monkeypatch: pytest.MonkeyPatch) -> None:
    base = CASES[0]["request"]
    assert _caption(monkeypatch, base) == "angle (\N{DEGREE SIGN})  \N{MIDDLE DOT}  radius = value"
    rad = copy.deepcopy(base)
    rad["polar"]["theta_label_unit"] = "rad"
    assert _caption(monkeypatch, rad) == "angle (rad)  \N{MIDDLE DOT}  radius = value"
    rad["x_label"] = "phi"  # a caption the user typed wins
    assert _caption(monkeypatch, rad) == "phi"


def test_a_unit_that_is_not_known_is_refused() -> None:
    body = copy.deepcopy(CASES[0]["request"])
    body["polar"]["theta_label_unit"] = "gon"
    assert client.post("/api/export/figure", json=body).status_code == 422
    body["polar"] = {**body["polar"], "theta_label_unit": "deg", "theta_unit": "turns"}
    assert client.post("/api/export/figure", json=body).status_code == 422
