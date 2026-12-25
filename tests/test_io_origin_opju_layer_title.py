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


def _title(monkeypatch: pytest.MonkeyPatch, *records: TextRecord) -> str | None:
    """The plot title a one-layer page with these objects opens with."""
    left, top, right, bottom = FRAME
    frame = {"left": left, "top": top, "right": right, "bottom": bottom}
    fig: dict[str, Any] = {"name": "G", "frame": frame, **_read(monkeypatch, *records)}
    assign_layer_titles([fig])
    assert _KEY not in fig
    return fig.get("plot_title")


def test_a_centred_box_above_the_frame_is_the_title(monkeypatch: pytest.MonkeyPatch) -> None:
    got = _read(monkeypatch, _record(r"\g(D)u over time"))
    assert got == {_KEY: [{"text": "Δu over time", "box": (2200, 700, 3800, 940), "font": 22}]}
    assert _title(monkeypatch, _record(r"\g(D)u over time")) == "Δu over time"


def test_the_anchor_says_which_point_of_the_box_is_stored(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    got = _read(monkeypatch, _record(a=0.5, b=-0.02, anchor=6))  # bottom centre
    assert got[_KEY][0]["box"] == (2200, 700, 3800, 940)
    assert _title(monkeypatch, _record(a=0.5, b=-0.06, anchor=0, halign=1))  # box centre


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
        {"text": "Sample %(1)"},  # Origin prints the name of curve 1 there
        {"text": "%(1) vs %(2)"},
        {"text": "50 K, %(1, @LN)"},
        {"text": "$(vline.x, x)"},
        {"text": r"\l(1) M"},
        {"text": "[Book1]Sheet1!F[9]"},
    ],
)
def test_no_title_is_read_from_anything_else(
    monkeypatch: pytest.MonkeyPatch, changes: dict[str, Any]
) -> None:
    assert _title(monkeypatch, _record(**changes)) is None


def test_two_captions_above_one_frame_are_no_title(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _title(monkeypatch, _record("one"), _record("two", name="Text")) is None


def _fig(layer: int, *captions: tuple[str, int], left: int = 0, **extra: Any) -> dict[str, Any]:
    """A layer whose frame is 1000 wide at ``left``, holding captions 400 wide at the given
    centres, 100 above the frame."""
    fig: dict[str, Any] = {
        "name": "G",
        "layer": layer,
        "frame": {"left": left, "top": 500, "right": left + 1000, "bottom": 1500},
        **extra,
    }
    if captions:
        fig[_KEY] = [{"text": t, "box": (x - 200, 400, x + 200, 480)} for t, x in captions]
    return fig


def test_layers_that_share_a_frame_give_the_first_one_the_title() -> None:
    figs = [_fig(1), _fig(2, ("Title", 500), left=3)]
    assign_layer_titles(figs)
    assert [f.get("plot_title") for f in figs] == ["Title", None]


def test_separate_panels_each_take_their_own_title_and_its_font_size() -> None:
    figs = [_fig(1, ("MB 1", 500), text_pt={"x_title": 9}), _fig(2, ("MB 2", 2500), left=2000)]
    figs[0][_KEY][0]["font"] = 14
    assign_layer_titles(figs)
    assert [f["plot_title"] for f in figs] == ["MB 1", "MB 2"]
    assert figs[0]["text_pt"] == {"x_title": 9, "plot_title": 14} and "text_pt" not in figs[1]
    assert not any("page_notes" in f for f in figs)


def test_one_layer_may_hold_the_titles_of_the_whole_page() -> None:
    figs = [_fig(1, ("10 Hz", 500), ("390 Hz", 2500)), _fig(2, left=2000)]
    assign_layer_titles(figs)
    assert [f["plot_title"] for f in figs] == ["10 Hz", "390 Hz"]


def test_a_heading_over_the_page_and_a_note_inside_a_panel_head_no_other_panel() -> None:
    page = {"text": "The whole page", "box": (900, 400, 2100, 480)}  # wider than a panel
    figs = [_fig(1), _fig(2, left=1000), _fig(3, left=2000)]
    figs[0][_KEY] = [page]
    assign_layer_titles(figs)
    assert not any("plot_title" in f for f in figs)
    inset = _fig(2)
    inset["frame"] = {"left": 300, "top": 900, "right": 700, "bottom": 1200}
    figs = [_fig(1), inset]
    figs[0][_KEY] = [{"text": "a note", "box": (400, 800, 600, 880)}]  # over the inset
    assign_layer_titles(figs)
    assert not any("plot_title" in f for f in figs)


def test_a_hidden_layer_and_a_title_already_read_change_nothing() -> None:
    figs = [_fig(1, plot_title="Box chart"), _fig(2, ("Title", 500))]
    assign_layer_titles(figs)
    assert figs[0]["plot_title"] == "Box chart"
    figs = [_fig(1), _fig(2, ("Title", 500))]
    assign_layer_titles(figs, hidden={1})
    assert "plot_title" not in figs[0]


def test_a_box_already_placed_as_a_note_is_not_drawn_again_as_the_title() -> None:
    mark = {"text": "Title ", "x": 1.0, "y": 2.0}
    figs = [_fig(1, ("Title", 500), annotation_marks=[mark])]
    assign_layer_titles(figs)
    assert "plot_title" not in figs[0] and figs[0]["annotation_marks"] == [mark]
    figs = [_fig(1, ("Title", 500), page_notes=[{"text": "Title", "u": 0, "v": 0}])]
    assign_layer_titles(figs)
    assert "plot_title" not in figs[0]


def test_a_note_off_its_own_plot_becomes_the_title_of_the_panel_under_it() -> None:
    marks = [{"text": "Second", "x": 9.0, "y": 2.0}, {"text": "kept", "x": 1.0, "y": 1.0}]
    figs = [_fig(1, ("Second", 2500), annotation_marks=marks), _fig(2, left=2000)]
    assign_layer_titles(figs)
    assert figs[1]["plot_title"] == "Second" and figs[0]["annotation_marks"] == marks[1:]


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


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("graph", "titles"), [("42PO", ["10 Hz", "390 Hz"]), ("Graph2", ["10 Hz", "390 Hz", "100 Hz"])]
)
def test_realdata_every_panel_has_its_title(graph: str, titles: list[str]) -> None:
    path = origin_corpus_dir() / "public/Bariumoxid_MIMOTechniques/Report/Graph_Template.opju"
    if not has_project(path):
        pytest.skip("corpus absent")
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    layers = [f for f in figs if f["name"] == graph]
    assert [f.get("plot_title") for f in layers] == titles
    if graph == "42PO":  # its legend stands in the corner of the first panel (F-1615)
        assert layers[0]["legend_pos"] is not None
