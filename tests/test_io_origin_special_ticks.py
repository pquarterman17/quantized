"""Labels typed on single ticks (F-1701): the table, what is drawn, and what is only named."""

from __future__ import annotations

import struct
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.fidelity import assess_origin_figures
from quantized.io.origin_project.opju_special_ticks import apply_special_ticks, leaf_specials


def _entry(kind: int, value: float | None = None, text: str | None = None) -> bytes:
    out = bytes([kind])
    if value is not None:
        out += struct.pack("<d", value)
    if text is not None:
        out += bytes([len(text)]) + text.encode()
    return out


def _leaf(*entries: bytes, head: bytes = b"") -> bytes:
    flags = b"\x88\x01\x88"
    table = head + bytes([len(entries)]) + b"".join(entries)
    return b"\x0d\x04" + bytes([len(flags)]) + flags + table


@pytest.mark.parametrize("head", [b"", b"\xff\xff\x03"])
def test_the_table_reads_every_entry_type(head: bytes) -> None:
    leaf = _leaf(
        _entry(0x00), _entry(0x10), _entry(0x13, 0.0), _entry(0x20, None, "lo"),
        _entry(0x21, None, "hi"), _entry(0x23, 2.0, ""), head=head,
    )  # fmt: skip
    assert leaf_specials(leaf) == [
        (0x00, None, None), (0x10, None, None), (0x13, 0.0, None), (0x20, None, "lo"),
        (0x21, None, "hi"), (0x23, 2.0, ""),
    ]  # fmt: skip


def test_a_table_without_any_text_or_cut_short_reads_nothing() -> None:
    assert leaf_specials(_leaf(_entry(0x10))) is None
    assert leaf_specials(_leaf(_entry(0x23, 1.0, "a"))[:-1]) is None
    assert leaf_specials(_leaf(_entry(0x44, 1.0, "a"))) is None


def _fig(table: list[tuple[int, float | None, str | None]], side: str = "y", **kw: Any) -> Any:
    base = {"name": "G", "layer": 1, "x_from": 0.0, "x_to": 4.0, "x_step": 2.0,
            "y_from": 0.0, "y_to": 4.0, "y_step": 2.0, "curves": [{}]}  # fmt: skip
    return {**base, **kw, "_special_ticks": {side: table}}


def _apply(table: list[tuple[int, float | None, str | None]], **kw: Any) -> Any:
    (out,) = apply_special_ticks([_fig(table, **kw)])
    assert "_special_ticks" not in out and "_custom_display" not in out
    return out


BLANK0 = (0x13, 0.0, None)


def test_text_labels_are_handed_over_with_the_blank_end() -> None:
    out = _apply([BLANK0, (0x23, 2.0, "one"), (0x23, 4.0, "two")], _custom_display={"y": ".2"})
    assert out["typed_ticks"] == {"y": {"at": [0.0, 2.0, 4.0], "labels": ["", "one", "two"]}}


def test_only_typed_entries_are_handed_over_also_one_outside_the_range() -> None:
    out = _apply([(0x23, 3.0, "mid"), (0x23, 9.0, "far")])
    # the app numbers the other majors; a wider view shows the label at 9
    assert out["typed_ticks"]["y"] == {"at": [3.0, 9.0], "labels": ["mid", "far"]}


def test_begin_and_end_entries_sit_on_the_axis_ends() -> None:
    out = _apply([(0x20, None, "a"), (0x21, None, "z")])
    assert out["typed_ticks"]["y"] == {"at": [0.0, 4.0], "labels": ["a", "z"]}


def test_labels_on_a_log_axis_sit_on_the_decades() -> None:
    out = _apply(
        [(0x23, 10.0, "ten"), (0x23, 100.0, "hundred")],
        y_from=10.0, y_to=100.0, y_step=1.0, y_log=True,
    )  # fmt: skip
    assert out["typed_ticks"]["y"]["at"] == [10.0, 100.0]


@pytest.mark.parametrize(
    "table, kw",
    [
        ([(0x23, 2.0, "")], {}),  # a blank inside the frame cannot be said
        ([(0x23, 2.0, "a")], {"_custom_display": {"y": ".2"}}),  # other majors: unknown format
        ([(0x23, 2.0, "a")], {"tick_label_divide": {"left": 1000.0}}),
        ([(0x13, 3.0, None), (0x23, 2.0, "a")], {}),  # an added tick with an automatic number
        ([(0x23, 2.0, r"\g(a)")], {}),
        ([(0x23, 2.0, "a")], {"layer": 1, "axes_exchanged": True}),
        ([(0x23, 2.0, "a")], {"y_step": None}),
    ],
)
def test_what_cannot_be_drawn_faithfully_is_named(table: Any, kw: dict[str, Any]) -> None:
    out = _apply(table, **kw)
    assert "typed_ticks" not in out
    assert out["typed_ticks_not_drawn"] == ["y"]


