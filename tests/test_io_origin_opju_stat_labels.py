"""``opju_stat_labels`` / ``opju_stat_label_apply``: a box page's tick labels, sub-groups, spacing.
Synthetic pages built with the page's packed grammar; the real-corpus anchors compare
every accepted page with Origin's read-back (``tools/plot_corpus/stat_label_oracle.py``)."""

from __future__ import annotations

import struct
from types import SimpleNamespace
from typing import Any

import pytest

from quantized.io.origin_project.opju_stat_label_apply import apply_stat_labels
from quantized.io.origin_project.opju_stat_labels import (
    axis_label_fields,
    page_prefix,
    plot_group_fields,
    top_label_row,
)


def pack(data: bytes) -> bytes:
    """Run-length tokens (``opju_blocks.rle_expand``) of ``data``: literal runs and zero runs."""
    out = bytearray()
    i = 0
    lit = bytearray()

    def flush() -> None:
        nonlocal lit
        while lit:
            out.extend([min(len(lit), 127)])
            out.extend(lit[:127])
            del lit[:127]

    while i < len(data):
        j = i
        while j < len(data) and data[j] == 0:
            j += 1
        if j - i >= 3:
            flush()
            n = min(j - i, 66)
            out.append(0x80 | (n - 3))
            i += n
        else:
            lit.append(data[i])
            i += 1
    flush()
    return bytes(out)


def varint(n: int) -> bytes:
    out = bytearray()
    while True:
        c = n & 0x7F
        n >>= 7
        out.append(c | (0x80 if n else 0))
        if not n:
            return bytes(out)


def axis_record(side_id: bytes, label_type: int, byte38: int) -> bytes:
    e = bytearray(519)
    e[0] = 0x11
    e[6] = 0x0B
    e[15:17] = side_id
    e[37] = label_type
    e[38] = byte38
    toks = pack(bytes(e))
    assert toks.startswith(b"\x01\x11\x82\x01\x0b")
    return b"\x80" + varint(len(toks)) + toks


def axes(x_type: int = 6, x_byte: int = 0x43, top_byte: int = 0, top_type: int | None = None) -> bytes:
    f7 = b"\xf7\xff"
    recs = [
        axis_record(b"\x12\x00", 0, 0),
        axis_record(b"\x13\x00", 0, 0),
        axis_record(f7, x_type, x_byte),  # X bottom
        axis_record(b"\x00\x00", 0, 0),
        axis_record(f7, x_type if top_type is None else top_type, top_byte),  # X top
        axis_record(b"\x00\x00", 0, 0),
        axis_record(b"\x12\x00", 0, 0),
        axis_record(b"\x13\x00", 0, 0),
        axis_record(f7, 0, 0x40),  # Y left
        axis_record(b"\x00\x00", 0, 0),
        axis_record(f7, 0, 0),  # Y right
        axis_record(b"\x00\x00", 0, 0),
    ]
    return b"".join(recs)


def chunk(kind: int, payload: bytes) -> bytes:
    return bytes([kind, 0x11, 0x11, 0x11]) + struct.pack("<HHI", 1, 1, 1) + payload


def plot_record(col_label: int, gap: int = 0) -> bytes:
    c51 = bytearray(641 - 12)
    c51[122 - 12] = col_label
    c51[196 - 12] = gap
    e = chunk(0x3D, b"\x01\x02\x03\x04") + chunk(0x46, b"\x01" * 8) + chunk(0x51, bytes(c51))
    e += chunk(0x5F, b"\x07" * 6)
    toks = pack(e)
    return b"\x0a" + varint(len(toks)) + toks


def prefix_object(text: bytes) -> bytes:
    toks = bytes([len(text) + 2, len(text) + 1]) + text + b"\x00"
    toks = bytes([len(text) + 1]) + text + b"\x00"
    body = b"\x00\x80" + bytes([len(toks)]) + toks
    return b"\x3e\x00\x3e\x00\xc2\xff\xc2\xff\x91\x02PB" + b"\xa6\x01\x28\xaa" + body


def page(n: int = 6, col_label: int = 3, prefix: bytes | None = b"Clip ", **kw: Any) -> bytes:
    parts = [axes(**kw), b"\x00" * 8]
    if prefix is not None:
        parts.append(prefix_object(prefix))
    parts += [plot_record(col_label) for _ in range(n)]
    return b"".join(parts)


def test_the_label_row_and_prefix_of_a_2d_layer_read() -> None:
    r = page()
    assert axis_label_fields(r) == {"type": 6, "row": "comments"}
    assert page_prefix(r) == "Clip "
    assert axis_label_fields(page(x_byte=0x40)) == {"type": 6, "row": "long_name"}


@pytest.mark.parametrize("byte38", [0x41, 0x42, 0x44, 0x03, 0x00])
def test_a_row_that_is_not_proven_or_has_no_flag_reads_nothing(byte38: int) -> None:
    assert axis_label_fields(page(x_byte=byte38)) is None


@pytest.mark.parametrize("label_type", [0, 2, 10])
def test_only_column_labels_are_read(label_type: int) -> None:
    assert axis_label_fields(page(x_type=label_type)) is None


