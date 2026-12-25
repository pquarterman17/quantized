"""``.opj`` legends: a ``Text`` object of ``\\l(n)`` lines is one, and a rich-text run that wraps a
swatch loses both its ends (F-1551). ``DO.opj`` Graph1 / Graph6 are the anchors."""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.figure_text import _parse_legend_labels
from quantized.io.origin_project.figures import extract_figures
from test_io_origin_opj_header_variants import _block, _header, _object, _page, _text

# DO.opj's own legend text: the swatch outside the font run on the first line, inside it after
_DO = (
    rb"\l(1)  \f:Times New Roman(0 L/min)" + b"\r\n"
    rb"\f:Times New Roman(\l(2) \f:Times New Roman(30 L/min))" + b"\r\n"
    rb"\f:Times New Roman(\l(3) \f:Times New Roman(50 L/min))"
)


@pytest.mark.parametrize(
    ("lines", "labels"),
    [
        ([r"\b(\l(1) a) \b(\l(2) c)"], ["a", "c"]),
        ([r"\b(\l(1) a", r"\l(2) b)"], ["a", "b"]),
        ([r"\f:Arial(\i(\l(1) a) \c4(\l(2) \p150(b\-(2))))"], ["a", "b₂"]),
        ([r"\c-8(\b(\l(1) a (x)))"], ["a (x)"]),
        ([r"\l(1) a) first", r"\+(\l(2) b)"], ["a) first", "b"]),
        ([r"\b(\l(1) %(1))", r"\l(2) \g(q)"], ["%(1)", "θ"]),
    ],
)
def test_a_run_around_a_swatch_leaves_no_end_on_a_caption(
    lines: list[str], labels: list[str]
) -> None:
    assert _parse_legend_labels(lines) == labels


def test_a_text_object_of_swatch_lines_is_the_legend() -> None:
    (fig,) = _page(_object("Text", 133, _DO, 0.5, 0.25))
    assert fig["legend_labels"] == ["0 L/min", "30 L/min", "50 L/min"]
    assert fig["legend_pos"] == {"x": 5.0, "y": 75.0}
    assert fig["annotation_marks"] == [] and fig["annotations"] == []


def test_a_legend_object_comes_first_and_keeps_its_place() -> None:
    (fig,) = _page(
        _object("Text1", 133, rb"\l(1) again" + b"\r\n" + rb"\l(2) second", 0.9, 0.9),
        _object("Legend", 133, rb"\l(1) first", 0.5, 0.25),
    )
    assert fig["legend_labels"] == ["first", "second"]
    assert fig["legend_pos"] == {"x": 5.0, "y": 75.0}


def test_a_hidden_text_object_is_not_a_legend() -> None:
    header = bytearray(_header("Text", 133)[5:-1])
    header[40] = 0x10
    (fig,) = _page(_block(bytes(header)), _block(bytes(103)), _text(rb"\l(1) a"))
    assert fig["legend_labels"] == []


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("project", "graph", "labels"),
    [
        ("DO.opj", "Graph1", ["0 L/min", "30 L/min", "50 L/min"]),
        ("DO.opj", "Graph6", ["0 L/min", "30 L/min", "50 L/min"]),
        ("CYCLING.opj", "Graph3", ["0.01Ce", "0.01Ce+0.03F", "0.01Ce+0.01F"]),
    ],
)
def test_realdata_a_text_legend_captions_the_curves(
    project: str, graph: str, labels: list[str]
) -> None:
    found = next((origin_corpus_dir() / "public").rglob(project), None)
    if found is None or not has_project(found):
        pytest.skip(f"{project} is not in the local corpus")
    fig = next(f for f in extract_figures(found.read_bytes()) if f["name"] == graph)
    assert fig["legend_labels"] == labels
    assert len(fig["curves"]) == 3