@pytest.mark.parametrize("side", ["top", "right"])
def test_the_top_and_right_axes_are_only_named(side: str) -> None:
    out = _apply([(0x23, 2.0, "a")], side=side)
    assert out["typed_ticks_not_drawn"] == [side]
    figs, manifest = assess_origin_figures(
        [{**out, "curves": [{"book": "B", "x": "A", "y": "C"}]}],
        container="opju",
        source_names=["B"],
    )
    assert f"typed_tick_labels_{side}" in figs[0]["fidelity"]["omissions"]
    assert f"typed_tick_labels_{side}" in manifest["omissions"]


def test_a_later_layer_of_a_page_is_only_named() -> None:
    table = [(0x23, 2.0, "a")]
    _, upper = apply_special_ticks([_fig(table), _fig(table, layer=2)])
    assert upper["typed_ticks_not_drawn"] == ["y"]


def test_entries_that_only_repeat_the_axis_numbers_change_nothing() -> None:
    out = _apply([(0x20, None, "0"), (0x23, 2.0, "2")], _custom_display={"y": ".2"})
    assert "typed_ticks" not in out and "typed_ticks_not_drawn" not in out




def _labels(*pairs: tuple[float, str]) -> dict[str, list[Any]]:
    return {"at": [p for p, _ in pairs], "labels": [t for _, t in pairs]}


_HALF = [(0.5, "0.5"), (1.0, "1"), (1.5, "1.5"), (2.0, "2"), (2.5, "2.5")]
_TENTHS = _labels(
    (0.0, ""), (0.002, "0.5"), (0.004, "1.0"), (0.006, "1.5"), (0.008, "2.0"), (0.01, "2.5")
)


@pytest.mark.realdata
@pytest.mark.parametrize(
    "stem, page, drawn, named",
    [
        # each as Origin's own export prints the page (2026-12-25)
        ("Figure_14", "Graph4", {"y": _TENTHS}, []),
        ("Figure_17", "Graph4", {"y": _TENTHS}, []),
        ("Figure_16", "Graph4", {"y": _labels((0.0, ""), *[(v / 100, t) for v, t in _HALF])}, []),
        (
            "Figure_3",
            "Graph2",
            {
                "x": _labels((0.0, ""), (10.0, "10"), (285.0, "300")),
                "y": _labels((0.0, "0"), (0.26, "0.26"), (0.94, "0.93"), (1.0, "1.0")),
            },
            [],
        ),
        ("Figure_21", "Graph2", {}, ["x", "y"]),
    ],
)
def test_realdata_typed_labels_as_origin_draws_them(
    stem: str, page: str, drawn: dict[str, Any], named: list[str]
) -> None:
    from quantized.routes.parsers import _import_with_books

    path = origin_corpus_dir() / "public/mobilebandwidth_Artifacts/plots" / f"{stem}.opju"
    if not path.is_file():
        pytest.skip("corpus not available")
    payload, _ = _import_with_books(path)
    (fig,) = [f for f in payload["figures"] if f["name"] == page]
    got = fig.get("typed_ticks", {})
    assert sorted(got) == sorted(drawn)
    for axis, want in drawn.items():
        assert got[axis]["labels"] == want["labels"]
        assert got[axis]["at"] == pytest.approx(want["at"])
    assert sorted(fig.get("typed_ticks_not_drawn", [])) == named


def test_typed_ticks_on_a_log_axis_leave_no_numbered_minor_ticks_in_the_export() -> None:
    from matplotlib.figure import Figure

    from quantized.calc.axis_scales import apply_custom_ticks

    ax = Figure().subplots()
    ax.set_yscale("log")
    ax.set_ylim(5, 90)
    fmt = {"custom": {"at": [5, 30], "labels": ["a", "b"]}}
    apply_custom_ticks(ax.yaxis, fmt, "log", lambda v: False)
    ax.figure.canvas.draw()
    assert [t.get_text() for t in ax.get_yticklabels(minor=True) if t.get_text()] == []


def _overlay_axis(lo: float, hi: float, step: float, at: list[float], labels: list[str]) -> Any:
    from matplotlib.figure import Figure
    from matplotlib.ticker import MultipleLocator

    from quantized.calc.axis_scales import apply_custom_ticks

    fig = Figure(figsize=(5, 4))
    ax = fig.subplots()
    ax.set_xlim(lo, hi)
    ax.xaxis.set_major_locator(MultipleLocator(step))
    fmt = {"custom": {"at": at, "labels": labels, "origin": True}}
    apply_custom_ticks(ax.xaxis, fmt, "linear", lambda v: False)
    fig.canvas.draw()
    return {
        round(float(v), 9): t.get_text()
        for v, t in zip(ax.get_xticks(), ax.get_xticklabels(), strict=True)
        if lo <= v <= hi
    }


