"""Curves and layers an ``.opju`` page used to lose (F-1663, F-1664, F-1666, F-1669)."""

from __future__ import annotations

import struct

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import opju_unread_layers as ul
from quantized.io.origin_project.figure_geometry import opju_layer_frame
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_curve_sheets import _unbound_reason
from quantized.io.origin_project.opju_layer_record import layer_record
from quantized.io.origin_project.opju_plot_numbers import plot_key
from quantized.io.origin_project.opju_sheet_signals import newly_proven_reason

_BOOK = {"Book1": ("H", frozenset({"G", "I"}), frozenset())}
_IDS = {4: ("Book1", "H"), 5: ("Book1", "G")}


def test_an_x_column_plotted_against_another_column_is_a_curve() -> None:
    """F-1663: only where the record itself names the other column."""
    curve = {"book": "Book1", "x": "G", "y": "H", "xRecorded": True}
    assert _unbound_reason(curve, _BOOK) == ""
    assert _unbound_reason({**curve, "xRecorded": False}, _BOOK) == "y_is_sheet_x"
    assert _unbound_reason({**curve, "x": "H"}, _BOOK) == "y_is_sheet_x"
    assert _unbound_reason({**curve, "x": "Z"}, _BOOK) == "y_is_sheet_x"  # not imported


def test_the_proof_gate_lets_an_x_column_through_only_with_its_own_x() -> None:
    b = bytes(64)

    def why(x: str, own: bool) -> str:
        return newly_proven_reason(b, 4, x, (0, 64), (0, 64), _IDS, {4}, own)

    assert why("G", True) == ""
    assert why("G", False) == "y_is_x_column"
    assert why("H", True) == "y_is_x_column"  # against itself


def test_a_column_plotted_against_two_x_columns_is_two_curves() -> None:
    """F-1664."""
    curves = [{"x": "J", "xRecorded": True}]
    key = ("Book1", "I", "")
    assert plot_key({key: 0}, curves, key, "K", True) == (*key, "K")
    assert plot_key({key: 0}, curves, key, "J", True) == key  # the same plot again
    assert plot_key({key: 0}, curves, key, "K", False) == key  # an X nobody recorded
    # a Pareto line's percent labels name the column itself (plot type 232): no curve
    assert plot_key({key: 0}, curves, key, "I", True) == key


def _pack(raw: bytes) -> bytes:
    """The run-packed grammar of a layer record: zero runs as one token, the rest literal."""
    out, i = bytearray(), 0
    while i < len(raw):
        j = i
        while j < len(raw) and raw[j] == 0 and j - i < 66:
            j += 1
        if j - i >= 3:
            out.append(0x80 + j - i - 3)
            i = j
            continue
        j = i
        while j < len(raw) and j - i < 0x7F and raw[j : j + 3] != b"\0\0\0":
            j += 1
        out.append(j - i)
        out += raw[i:j]
        i = j
    return bytes(out)


def _record(y_scale: bytes = b"\x01\x00", frame: tuple[int, ...] = (0, 0, 4000, 5000)) -> bytes:
    raw = bytearray(128)
    raw[:4] = b"\x00\x00\x1f\x00"
    struct.pack_into("<3d", raw, 15, -150.0, 150.0, 100.0)
    raw[55:57] = b"\x01\x00"
    struct.pack_into("<3d", raw, 58, -65.0, 5.0, 30.0)
    raw[98:100] = y_scale
    raw[109:113] = b"\x12\x00\x20\x22"
    struct.pack_into("<4H", raw, 113, *frame)
    raw[121:] = b"\x07" * 7
    return bytes(raw)


def test_a_frame_that_starts_at_the_corner_of_the_page_is_read_from_the_unpacked_record() -> None:
    """F-1666: its four zero bytes are one run token, so the plain bytes after the mark are no
    quad; a frame away from the corner reads as before."""
    for frame in ((0, 0, 4000, 5000), (500, 600, 4000, 5000)):
        b = _pack(_record(frame=frame))
        assert opju_layer_frame(b, 0, len(b), (4000, 5000)) == frame


def test_a_linear_y_axis_with_two_minor_ticks_is_read() -> None:
    """F-1669: byte 98 is the minor tick count; only the pairs Origin confirmed are taken."""
    got = layer_record(_pack(_record(b"\x02\x00")), 0)
    assert got == (-150.0, 150.0, -65.0, 5.0, False, False, 100.0, 30.0)
    assert layer_record(_pack(_record(b"\x07\x00")), 0) is None


def test_a_layer_that_is_not_read_is_named_on_its_page(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ul, "opju_layer_hidden", lambda _b, anchor: anchor == 30)
    unread = ul.UnreadLayers()
    unread.skip(b"", 10, 0, 1)
    unread.skip(b"", 30, 0, 3)  # hidden in Origin: nothing is missing
    figs = [
        {"_page_idx": 0, "_graph_page": True},
        {"_page_idx": 1, "_graph_page": True},
        {"_page_idx": 0, "_graph_page": False},
    ]
    unread.note(figs)
    assert [f.get("layers_not_read") for f in figs] == [[1], None, None]


@pytest.mark.realdata
def test_corpus_page_with_a_two_minor_tick_layer_has_both_layers() -> None:
    path = next(origin_corpus_dir().rglob("Sample_OriginPro_ResonatorData.opju"), None)
    if path is None or not has_project(path):
        pytest.skip("Origin corpus not available")
    figs = [f for f in extract_figures_opju(path.read_bytes(), row_windows=True) if f["name"]]
    page = [f for f in figs if f["name"] == "RawAndFit"]
    assert [f["layer"] for f in page] == [1, 2]
    assert all(len(f["curves"]) == 2 and "layers_not_read" not in f for f in page)


def _figures(name: str) -> list[dict[str, object]]:
    root = origin_corpus_dir()
    path = next((p for p in root.rglob(name) if has_project(p)), None) if root else None
    if path is None:
        pytest.skip("Origin corpus not available")
    return extract_figures_opju(path.read_bytes(), row_windows=True)


@pytest.mark.realdata
def test_corpus_bars_of_a_group_are_drawn_in_one_line_colour_that_is_not_the_edge() -> None:
    """F-1674: three graphs, whose first layer is one group; Origin draws it in one colour."""
    groups = [f["curves"] for f in _figures("cleaned_data.opju") if f["layer"] == 1]
    wide = [c for c in groups if len(c) > 40 and all(k.get("markerEdge") for k in c)]
    assert len(wide) == 3
    for curves in wide:
        assert len({c["color"] for c in curves}) == 1
        assert all(c["color"] != c["markerEdge"] for c in curves)


@pytest.mark.realdata
def test_corpus_text_only_layer_draws_no_dots_and_is_named() -> None:
    """F-1675: the page builder's layer of labels, and no plot beside it is left out for it."""
    figs = _figures("origin_scientific_colors.opju")
    text = [f for f in figs if any(o["reason"] == "only_text_labels" for o in _omitted(f))]
    assert len(text) == 2
    for f in text:
        assert not f["curves"] and {o["reason"] for o in _omitted(f)} == {"only_text_labels"}


def _omitted(figure: dict[str, object]) -> list[dict[str, str]]:
    return figure.get("curve_sheet_omitted") or []  # type: ignore[return-value]
