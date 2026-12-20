"""A reference line's own look and a region shade's opacity in the export (plan item 56).

``tests/fixtures/wire/refline_look.json`` is the case the canvas asserts as well
(``frontend/src/lib/refLineLook.test.ts``)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from matplotlib.patches import Rectangle
from matplotlib.text import Annotation

import quantized.calc.figure as fig_mod
from quantized.calc.figure import render_figure
from quantized.calc.figure_refline_look import (
    LEGACY_DASH,
    label_spec,
    ref_line_style,
    validate_ref_look,
)

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "refline_look.json").read_text(encoding="utf-8")
)


def _render(**overrides: Any) -> Any:
    captured: dict[str, Any] = {}
    real = fig_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        return real(fig, *a, **k)

    x = np.linspace(0, 20, 30)
    with patch.object(fig_mod, "savefig_bytes", grab):
        render_figure(x, [("S", x)], fmt="png", overrides=overrides)
    captured["fig"].canvas.draw()
    return captured["fig"]


def _refs(fig: Any) -> list[Any]:
    return [a for a in fig.axes[0].lines if str(a.get_gid()).startswith("refline:")]


def test_the_legacy_dash_is_the_canvas_one() -> None:
    assert list(LEGACY_DASH) == F["legacy_dash"]


def test_the_legacy_dash_keeps_its_length_on_a_wider_line() -> None:
    for width in (0.5, 1.0, 3.0):  # matplotlib multiplies the pattern by the width
        kw = ref_line_style({"width": width}, "black", 1.0)
        assert [p * width for p in kw["dashes"]] == pytest.approx(list(LEGACY_DASH))
    assert ref_line_style({}, "black", 1.0)["dashes"] == LEGACY_DASH


@pytest.mark.parametrize("c", F["labels"], ids=lambda c: f"{c['axis']}-{c['pos']}-{c['side']}")
def test_label_placement(c: dict[str, Any]) -> None:
    assert label_spec(c["axis"], c["pos"], c["side"]) == c["spec"]


def test_a_plain_line_is_as_before() -> None:
    (line,) = _refs(_render(ref_lines=[{"axis": "y", "value": 5.0, "label": "Tc"}]))
    assert line.get_color() == "black" and line.get_linewidth() == pytest.approx(1.0)
    assert line.get_alpha() is None
    assert line.get_linestyle() == "--"


def test_colour_width_dash_and_opacity() -> None:
    rl = {"axis": "x", "value": 5.0, "color": "#ff0000", "width": 2, "dash_style": "dotted",
          "opacity": 0.5}
    (line,) = _refs(_render(ref_lines=[rl]))
    assert line.get_color() == "#ff0000" and line.get_linewidth() == pytest.approx(2)
    assert line.get_alpha() == pytest.approx(0.5)
    on, off = line._unscaled_dash_pattern[1]  # noqa: SLF001
    assert (on, off) == pytest.approx((2 / 2, 4 / 2))


def test_solid_has_no_dash() -> None:
    (line,) = _refs(_render(ref_lines=[{"axis": "y", "value": 5.0, "dash_style": "solid"}]))
    assert line.get_linestyle() == "-"


def test_a_label_with_a_place_is_drawn_where_the_spec_says() -> None:
    fig = _render(ref_lines=[{"axis": "y", "value": 5.0, "label": "Tc", "label_pos": "e",
                              "label_side": "b", "color": "#00aa00"}])
    notes = [a for a in fig.axes[0].get_children() if isinstance(a, Annotation)]
    (note,) = notes
    assert note.get_text() == "Tc"
    assert (note.get_ha(), note.get_va()) == ("right", "top")
    assert note.xy == (1.0, 5.0)
    assert note.get_color() == "#00aa00"


def test_a_label_without_a_place_is_drawn_as_on_screen() -> None:
    """It was left out of the export, so the (hkl) of a phase showed on screen only."""
    fig = _render(ref_lines=[{"axis": "y", "value": 5.0, "label": "Tc"}])
    notes = [a for a in fig.axes[0].get_children() if isinstance(a, Annotation)]
    assert [a.get_text() for a in notes] == ["Tc"]


def test_a_shade_opacity_is_a_field_with_todays_default() -> None:
    shade = {"x1": 2, "x2": 6, "y1": 0, "y2": 5, "fill": "#336699"}
    fig = _render(region_shades=[shade, {**shade, "opacity": 0.6}])
    rects = [p for p in fig.axes[0].patches if isinstance(p, Rectangle) and p.get_zorder() == 0]
    assert [r.get_alpha() for r in rects] == [pytest.approx(0.25), pytest.approx(0.6)]


@pytest.mark.parametrize(
    "bad",
    [{"color": "red"}, {"width": 0}, {"opacity": 2}, {"dash_style": "wavy"}, {"label_pos": "x"},
     {"label_side": "c"}],
)
def test_malformed_look_keys_are_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        validate_ref_look({"axis": "x", "value": 1.0, **bad})