def test_a_layer_that_is_not_the_2d_shape_reads_nothing() -> None:
    assert axis_label_fields(axes()[: len(axes()) // 2]) is None
    assert axis_label_fields(axes() + axes()) is None


def test_no_prefix_object_is_an_empty_prefix_and_a_broken_one_reads_nothing() -> None:
    assert page_prefix(page(prefix=None)) == ""
    assert page_prefix(page(prefix=b"A\x01B")) is None
    assert page_prefix(prefix_object(b"x") + prefix_object(b"y")) is None


def test_the_subgroup_row_is_the_first_plots_and_must_match_the_others() -> None:
    assert plot_group_fields(page(), 6) == {"col_label": 3, "gap": 0}
    assert plot_group_fields(page(col_label=0), 6) == {"col_label": 0, "gap": 0}
    assert plot_group_fields(page(), 5) is None  # the record count is the plot count
    assert plot_group_fields(page(col_label=2), 6) is None  # unproven row
    mixed = page(n=1) + plot_record(0)
    assert plot_group_fields(mixed, 2) is None


def _fig(n: int = 6, x_to: float | None = None) -> dict[str, Any]:
    letters = "BCDEFG"[:n]
    return {
        "name": "Graph1",
        "x_from": 0.5,
        "x_to": n + 0.5 if x_to is None else x_to,
        "curves": [{"book": "Book1", "y": ltr, "plotType": "box"} for ltr in letters],
    }


def _books(comments: list[str], labels: list[str] | None = None) -> list[Any]:
    letters = list("BCDEFG")[: len(comments)]
    meta = {
        "origin_book": "Book1",
        "origin_column_names": letters,
        "origin_column_labels": labels or letters,
        "column_comments": dict(zip(letters, comments, strict=True)),
    }
    return [SimpleNamespace(metadata=meta)]


def _run(region: bytes, fig: dict[str, Any], books: list[Any]) -> dict[str, Any]:
    from quantized.io.origin_project import opju_stat_label_apply as mod

    mod.page_span = lambda b, name: (0, len(b))  # type: ignore[assignment]
    return apply_stat_labels([fig], region, books)[0]


def test_the_figure_gets_merged_tick_labels_groups_and_the_box_position_proof() -> None:
    out = _run(page(), _fig(), _books(["1", "1", "2", "2", "3", "3"]))
    assert out["stat_label_row"] == "comments"
    assert out["stat_label_prefix"] == "Clip "
    assert out["stat_group_row"] == "comments"
    assert out["stat_boxes_at_k"] is True
    assert "stat_tick_labels" not in out and "stat_groups" not in out  # the rule, never copied text


def test_an_x_range_that_is_not_half_to_n_plus_half_proves_no_position() -> None:
    out = _run(page(), _fig(x_to=7.5), _books(["1", "1", "2", "2", "3", "3"]))
    assert "stat_group_row" in out and "stat_boxes_at_k" not in out


def test_a_page_not_grouped_by_comments_has_labels_but_no_groups_or_positions() -> None:
    out = _run(page(col_label=0), _fig(), _books(["1", "1", "2", "2", "3", "3"]))
    assert "stat_label_row" in out
    assert "stat_group_row" not in out and "stat_boxes_at_k" not in out


def test_an_empty_row_text_reads_no_labels_and_a_book_name_is_not_a_long_name() -> None:
    assert "stat_label_row" not in _run(page(), _fig(), _books(["1", "", "2", "2", "3", "3"]))
    long_page = page(x_byte=0x40)
    plain = _run(long_page, _fig(), _books(["", "", "", "", "", ""]))
    assert "stat_label_row" not in plain  # long names equal the letters: none
    named = _run(long_page, _fig(), _books([""] * 6, ["a", "b", "c", "d", "e", "f"]))
    assert named["stat_label_row"] == "long_name"
    no_prefix = _run(page(prefix=None), _fig(), _books(["1"] * 6))
    assert no_prefix["stat_label_row"] == "comments" and "stat_label_prefix" not in no_prefix


def test_a_figure_that_is_not_a_box_page_is_untouched() -> None:
    fig = _fig()
    fig["curves"][0]["plotType"] = "line"
    assert _run(page(), fig, _books(["1"] * 6)) == fig


def test_the_top_labels_show_the_comments_row_only_with_the_shown_flag() -> None:
    """mcm Graph124 / Graph125 read 0x43 on the top side; four OverallError pages read 0x03 (the row
    set, the labels hidden) and carry no band (F-1480)."""
    assert top_label_row(page(top_byte=0x43)) == "comments"
    assert top_label_row(page(top_byte=0x03)) is None  # hidden: the flag bit is clear
    assert top_label_row(page(top_byte=0x00)) is None
    assert top_label_row(page(top_byte=0x40)) is None  # shown with the long names: no band
    assert top_label_row(page(top_byte=0x4B)) is None  # the nested rows (type 11) are not read
    assert top_label_row(page(top_byte=0x43, top_type=0)) is None  # only column labels (byte 37 = 6)
    assert top_label_row(axes(top_byte=0x43)[: len(axes()) // 2]) is None  # not the 2D shape


def test_the_figure_carries_the_header_band_only_when_every_column_has_a_comment() -> None:
    region = page(top_byte=0x43)
    assert _run(region, _fig(), _books(["1", "1", "2", "2", "3", "3"]))["stat_header_band"] is True
    assert "stat_header_band" not in _run(region, _fig(), _books(["1", "", "2", "2", "3", "3"]))
    assert "stat_header_band" not in _run(page(top_byte=0x03), _fig(), _books(["1"] * 6))
    assert "stat_header_band" not in _run(page(), _fig(), _books(["1"] * 6))  # top labels off
