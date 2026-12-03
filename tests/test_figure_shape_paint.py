"""Pass 30 W2: a closed shape with no fill must export with no fill (every shape path)."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")
from matplotlib.figure import Figure
from matplotlib.patches import Ellipse, Rectangle

from quantized.calc.figure_shape_paint import parse_css_color, shape_paint
from quantized.calc.figure_shapes import _apply_shapes, _validate_shapes

WIRE = Path(__file__).parent / "fixtures" / "wire" / "shape_fill.json"
FIXTURE = json.loads(WIRE.read_text(encoding="utf-8"))
CASES = FIXTURE["cases"]
KINDS = ["rect", "ellipse"]


def _draw(kind: str, case: dict, anchor: str = "data") -> Rectangle | Ellipse:
    fig = Figure()
    ax = fig.add_subplot()
    ax.plot([0, 1], [0, 1])
    shape = {
        "kind": kind,
        "anchor": anchor,
        "x1": 0.2,
        "y1": 0.2,
        "x2": 0.8,
        "y2": 0.8,
        "stroke": case["stroke"],
        "opacity": case["opacity"],
    }
    if "fill" in case:
        shape["fill"] = case["fill"]
    _validate_shapes([shape])
    _apply_shapes(fig, ax, [shape])
    patches = [p for p in ax.patches if isinstance(p, (Rectangle, Ellipse))]
    assert len(patches) == 1
    return patches[0]


@pytest.mark.parametrize("anchor", ["data", "page"])
@pytest.mark.parametrize("kind", KINDS)
@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_wire_fixture_export_side(case: dict, kind: str, anchor: str) -> None:
    patch = _draw(kind, case, anchor)
    face = patch.get_facecolor()
    if case["face_alpha"] is None:
        assert face[3] == 0.0, f"no fill expected, got {face}"
        assert patch.get_fill() is False or face[3] == 0.0
    else:
        np.testing.assert_allclose(face[3], case["face_alpha"], atol=1e-4)
        if "face_rgb" in case:
            np.testing.assert_allclose(face[:3], case["face_rgb"], atol=1e-3)
    np.testing.assert_allclose(patch.get_edgecolor()[3], case["edge_alpha"], atol=1e-4)
    assert patch.get_alpha() is None  # alpha= would REPLACE the colour's own alpha: the W2 bug


def test_the_w2_shape_is_not_a_black_blob() -> None:
    # What the Origin import writes for an ellipse with no fill (_CLEAR) at opacity 1.
    patch = _draw("ellipse", {"stroke": "#000000", "fill": "#00000000", "opacity": 1})
    assert patch.get_facecolor()[3] == 0.0
    assert patch.get_edgecolor() == (0.0, 0.0, 0.0, 1.0)


def test_css_rgb_forms() -> None:
    assert parse_css_color("rgb(255, 0, 0)") == (1.0, 0.0, 0.0, 1.0)
    assert parse_css_color("rgba(0 0 0 / 50%)")[3] == pytest.approx(0.5)
    assert shape_paint("#112233", "none", 1.0)[1] is None


@pytest.mark.parametrize("bad", ["not-a-colour", "rgba(1,2)", "#12"])
def test_a_bad_colour_is_refused_not_painted(bad: str) -> None:
    for key in ("fill", "stroke"):
        with pytest.raises(ValueError, match="colour"):
            shape = {"kind": "rect", "x1": 0, "y1": 0, "x2": 1, "y2": 1, key: bad}
            _validate_shapes([shape])


@pytest.mark.parametrize(
    ("text", "rgba"),
    [
        ("rgb(255, 0, 0)", (1.0, 0.0, 0.0, 1.0)),
        ("RGBA( 0 128 255 / 50% )", (0.0, 128 / 255, 1.0, 0.5)),
        ("rgba(100%,0%,0%,0.25)", (1.0, 0.0, 0.0, 0.25)),
    ],
)
def test_css_function_colours_read_as_the_canvas_reads_them(
    text: str, rgba: tuple[float, float, float, float]
) -> None:
    assert parse_css_color(text) == pytest.approx(rgba, abs=1e-3)


@pytest.mark.parametrize(
    "text",
    [
        "rgb(1,2)",
        "rgb(1,2,3",
        "rgb(1,2,3))",
        "hsl(0,0%,0%)",
        "rgb(a,b,c)",
        "rgb(nan,0,0)",
        "rgba(0,0,0,nan)",
        "rgb(" + " " * 200_000,
        "x" * 65,
    ],
)
def test_a_malformed_or_endless_colour_is_refused_at_once(text: str) -> None:
    with pytest.raises(ValueError):
        parse_css_color(text)