# Figure_3's X axis: increment 813, "10" at 10, "300" at 285, no number at the begin
_F3 = ([0.0, 10.0, 285.0], ["", "10", "300"])


def test_typed_ticks_lie_over_the_automatic_ones_in_the_export() -> None:
    assert _overlay_axis(0, 813, 813, *_F3) == {0.0: "", 10.0: "10", 285.0: "300", 813.0: "813"}


@pytest.mark.parametrize("lo, hi", [(50, 250), (300, 800)])
def test_a_zoomed_view_without_a_typed_tick_still_has_numbers(lo: float, hi: float) -> None:
    got = _overlay_axis(lo, hi, 813, *_F3)
    assert len([t for t in got.values() if t]) >= 3
    assert all(t == f"{v:g}" for v, t in got.items())


def test_an_automatic_number_too_close_to_a_typed_one_gives_way() -> None:
    got = _overlay_axis(0, 100, 20, [21.0], ["typed"])
    assert got[21.0] == "typed" and got[20.0] == ""  # the tick stays, its number goes
    assert got[40.0] == "40"


def test_a_hand_made_typed_list_still_replaces_every_tick() -> None:
    from matplotlib.figure import Figure

    from quantized.calc.axis_scales import apply_custom_ticks

    fig = Figure()
    ax = fig.subplots()
    ax.set_xlim(0, 100)
    typed = {"custom": {"at": [21.0], "labels": ["a"]}}
    apply_custom_ticks(ax.xaxis, typed, "linear", lambda v: False)
    fig.canvas.draw()
    assert list(ax.get_xticks()) == [21.0]


def test_the_export_route_keeps_the_importer_mark_of_a_typed_list() -> None:
    from quantized.routes.export_figures_schema import TickFormatSpec

    custom = {"at": [10.0], "labels": ["a"], "origin": True}
    spec = TickFormatSpec.model_validate({"custom": custom})
    assert spec.model_dump(exclude_none=True)["custom"] == custom


def _page_labels(at: list[float], limits: tuple[float, float], inches: float) -> list[str]:
    """The numbers of a small panel's Y axis after the page's thinning."""
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure
    from matplotlib.ticker import MultipleLocator

    from quantized.calc.axis_typed_overlay import apply_typed_overlay
    from quantized.calc.figure_page_polish import thin_tick_labels

    fig = Figure(figsize=(3, inches), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    ax.set_ylim(*limits)
    ax.yaxis.set_major_locator(MultipleLocator(20))
    ax.tick_params(labelsize=10)
    apply_typed_overlay(ax.yaxis, at, [f"{v:g}" for v in at], "linear", lambda v: True)
    fig.canvas.draw()
    thin_tick_labels(ax)
    fig.canvas.draw()
    return [t.get_text() for t in ax.get_yticklabels() if t.get_text()]


def test_page_thinning_keeps_the_typed_numbers_before_the_automatic_ones() -> None:
    assert _page_labels([5, 30, 50, 70, 90], (0, 100), 1.0) == ["5", "30", "50", "70", "90"]


def test_the_crowding_pass_keeps_the_typed_numbers_before_the_automatic_ones() -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure
    from matplotlib.ticker import MultipleLocator

    from quantized.calc.axis_typed_overlay import apply_typed_overlay
    from quantized.calc.figure_tick_crowd import crowd_axis

    fig = Figure(figsize=(3, 1.0), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    ax.set_ylim(0, 100)
    ax.yaxis.set_major_locator(MultipleLocator(10))
    ax.tick_params(labelsize=10)
    at = [25.0, 45.0, 85.0]
    apply_typed_overlay(ax.yaxis, at, ["25", "45", "85"], "linear", lambda v: True)
    fig.canvas.draw()
    crowd_axis(fig, ax, ax.yaxis, False, fig.canvas.get_renderer())  # type: ignore[attr-defined]
    shown = [t.get_text() for t in ax.get_yticklabels() if t.get_visible() and t.get_text()]
    assert {"25", "45", "85"} <= set(shown)
    assert len(shown) < 11  # the crowded automatic ones were thinned


def test_the_markup_of_a_log_number_takes_no_room_beside_a_typed_one() -> None:
    from quantized.calc.axis_typed_overlay import crowded_labels

    items = [(22.0, "5", True), (48.0, "$\\mathdefault{10}$", False)]
    assert crowded_labels(items, 8.5, False) == set()


def test_two_typed_numbers_stacked_may_share_the_room_their_digits_do_not_use() -> None:
    from quantized.calc.axis_typed_overlay import crowded_labels

    near = [(0.0, "0.93", True), (10.0, "1.0", True)]  # 10 apart, a line of 12
    assert crowded_labels(near, 12.0, True) == set()
    assert crowded_labels([(0.0, "0.93", True), (9.0, "1.0", True)], 12.0, True) == {1}
