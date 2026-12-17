"""A Legend that is only a text note draws no sample legend (F-1370).

Origin draws a Legend object that reads no plot label (JV-Study ``Yellow``: "Pb0.5 Sn0.5 I2") as a
framed text box and nothing else; the app's own automatic legend ("Current (mA/cm2)") has no
counterpart on that page. The layer says ``legend_note`` and the figure says ``show_legend: False``
(the existing key: the legend toggle still turns the default legend on). A legend of curve entries,
a hidden one, one that could not be placed, and a layer with no Legend object are untouched.
"""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from test_io_origin_opju_text_position import _obj, _read


def _note(*objs: bytes) -> bool:
    got = _read(*objs)
    return bool(got and got.legend_note)


def test_a_text_legend_that_became_a_note_is_flagged() -> None:
    assert _note(_obj("Legend", "Pb\\-(0.5) I\\-(2)", 0.75, 0.25, anchor=7))


@pytest.mark.parametrize(
    "text", ["\\l(1) %(1)", "\\c2(Red)\r\n\\c3(Blue)", "%(1) a", "\\p(3)x"]
)
def test_a_legend_that_reads_a_label_or_a_run_is_not_flagged(text: str) -> None:
    assert not _note(_obj("Legend", text, anchor=7))


def test_a_hidden_or_unplaced_text_legend_is_not_flagged() -> None:
    assert not _note(_obj("Legend", "Peak", anchor=7, hidden=True))
    assert not _note(_obj("Legend", "Peak", 1.6, 0.25, anchor=7))  # off the frame: no note


def test_a_plain_text_object_is_not_a_legend_note() -> None:
    assert not _note(_obj("Text", "Peak", anchor=7))


def test_two_legend_boxes_are_not_flagged() -> None:
    first, second = _obj("Legend", "A", 0.2, 0.3, anchor=1), _obj("Legend", "B", 0.6, 0.3, anchor=1)
    assert not _note(first, second)


_JV = "public/ODTUGUNAM_Mixed-SnPb-Perovskite-Simulation/Exported J-Vs/JV-Study.opju"


@pytest.mark.realdata
def test_realdata_jv_study_opens_without_the_automatic_legend() -> None:
    path = origin_corpus_dir() / _JV
    if not path.is_file():
        pytest.skip("JV-Study absent")
    figs = {f["name"]: f for f in figures_opju.extract_figures_opju(path.read_bytes())}
    for name in ("Yellow", "Green", "Red"):
        assert figs[name]["show_legend"] is False and figs[name]["annotation_marks"]


@pytest.mark.realdata
def test_realdata_a_page_with_a_real_legend_is_unchanged() -> None:
    root = origin_corpus_dir()
    path = next(iter(root.rglob("UV_vis_DRS_Tauc*.opju")), None)
    if path is None:
        pytest.skip("Tauc project absent")
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    listed = [f for f in figs if f["legend_labels"]]
    assert listed and all("show_legend" not in f for f in listed)
