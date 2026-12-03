"""Layers without a shown Legend draw none; curves its text omits get no row (F-501)."""

from __future__ import annotations

from typing import Any

import pytest

from quantized.io.origin_project.opju_legend_presence import apply_legend_listing, legend_presence
from test_io_origin_opju_axis_frames import _obj


def _presence(*objs: bytes) -> dict[str, Any]:
    b = b"".join(objs)
    return legend_presence(b, 0, len(b))


AXES = (_obj("XB", b"x"), _obj("YL", b"y"))


@pytest.mark.parametrize("name", ["Legend", "legend"])
def test_a_shown_legend_object_leaves_the_figure_alone(name: str) -> None:
    assert _presence(*AXES, _obj(name, rb"\l(1) %(1)", flag=0x22)) == {}


@pytest.mark.parametrize("flag", [0x12, 0x32])
def test_a_hidden_legend_object_hides_the_legend(flag: int) -> None:
    assert _presence(*AXES, _obj("Legend", rb"\l(1) %(1)", flag=flag)) == {"show_legend": False}


def test_a_layer_with_no_legend_object_draws_no_legend() -> None:
    assert _presence(*AXES, _obj("Text", b"note")) == {"show_legend": False}


@pytest.mark.parametrize("flag", [None, 0x00, 0x42])
def test_an_unproven_flag_leaves_the_figure_alone(flag: int | None) -> None:
    assert _presence(*AXES, _obj("Legend", b"x", flag=flag)) == {}


def test_two_legend_objects_are_ambiguous() -> None:
    both = _obj("Legend", b"a", flag=0x12), _obj("Legend", b"b", flag=0x12)
    assert _presence(*AXES, *both) == {}


def test_a_cut_off_window_with_no_axis_objects_proves_nothing() -> None:
    # a tail the reader cut at a size cap: no XB / YL either, so "no Legend" says nothing
    assert _presence(_obj("Text", b"note")) == {}


def _fig(labels: list[str], n: int, **extra: Any) -> dict[str, Any]:
    return {
        "legend_labels": labels,
        "curves": [{"book": "B", "y": str(i)} for i in range(n)],
        **extra,
    }


def test_curves_the_legend_text_does_not_name_are_listed_as_unlisted() -> None:
    [out] = apply_legend_listing([_fig(["a", "b", "", "d"], 5)])
    assert out["legend_unlisted"] == [2, 4]  # a gap and a curve past the text (a fit curve)


def test_a_legend_that_names_every_curve_adds_nothing() -> None:
    fig = _fig(["a", "b"], 2)
    assert apply_legend_listing([fig])[0] is fig


@pytest.mark.parametrize(
    "fig",
    [_fig([], 3), _fig(["a"], 3, show_legend=False), _fig(["a"], 0)],
    ids=["no legend text", "legend hidden", "no curves"],
)
def test_figures_without_a_listing_to_judge_are_untouched(fig: dict[str, Any]) -> None:
    assert apply_legend_listing([fig])[0] is fig
