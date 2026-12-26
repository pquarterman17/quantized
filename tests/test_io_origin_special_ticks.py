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


def test_text_labels_on_every_major_are_drawn_and_the_blank_end_is_left_out() -> None:
    out = _apply([BLANK0, (0x23, 2.0, "one"), (0x23, 4.0, "two")], _custom_display={"y": ".2"})
    assert out["typed_ticks"] == {"y": {"at": [2.0, 4.0], "labels": ["one", "two"]}}


def test_a_label_between_majors_is_added_and_one_outside_the_range_is_not_drawn() -> None:
    out = _apply([(0x23, 3.0, "mid"), (0x23, 9.0, "far")])
    assert out["typed_ticks"]["y"] == {"at": [0.0, 2.0, 3.0, 4.0], "labels": ["0", "2", "mid", "4"]}


def test_begin_and_end_entries_sit_on_the_axis_ends() -> None:
    out = _apply([(0x20, None, "a"), (0x21, None, "z")])
    assert out["typed_ticks"]["y"]["labels"] == ["a", "2", "z"]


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
_TENTHS = _labels((0.002, "0.5"), (0.004, "1.0"), (0.006, "1.5"), (0.008, "2.0"), (0.01, "2.5"))


@pytest.mark.realdata
@pytest.mark.parametrize(
    "stem, page, drawn, named",
    [
        # each as Origin's own export prints the page (2026-12-25)
        ("Figure_14", "Graph4", {"y": _TENTHS}, []),
        ("Figure_17", "Graph4", {"y": _TENTHS}, []),
        ("Figure_16", "Graph4", {"y": _labels(*[(v / 100, t) for v, t in _HALF])}, []),
        (
            "Figure_3",
            "Graph2",
            {
                "x": _labels((10.0, "10"), (285.0, "300"), (813.0, "813")),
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
