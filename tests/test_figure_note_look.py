"""A note's popup look in the export: family, bold, italic, rotation, frame line (plan item 56).

``tests/fixtures/wire/note_look.json`` is the case the canvas asserts as well
(``frontend/src/lib/noteLook.test.ts``)."""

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
from quantized.calc.figure_note_look import frame_bbox, note_look_kwargs, validate_note_looks
from quantized.calc.figure_render import render_scope

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "note_look.json").read_text(encoding="utf-8")
)


def _render(annotations: list[dict[str, Any]]) -> Any:
    captured: dict[str, Any] = {}
    real = fig_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        return real(fig, *a, **k)

    x = np.linspace(0, 20, 30)
    with patch.object(fig_mod, "savefig_bytes", grab):
        render_figure(x, [("S", x)], fmt="png", overrides={"annotations": annotations})
    fig = captured["fig"]
    with render_scope():  # as the export laid it out (unhinted text)
        fig.canvas.draw()
    return fig


def _notes(fig: Any) -> list[Annotation]:
    return [a for a in fig.axes[0].get_children() if isinstance(a, Annotation)]


@pytest.mark.parametrize("c", F["kwargs"], ids=lambda c: c["name"])
def test_wire_keys_become_text_keywords(c: dict[str, Any]) -> None:
    assert note_look_kwargs(c["wire"]) == c["kwargs"]


@pytest.mark.parametrize("c", F["frames"], ids=lambda c: c["name"])
def test_frame_bbox(c: dict[str, Any]) -> None:
    box = frame_bbox(c["frame"], c["font_pt"])
    e = c["expect"]
    assert (box["fc"], box["ec"]) == (e["fc"], e["ec"])
    assert box["alpha"] == pytest.approx(e["alpha"])
    assert box.get("lw") == (pytest.approx(e["lw"]) if "lw" in e else None)
    assert box["boxstyle"] == f"square,pad={e['pad_font']}"


def test_a_rendered_note_carries_its_look() -> None:
    frame = {"fill": "none", "width": 2, "pad": 4}
    fig = _render(
        [
            {
                "x": 5.0,
                "y": 5.0,
                "text": "T",
                "size": 12,
                "rotate": 40,
                "bold": True,
                "italic": True,
                "frame": frame,
            }
        ]
    )
    (note,) = _notes(fig)
    assert note.get_rotation() == pytest.approx(40)
    assert note.get_rotation_mode() == "anchor"
    assert note.get_fontweight() == "bold" and note.get_fontstyle() == "italic"
    patch_ = note.get_bbox_patch()
    assert patch_ is not None and patch_.get_linewidth() == pytest.approx(2)
    assert patch_.get_facecolor()[3] == 0  # "none": no background


def test_an_untouched_note_draws_as_before() -> None:
    (note,) = _notes(_render([{"x": 5.0, "y": 5.0, "text": "T", "frame": {"pad": 4}}]))
    assert note.get_rotation() == 0
    assert (note.get_fontweight(), note.get_fontstyle()) == ("normal", "normal")
    box = note.get_bbox_patch()
    assert box.get_linewidth() == pytest.approx(1.0)  # matplotlib's patch default, as before


def test_a_note_font_that_is_missing_falls_back_and_says_so() -> None:
    from quantized.calc.figure_warnings import collect_figure_warnings  # noqa: PLC0415

    with collect_figure_warnings() as warnings:
        note_ann = {"x": 5.0, "y": 5.0, "text": "T", "family": "Nonexistent Font 9"}
        (note,) = _notes(_render([note_ann]))
    assert note.get_fontfamily()[0] in {"DejaVu Sans"}
    assert any("Nonexistent Font 9" in w for w in warnings)


@pytest.mark.parametrize(
    "bad",
    [
        {"family": 3},
        {"bold": "yes"},
        {"rotate": float("nan")},
        {"rotate": "x"},
        {"frame": {"width": -1}},
    ],
)
def test_malformed_look_keys_are_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        validate_note_looks([{"x": 0.0, "y": 0.0, "text": "t", **bad}])


def test_a_nested_look_of_the_annotation_editor_draws_as_the_flat_keys_do() -> None:
    """The editor writes ``look`` (``Annotation.look``'s shape): the flat keys' twin."""
    nested = {
        "x": 5,
        "y": 5,
        "text": "N",
        "frame": {"fill": "#ffffff"},
        "look": {
            "family": "DejaVu Serif",
            "b": True,
            "i": True,
            "rot": 30,
            "bw": 2,
            "color": "#ff0000",
        },
    }
    flat = {
        "x": 5,
        "y": 5,
        "text": "N",
        "frame": {"fill": "#ffffff", "width": 2},
        "family": "DejaVu Serif",
        "bold": True,
        "italic": True,
        "rotate": 30,
        "color": "#ff0000",
    }
    validate_note_looks([nested])
    texts = []
    for ann in (nested, flat):
        fig = _render([ann])
        (t,) = [a for a in fig.axes[0].texts if isinstance(a, Annotation)]
        texts.append(
            (
                t.get_rotation(),
                t.get_fontweight(),
                t.get_fontstyle(),
                t.get_color(),
                t.get_bbox_patch().get_linewidth(),
            )
        )
    assert texts[0] == texts[1]
    assert texts[0][0] == 30 and texts[0][4] == 2


def test_a_damaged_nested_look_is_as_if_absent_and_never_an_error() -> None:
    bad = {
        "x": 1,
        "y": 1,
        "text": "N",
        "look": {"family": 7, "b": "yes", "rot": float("inf"), "bw": -3, "color": "red"},
    }
    validate_note_looks([bad])
    fig = _render([bad])
    (t,) = [a for a in fig.axes[0].texts if isinstance(a, Annotation)]
    assert t.get_rotation() == 0 and t.get_fontweight() == "normal"


def _page_note(x: float, y: float, text: str = "(a) margin note", **k: Any) -> Any:
    note = {"text": text, "x": x, "y": y, "anchor": "page", "dot": False, "corner": True, **k}
    fig = _render([note])
    (drawn,) = _notes(fig)
    return drawn, drawn.get_window_extent(fig.canvas.get_renderer()), fig.bbox


@pytest.mark.parametrize("xy", [(0.02, 0.99), (0.95, 0.5), (0.97, 0.995)])
def test_a_page_note_at_the_edge_stays_whole(xy: tuple[float, float]) -> None:
    _, box, page = _page_note(*xy)
    assert box.x0 >= -0.5 and box.y0 >= -0.5
    assert box.x1 <= page.width + 0.5 and box.y1 <= page.height + 0.5


def test_a_page_note_that_fits_or_stands_off_the_page_is_not_moved() -> None:
    assert _page_note(0.4, 0.4)[0].xy == pytest.approx((0.4, 0.6))
    assert _page_note(0.4, 1.2)[0].xy == pytest.approx((0.4, -0.2))  # off the page: stays off
    note, box, _ = _page_note(0.5, 0.5, "long " * 60)
    assert box.x0 == pytest.approx(0, abs=1)  # longer than the page: its start shows
    assert note.xy[1] == pytest.approx(0.5)
