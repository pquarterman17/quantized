"""A drawn shape's own dash and arrow heads in the export (plan item 56).

``tests/fixtures/wire/shape_look.json`` is the case the canvas asserts as well
(``frontend/src/lib/shapeLook.test.ts``)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from matplotlib.lines import Line2D
from matplotlib.patches import FancyArrowPatch

import quantized.calc.figure as fig_mod
from quantized.calc.figure import render_figure
from quantized.calc.figure_shape_look import (
    DASHES_PT,
    default_head_pt,
    has_head_look,
    head_ends,
    head_style,
    shape_linestyle,
    validate_shape_look,
)

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "shape_look.json").read_text(encoding="utf-8")
)


def _render(shapes: list[dict[str, Any]]) -> Any:
    captured: dict[str, Any] = {}
    real = fig_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        return real(fig, *a, **k)

    x = np.linspace(0, 20, 30)
    with patch.object(fig_mod, "savefig_bytes", grab):
        render_figure(x, [("S", x)], fmt="png", overrides={"shapes": shapes})
    captured["fig"].canvas.draw()
    return captured["fig"]


def _shape_artists(fig: Any) -> list[Any]:
    ax = fig.axes[0]
    return [a for a in [*ax.patches, *ax.lines] if str(a.get_gid()).startswith("shape:")]


def test_the_dash_table_is_the_canvas_one() -> None:
    assert {k: list(v) for k, v in DASHES_PT.items()} == F["dashes"]


@pytest.mark.parametrize("c", F["ends"], ids=lambda c: c["name"])
def test_which_ends_carry_a_head(c: dict[str, Any]) -> None:
    sh = {"kind": c["kind"], **({"heads": c["hd"]} if c["hd"] else {})}
    assert head_ends(sh) == (c["start"], c["end"])


@pytest.mark.parametrize("c", F["default_head"], ids=lambda c: str(c["width"]))
def test_the_usual_head(c: dict[str, Any]) -> None:
    assert list(default_head_pt(c["width"])) == pytest.approx(c["len_wid"])


def test_dash_is_in_points_over_the_line_width() -> None:
    offset, pattern = shape_linestyle({"dash_style": "dashdot"}, 2.0)
    assert offset == 0
    assert pattern == pytest.approx(tuple(p / 2.0 for p in F["dashes"]["dashdot"]))
    assert shape_linestyle({"dash": True}, 1.5) == "--"
    assert shape_linestyle({}, 1.5) == "-"


def test_a_head_style_carries_the_sizes_in_points() -> None:
    style = head_style({"kind": "arrow", "heads": "se", "head_len": 10, "head_wid": 6}, 1.5)
    assert style == "<|-|>,head_length=10.0,head_width=3.0"
    assert head_style({"kind": "line", "heads": "s", "head_open": True}, 1.5).startswith("<-,")
    assert head_style({"kind": "line"}, 1.5) is None


def test_a_rendered_arrow_has_a_head_at_each_end() -> None:
    arrow = {"kind": "arrow", "x1": 2, "y1": 2, "x2": 15, "y2": 15, "heads": "se"}
    fig = _render([{**arrow, "head_len": 12, "head_wid": 8}])
    (art,) = _shape_artists(fig)
    assert isinstance(art, FancyArrowPatch)
    assert type(art.get_arrowstyle()).__name__ == "CurveFilledAB"


def test_a_line_with_a_start_head_is_an_arrow_patch() -> None:
    line = {"kind": "line", "x1": 2, "y1": 2, "x2": 15, "y2": 15, "heads": "s"}
    (art,) = _shape_artists(_render([line]))
    assert isinstance(art, FancyArrowPatch)


def test_a_line_that_only_has_head_sizes_is_a_plain_line() -> None:
    line = {"kind": "line", "x1": 2, "y1": 2, "x2": 15, "y2": 15, "head_len": 3}
    (art,) = _shape_artists(_render([line]))
    assert isinstance(art, Line2D)


def test_untouched_arrows_and_lines_draw_as_before() -> None:
    arrow, line = _shape_artists(_render([
        {"kind": "arrow", "x1": 2, "y1": 2, "x2": 15, "y2": 15},
        {"kind": "line", "x1": 2, "y1": 2, "x2": 15, "y2": 15, "dash": True},
    ]))
    assert isinstance(arrow, FancyArrowPatch)
    assert arrow.get_mutation_scale() == pytest.approx(12 + 1.5 * 4)
    assert isinstance(line, Line2D) and line.get_linestyle() == "--"


def test_a_dash_style_is_the_pattern_in_points() -> None:
    dotted = {"kind": "line", "x1": 2, "y1": 2, "x2": 15, "y2": 15, "dash": True}
    (line,) = _shape_artists(_render([{**dotted, "dash_style": "dotted", "width": 3}]))
    assert not has_head_look({"dash_style": "dotted"})
    on, off = line._unscaled_dash_pattern[1]  # noqa: SLF001
    assert (on, off) == pytest.approx((2 / 3, 4 / 3))


@pytest.mark.parametrize(
    "bad",
    [
        {"heads": "x"},
        {"head_len": 0},
        {"head_wid": -1},
        {"head_open": "yes"},
        {"dash_style": "wavy"},
    ],
)
def test_malformed_look_keys_are_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        validate_shape_look({"kind": "line", **bad})


def test_a_dashed_line_with_filled_heads_dashes_the_shaft_only() -> None:
    fig = _render([
        {"kind": "line", "x1": 2, "y1": 2, "x2": 15, "y2": 15, "heads": "se", "dash": True,
         "dash_style": "dotted", "width": 3},
    ])
    ax = fig.axes[0]
    shaft = [a for a in ax.lines if str(a.get_gid()).startswith("shape:")]
    heads = [p for p in ax.patches if isinstance(p, FancyArrowPatch)]
    assert len(shaft) == 1 and len(heads) == 1
    assert shaft[0].get_linestyle() != "-"
    # the head is a filled triangle with no outline, so no dash can break it into blobs
    assert heads[0].get_edgecolor()[3] == 0 and heads[0].get_gid() is None
    assert heads[0].get_facecolor()[3] > 0


def test_open_heads_keep_one_patch() -> None:
    fig = _render([
        {"kind": "line", "x1": 2, "y1": 2, "x2": 15, "y2": 15, "heads": "e", "head_open": True},
    ])
    assert not [a for a in fig.axes[0].lines if str(a.get_gid()).startswith("shape:")]
    assert len([p for p in fig.axes[0].patches if isinstance(p, FancyArrowPatch)]) == 1
