"""A Legend wholly off the page is none (F-1461); a categorical layer without a left title is a
layer window (F-1460).

``cleaned_data`` Graph6 / Graph9: the one ``Legend`` stands at ``a = 1.293`` of the frame, right of
a 6432-unit page, and Origin's own picture shows none. ``sm_pair_changed``: category names on the
left, so the window holds ``YR`` / ``XT`` / ``XB`` and no ``YL``; it has no ``Legend`` object and
Origin shows none, but the layer-window test asked for ``YL``.
"""

from __future__ import annotations

from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_legend_presence import legend_presence
from test_io_origin_opju_axis_frames import _obj as _axis_obj
from test_io_origin_opju_text_position import _obj, _read

PAGE = (6432, 4923)  # the frame of GEOM is (1000, 500, 5400, 4000): 4400 x 3500


def _off(a: float, b: float = 0.25, **kw: Any) -> bool:
    got = _read(_obj("Legend", "\\l(1) %(1)", a, b, **kw), page=PAGE)
    return bool(got and got.legend_off_page)


def test_a_legend_right_of_the_page_is_off_the_page() -> None:
    assert _off(1.293, anchor=1)  # left = 1000 + 1.293 * 4400 = 6689 >= 6432


def test_a_legend_below_the_page_is_off_the_page() -> None:
    assert _off(0.25, 1.5, anchor=1)  # top = 500 + 1.5 * 3500 = 5750 >= 4923


def test_a_legend_that_touches_the_page_is_not() -> None:
    assert not _off(1.2, anchor=1)  # left = 6280: part of the box is on the page
    assert not _off(0.25, anchor=1)


def test_a_right_anchored_point_does_not_say_where_the_box_starts() -> None:
    assert not _off(1.293, anchor=7)  # the field is the box's RIGHT edge


def test_a_hidden_or_unsized_page_proves_nothing() -> None:
    assert not _off(1.293, anchor=1, hidden=True)
    got = _read(_obj("Legend", "\\l(1) %(1)", 1.293, 0.25, anchor=1), page=None)
    assert not (got and got.legend_off_page)


def test_two_legend_boxes_are_not_one_off_page_legend() -> None:
    first = _obj("Legend", "\\l(1) %(1)", 1.293, 0.25, anchor=1)
    second = _obj("Legend", "\\l(2) %(2)", 0.2, 0.25, anchor=1)
    got = _read(first, second, page=PAGE)
    assert not (got and got.legend_off_page)


def _presence(*objs: bytes) -> dict[str, Any]:
    b = b"".join(objs)
    return legend_presence(b, 0, len(b))


def test_a_layer_without_a_left_title_object_is_still_a_layer_window() -> None:
    # sm_pair_changed: YR, XT, XB and no YL, and no Legend object
    assert _presence(_axis_obj("YR", b"r"), _axis_obj("XT", b"t"), _axis_obj("XB", b"x")) == {
        "show_legend": False
    }


def test_a_window_with_one_axis_object_is_still_not_a_layer_window() -> None:
    assert _presence(_axis_obj("XB", b"x")) == {}


_CLEAN = "public/ericmuckley_intelligent-characterization/data/cleaned_data.opju"
_PAIR = (
    "public/Linfeng12321_evidence-sufficiency-storage-decision-support/figures/sm/"
    "sm_pair_changed.opju"
)


@pytest.mark.realdata
def test_realdata_cleaned_data_graph6_and_graph9_open_without_their_off_page_legend() -> None:
    path = origin_corpus_dir() / _CLEAN
    if not path.is_file():
        pytest.skip("cleaned_data absent")
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    for name in ("Graph6", "Graph9"):
        first = next(f for f in figs if f["name"] == name and f["layer"] == 1)
        assert first["legend_labels"] and first["show_legend"] is False


@pytest.mark.realdata
def test_realdata_sm_pair_changed_opens_without_a_legend() -> None:
    path = origin_corpus_dir() / _PAIR
    if not path.is_file():
        pytest.skip("sm_pair_changed absent")
    (fig,) = figures_opju.extract_figures_opju(path.read_bytes())
    assert fig["show_legend"] is False
