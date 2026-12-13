"""An imported Origin note in the export: a plain text box at its corner (F-347).

``tests/fixtures/wire/note_corner.json`` is the case the canvas asserts as well
(``frontend/src/lib/annotationCorner.test.ts``): the data point is the text's TOP-LEFT corner,
there is no anchor dot, lines are kept and spaced ``line_spacing`` x the font."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from matplotlib.text import Annotation

import quantized.calc.figure as fig_mod
from quantized.calc.figure import render_figure
from quantized.calc.figure_note_text import CORNER_LINE_SPACING

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "note_corner.json").read_text(encoding="utf-8")
)
_DPI_PX = 0.75  # 1 CSS px = 0.75 pt


def _render(annotations: list[dict[str, Any]], **extra: Any) -> Any:
    captured: dict[str, Any] = {}
    real = fig_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        return real(fig, *a, **k)

    x = np.linspace(0, 20, 30)
    with patch.object(fig_mod, "savefig_bytes", grab):
        render_figure(x, [("S", x)], fmt="png", overrides={"annotations": annotations, **extra})
    fig = captured["fig"]
    fig.canvas.draw()
    return fig


def _notes(fig: Any) -> list[Annotation]:
    return [a for a in fig.axes[0].get_children() if isinstance(a, Annotation)]


def _dots(fig: Any) -> list[Any]:
    return [a for a in fig.axes[0].get_children() if str(a.get_gid()).startswith("annotation_dot")]


def test_the_line_spacing_is_the_canvas_one() -> None:
    assert CORNER_LINE_SPACING == F["line_spacing"]


@pytest.mark.parametrize("c", F["cases"], ids=lambda c: c["name"])
def test_a_corner_note_hangs_from_its_point(c: dict[str, Any]) -> None:
    size = c["font_px"] * _DPI_PX
    fig = _render([{"x": 5.0, "y": 15.0, "text": c["text"], "corner": True, "size": size}])
    (note,) = _notes(fig)
    assert _dots(fig) == []  # no dot
    assert note.get_linespacing() == F["line_spacing"]
    assert "\r" not in note.get_text()
    assert len(note.get_text().splitlines()) == c["lines"]
    px, py = fig.axes[0].transData.transform((5.0, 15.0))
    box = note.get_window_extent(fig.canvas.get_renderer())
    pt = fig.dpi / 72.0
    # left edge on the point, top edge on the point (to within the glyph's own top bearing)
    assert box.x0 == pytest.approx(px, abs=1.5)
    assert 0 <= py - box.y1 <= 0.35 * c["font_px"] * _DPI_PX * pt
    # the box hangs DOWN: one line is about fontsize tall (its exact height is the face's own
    # ascent and descent), each more adds line_spacing x fontsize
    one = c["font_px"] * _DPI_PX * pt
    first = c["text"].replace(chr(13), "").splitlines()[0]
    one_line = _render([{"x": 5.0, "y": 15.0, "text": first, "corner": True, "size": size}])
    base = _notes(one_line)[0].get_window_extent(one_line.canvas.get_renderer()).height
    assert 0.8 * one <= base <= 1.6 * one
    added = (c["lines"] - 1) * F["line_spacing"] * one
    assert box.height == pytest.approx(base + added, rel=0.3)


def test_a_note_without_the_flag_keeps_the_dot_and_label_above_right() -> None:
    fig = _render([{"x": 5.0, "y": 15.0, "text": "peak"}])
    (note,) = _notes(fig)
    assert len(_dots(fig)) == 1
    px, py = fig.axes[0].transData.transform((5.0, 15.0))
    box = note.get_window_extent(fig.canvas.get_renderer())
    assert box.x0 > px and box.y0 >= py - 1  # right of and above the point


def test_only_an_explicit_true_is_a_corner_note() -> None:
    fig = _render([
        {"x": 5.0, "y": 15.0, "text": "a", "corner": False},
        {"x": 6.0, "y": 14.0, "text": "b", "corner": 1},
    ])
    assert len(_dots(fig)) == 2


def test_a_corner_note_outside_the_axes_is_still_drawn_as_on_screen() -> None:
    fig = _render([{"x": 5.0, "y": 25.0, "text": "above", "corner": True}])  # y range is 0..20
    (note,) = _notes(fig)
    assert note.get_visible() and note.get_annotation_clip() is False


def test_a_multi_line_note_with_math_does_not_break_the_export() -> None:
    fig = _render([{"x": 5.0, "y": 15.0, "text": "$T_c$ = 5 K\n$H_{c2}$", "corner": True}])
    assert len(_notes(fig)) == 1


def test_a_page_anchored_corner_note_hangs_from_its_page_point() -> None:
    fig = _render([{"x": 0.1, "y": 0.2, "text": "p\nq", "corner": True, "anchor": "page"}])
    (note,) = _notes(fig)
    box = note.get_window_extent(fig.canvas.get_renderer())
    w, h = fig.get_size_inches() * fig.dpi
    assert box.x0 == pytest.approx(0.1 * w, abs=1.5)
    assert box.y1 <= 0.8 * h + 1 and box.y1 > 0.8 * h - 0.35 * 10 * fig.dpi / 72 * 2


@pytest.mark.parametrize("c", F["centred"], ids=lambda c: c["name"])
def test_a_centred_note_is_centred_on_its_point_and_hangs_or_stands_as_the_anchor_says(
    c: dict[str, Any],
) -> None:
    """F-365: ``tc`` is the top-centre of the box, ``bc`` the bottom-centre."""
    size = c["font_px"] * _DPI_PX
    fig = _render([{"x": 5.0, "y": 15.0, "text": c["text"], "corner": c["corner"], "size": size}])
    (note,) = _notes(fig)
    assert _dots(fig) == []
    assert (note.get_va(), note.get_ha()) == (c["va"], c["ha"])
    px, py = fig.axes[0].transData.transform((5.0, 15.0))
    box = note.get_window_extent(fig.canvas.get_renderer())
    assert (box.x0 + box.x1) / 2 == pytest.approx(px, abs=1.5)
    bearing = 0.35 * c["font_px"] * _DPI_PX * fig.dpi / 72.0
    if c["corner"] == "tc":
        assert 0 <= py - box.y1 <= bearing
    else:
        assert 0 <= box.y0 - py <= bearing * 2


@pytest.mark.parametrize("c", F["edges"], ids=lambda c: c["name"])
def test_a_corner_note_of_origins_anchors_3_7_9_stands_on_its_own_point(c: dict[str, Any]) -> None:
    """F-1001: ``bl`` / ``tr`` / ``br`` name the box's bottom-left / top-right / bottom-right."""
    size = c["font_px"] * _DPI_PX
    fig = _render([{"x": 5.0, "y": 15.0, "text": c["text"], "corner": c["corner"], "size": size}])
    (note,) = _notes(fig)
    assert _dots(fig) == []
    assert (note.get_va(), note.get_ha()) == (c["va"], c["ha"])
    px, py = fig.axes[0].transData.transform((5.0, 15.0))
    box = note.get_window_extent(fig.canvas.get_renderer())
    assert (box.x1 if c["left_w"] else box.x0) == pytest.approx(px, abs=2.5)
    bearing = 0.35 * c["font_px"] * _DPI_PX * fig.dpi / 72.0
    if c["va"] == "top":
        assert 0 <= py - box.y1 <= bearing
    else:
        assert 0 <= box.y0 - py <= bearing * 2


def test_an_unknown_corner_value_is_not_a_text_box() -> None:
    fig = _render([{"x": 5.0, "y": 15.0, "text": "a", "corner": "tl"}])
    assert len(_dots(fig)) == 1
