"""The graph title a layer shows above its frame becomes the plot title (F-1610)."""

from __future__ import annotations

from typing import Any

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import figures_opju, opju_layer_title
from quantized.io.origin_project.opju_layer_title import assign_layer_titles, layer_title
from quantized.io.origin_project.opju_text_records import TextRecord

FRAME = (1000, 1000, 5000, 4000)  # 4000 x 3000 page units
_KEY = "_layer_title"


def _record(
    text: str = "Glulam, 13 mm Screw",
    *,
    a: float = 0.3,
    b: float = -0.1,
    anchor: int = 1,
    halign: int = 0,
    name: str = "_TITLE",
    attach: int = 0,
    hidden: bool = False,
    rotation: int = 0,
) -> TextRecord:
    box = (0, 0, 1600, 240)  # 0.4 of the frame wide, 0.08 high
    return TextRecord(name, attach, hidden, box, a, b, 0, rotation, 22, halign, anchor, text, 0, 0)


def _read(monkeypatch: pytest.MonkeyPatch, *records: TextRecord) -> dict[str, Any]:
    monkeypatch.setattr(opju_layer_title, "text_records", lambda *a, **k: list(records))
    return layer_title(b"", 0, 0, FRAME)


def test_a_centred_box_above_the_frame_is_the_title(monkeypatch: pytest.MonkeyPatch) -> None:
    got = _read(monkeypatch, _record(r"\g(D)u over time"))
    assert got == {_KEY: {"text": "Δu over time", "u": 0.3, "v": -0.1, "font": 22}}


def test_the_anchor_says_which_point_of_the_box_is_stored(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    got = _read(monkeypatch, _record(a=0.5, b=-0.02, anchor=6))  # bottom centre
    assert got[_KEY]["u"] == 0.3 and got[_KEY]["v"] == -0.1
    assert _read(monkeypatch, _record(a=0.5, b=-0.06, anchor=0, halign=1))  # box centre


@pytest.mark.parametrize(
    "changes",
    [
        {"b": 0.1},  # inside the frame
        {"b": -0.5},  # far above it
        {"a": 0.0},  # at the side: a panel tag
        {"hidden": True},
        {"attach": 2},
        {"rotation": 900},
        {"name": "Legend"},
        {"name": "vline"},
        {"text": "%(?Y)"},
        {"text": "$(vline.x, x)"},
        {"text": r"\l(1) M"},
        {"text": "[Book1]Sheet1!F[9]"},
    ],
)
def test_no_title_is_read_from_anything_else(
    monkeypatch: pytest.MonkeyPatch, changes: dict[str, Any]
) -> None:
    assert _read(monkeypatch, _record(**changes)) == {}


def test_two_captions_above_one_frame_are_no_title(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _read(monkeypatch, _record("one"), _record("two", name="Text")) == {}


def _fig(layer: int, title: str | None = None, left: int = 0, **extra: Any) -> dict[str, Any]:
    fig: dict[str, Any] = {"name": "G", "layer": layer, "frame": {"left": left}, **extra}
    if title:
        fig[_KEY] = {"text": title, "u": 0.3, "v": -0.1}
    return fig


def test_layers_that_share_a_frame_give_the_first_one_the_title() -> None:
    figs = [_fig(1), _fig(2, "Title")]
    assign_layer_titles(figs)
    assert figs[0]["plot_title"] == "Title" and "page_notes" not in figs[1]
    assert not any(_KEY in f for f in figs)


def test_separate_panels_keep_their_titles_as_pinned_labels() -> None:
    figs = [_fig(1, "MB 1"), _fig(2, "MB 2", left=9)]
    assign_layer_titles(figs)
    assert [f["page_notes"] for f in figs] == [
        [{"text": "MB 1", "u": 0.3, "v": -0.1}],
        [{"text": "MB 2", "u": 0.3, "v": -0.1}],
    ]
    assert not any("plot_title" in f for f in figs)


def test_a_hidden_layer_and_a_title_already_read_change_nothing() -> None:
    figs = [_fig(1, plot_title="Box chart"), _fig(2, "Title")]
    assign_layer_titles(figs)
    assert figs[0]["plot_title"] == "Box chart"
    figs = [_fig(1), _fig(2, "Title")]
    assign_layer_titles(figs, hidden={1})
    assert "plot_title" not in figs[0]


def test_a_box_already_placed_as_a_note_is_not_drawn_again_as_the_title() -> None:
    mark = {"text": "Title ", "x": 1.0, "y": 2.0}
    figs = [_fig(1, "Title", annotation_marks=[mark])]
    assign_layer_titles(figs)
    assert "plot_title" not in figs[0] and "page_notes" not in figs[0]


@pytest.mark.realdata
def test_realdata_the_load_case_graph_opens_with_its_title() -> None:
    folder = origin_corpus_dir() / "public" / "MehsamKhan_Analytical-model---STS"
    path = folder / "model implementation 1 kN.opju"
    if not has_project(path):
        pytest.skip("corpus absent")
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    titles = {f["name"]: f.get("plot_title") for f in figs}
    assert titles["G-13g"] == "Glulam, 13 mm Screw"
    assert titles["G-8g"] == "Glulam, 8 mm Screw"
