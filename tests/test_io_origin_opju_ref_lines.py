"""Reference lines of a ``.opju`` layer, read from its ``_cart_object`` (F-1560)."""

from __future__ import annotations

import struct
from typing import Any, NamedTuple

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_dates_figures import convert_figure
from quantized.io.origin_project import opju_ref_lines as rl
from quantized.io.origin_project.fidelity import assess_origin_figures
from quantized.io.origin_project.opju_right_axis_range import cart_objects, parse_cart
from quantized.io.origin_project.opju_second_axis_fields import _moved_lines

DRAWN = 0x40000
AUTO = 0xFFFFFFF7  # -9


def _vint(n: int) -> bytes:
    out = bytearray()
    while True:
        c = n & 0x7F
        n >>= 7
        out.append(c | (0x80 if n else 0))
        if not n:
            return bytes(out)


def _value(v: float) -> bytes:
    return b"\x64" if v == 0 else b"\x50" + struct.pack("<d", v)


def _text(s: str) -> bytes:
    return bytes([len(s)]) + s.encode()


def _rle(bitmap: bytes) -> bytes:
    """``bitmap`` as the item stores it: runs of three or more zero bytes packed."""
    out, i = bytearray(), 0
    while i < len(bitmap):
        zeros = 0
        while i + zeros < len(bitmap) and bitmap[i + zeros] == 0 and zeros < 66:
            zeros += 1
        if zeros >= 3:
            out.append(0x80 | (zeros - 3))
            i += zeros
            continue
        j = i
        while j < len(bitmap) and j - i < 0x7F and bitmap[j : j + 3] != b"\x00\x00\x00":
            j += 1
        out += bytes([j - i]) + bitmap[i:j]
        i = j
    return bytes(out)


def _item(fields: dict[int, bytes], head: int = 0x0D) -> bytes:
    """An item whose bitmap flags exactly ``fields`` (bit -> stored value), values in bit order."""
    bitmap = bytearray(max(fields) // 8 + 1)
    for bit in fields:
        bitmap[bit // 8] |= 1 << bit % 8
    flags = _rle(bytes(bitmap))
    return bytes([head, 4, len(flags)]) + flags + b"".join(fields[b] for b in sorted(fields))


def _entry(
    value: float,
    *,
    kind: int = 0,
    switches: int = DRAWN,
    color: int = 0,
    width: int = 250,
    style: int = 0,
    fill: int = 1,
    formula: str = "",
    extra: dict[int, bytes] | None = None,
) -> bytes:
    """One reference-line entry with every field Origin 2026b stores on a styled line."""
    return _item(
        {
            2: _vint(switches),
            38: _vint(color),
            39: _vint(width),
            40: _vint(style),
            126: b"\x00",
            165: b"\x00",
            176: b"\x00",
            192: b"\x00",
            194: _value(value),
            195: b"\x01",
            227: _vint(fill),
            228: b"\xff",
            229: b"\x12",
            230: _vint(kind * 2),
            231: b"\x01",
            248: _text(formula),
            249: _text("All"),
            258: b"\x00",
            **(extra or {}),
        }
    )


def _plain(value: float, kind: int) -> bytes:
    """The entry of an axis begin (1) or end (2) nobody styled: no switches, no look."""
    fields = {126: b"\x00", 165: b"\x00", 176: b"\x00", 192: b"\x00", 230: _vint(kind * 2)}
    return _item(fields | ({194: _value(value)} if value else {}), head=0x0A)


def _table(*entries: bytes) -> bytes:
    return bytes([len(entries)]) + b"".join(_vint(len(e)) + e for e in entries)


def _group(body: bytes) -> bytes:
    return b"\x0d\x04\x03\x95\x01\x01" + body


def _node(item: bytes, kids: list[bytes] | None = None) -> bytes:
    out = _vint(len(item)) + item + b"\x00"
    if kids is not None:
        out += _vint(len(kids)) + b"".join(kids) + b"\x00"
    return out


def _cart(x_group: bytes, y_group: bytes) -> bytes:
    leaf = _node(b"\x0d\x04\x06\x8c\x01\x01\x81\x01\x20\x00\x00")
    return _node(b"", [_node(x_group, [leaf, leaf]), _node(y_group, [leaf, leaf])])


def _packed(d: bytes) -> bytes:
    """``d`` as the attachment stores it: an LZ4 block of one literal run."""
    lit = len(d)
    token = bytearray([min(lit, 15) << 4])
    rest = lit - 15
    while rest >= 0:
        token.append(min(rest, 255))
        rest -= 255
        if token[-1] != 255:
            break
    block = bytes(token) + d
    head = b"_cart_object\x05\x01" + _vint(len(block) + 4) + b"\x00"
    return head + struct.pack("<I", lit) + block


BEGIN_END = (_plain(0.0, 1), _plain(10.0, 2))
EMPTY = _group(_table(*BEGIN_END))


def _layer(x_group: bytes, y_group: bytes) -> dict[str, Any]:
    cart = _cart(x_group, y_group)
    assert parse_cart(cart) is not None  # the synthetic tree is one the tree reader accepts
    b = b"\x00" * 7 + _packed(cart) + b"\x00" * 5
    assert cart_objects(b) == [cart]
    return rl.layer_ref_lines(b, 0, len(b))


def test_a_drawn_line_reads_its_axis_value_and_look() -> None:
    x = _group(_table(*BEGIN_END, _entry(1426.0, color=19, width=500, style=5)))
    y = _group(_table(*BEGIN_END, _entry(-2.5, color=0x01404071, width=1000, style=1)))
    assert _layer(x, y) == {
        "ref_lines": [
            {"axis": "x", "value": 1426.0, "color": "#808080", "width": 1.0, "dash": "shortdash"},
            {"axis": "y", "value": -2.5, "color": "#714040", "width": 2.0, "dash": "dashed"},
        ]
    }


def test_the_axis_begin_and_end_nobody_turned_on_are_not_lines() -> None:
    assert _layer(EMPTY, EMPTY) == {}
    entries = rl.axis_ref_lines(EMPTY)
    assert entries is not None
    assert [(e["kind"], e["value"], e["shown"]) for e in entries] == [
        ("begin", 0.0, False),
        ("end", 10.0, False),
    ]


def test_a_line_whose_switch_is_off_is_not_drawn() -> None:
    hidden = _group(_table(*BEGIN_END, _entry(3.0, switches=0)))
    assert _layer(hidden, EMPTY) == {}


def test_an_axis_end_the_user_turned_on_says_which_end_and_no_value() -> None:
    styled_end = _group(_table(_plain(0.0, 1), _entry(1000.0, kind=2, width=750)))
    assert _layer(styled_end, EMPTY) == {
        "ref_lines": [
            {
                "axis": "x",
                "dash": "solid",
                "color": "#000000",
                "width": 1.5,
                "edge": "to",
            }
        ]
    }


def test_an_automatic_colour_is_origins_grey_and_a_line_at_zero_reads_zero() -> None:
    y = _group(_table(*BEGIN_END, _entry(0.0, color=AUTO, width=1000)))
    assert _layer(EMPTY, y) == {
        "ref_lines": [
            {"axis": "y", "value": 0.0, "color": "#808080", "width": 2.0, "dash": "solid"}
        ]
    }


def test_a_drawn_line_that_states_no_colour_or_width_is_not_guessed() -> None:
    bare = _item({2: _vint(DRAWN), 194: _value(3.0), 230: b"\x00"})
    group = _group(_table(*BEGIN_END, bare))
    assert rl.axis_ref_lines(group) is None
    assert _layer(group, EMPTY) == {"ref_lines_not_drawn": ["unread"]}


def test_the_table_is_found_behind_the_groups_other_fields() -> None:
    before = bytes.fromhex("80 01 01 01 00 de 02 fe ff 03 00 01 30")
    after = bytes.fromhex("04 31 34 32 36 00 00 00 00 04 64 1a f0 3f")
    x = _group(before + _table(*BEGIN_END, _entry(1426.0)) + after)
    assert [ln["value"] for ln in _layer(x, EMPTY)["ref_lines"]] == [1426.0]


def test_a_sub_item_without_the_type_field_is_not_a_table() -> None:
    other = _item({19: b"\x01", 20: b"\x02", 126: b"\x00", 192: b"\x00"})
    assert rl.axis_ref_lines(_group(b"\x00\x00" + _table(other))) == []
    assert _layer(_group(_table(other)), EMPTY) == {}


def test_a_line_placed_by_a_formula_and_a_filled_band_are_said_not_drawn() -> None:
    nan = b"\x65"  # the missing value: Origin computes the place from the plotted data
    formula = _entry(1.0, formula="Mean(plotdata(6, Y))", extra={194: nan})
    band = _entry(4.0, fill=2)
    got = _layer(EMPTY, _group(_table(*BEGIN_END, formula, band)))
    assert got == {
        "ref_lines": [
            {"axis": "y", "value": 4.0, "dash": "solid", "color": "#000000", "width": 0.5}
        ],
        "ref_lines_not_drawn": ["fill", "formula"],
    }
    # a band is filled from a line that is itself not drawn too
    quiet_band = _entry(4.0, fill=4, switches=0)
    assert _layer(_group(_table(*BEGIN_END, quiet_band)), EMPTY) == {
        "ref_lines_not_drawn": ["fill"]
    }


@pytest.mark.parametrize(
    "entry",
    [
        _entry(1.0, extra={9: b"\x01"}),  # a field this reader has no form for
        _entry(1.0, kind=3),  # a type that is neither a value, the begin nor the end
        _entry(1.0, style=101),  # a custom dash list
        _entry(1.0, color=0x05000000),  # a colour form the palette reader does not know
    ],
)
def test_a_table_that_is_not_understood_reads_nothing_and_says_so(entry: bytes) -> None:
    group = _group(_table(*BEGIN_END, _entry(2.0), entry))
    assert rl.axis_ref_lines(group) is None
    assert _layer(group, EMPTY) == {"ref_lines_not_drawn": ["unread"]}


def test_two_tables_in_one_group_read_nothing() -> None:
    twice = _group(_table(*BEGIN_END, _entry(2.0)) + b"\xff" + _table(_entry(5.0)))
    assert rl.axis_ref_lines(twice) is None


def test_a_count_read_inside_a_table_is_the_tables_own_tail() -> None:
    # the begin entry nobody styled ends in its type, 2, and two more entries follow it
    one_line = _group(_table(*BEGIN_END, _entry(7.0)))
    entries = rl.axis_ref_lines(one_line)
    assert entries is not None and [e["value"] for e in entries] == [0.0, 10.0, 7.0]


def test_an_entry_cut_short_is_not_a_table() -> None:
    whole = _table(*BEGIN_END, _entry(2.0))
    assert rl.axis_ref_lines(_group(whole[:-3])) == []


def test_a_layer_without_exactly_one_object_reads_nothing() -> None:
    cart = _packed(_cart(_group(_table(*BEGIN_END, _entry(2.0))), EMPTY))
    assert rl.layer_ref_lines(cart + cart, 0, 2 * len(cart)) == {}
    assert rl.layer_ref_lines(b"no object here", 0, 14) == {}


class _Label(NamedTuple):
    name: str
    hidden: bool


def test_the_shown_label_of_a_drawn_line_is_said_not_drawn(monkeypatch: pytest.MonkeyPatch) -> None:
    """Line k of the Y axis owns the text object ``RLY<k>``; Origin hides it on a line without a
    label. A shown one on a drawn line is a label the plot does not write."""
    y = _group(_table(*BEGIN_END, _entry(1200.0), _entry(1300.0, switches=0)))
    records = [
        _Label("RLY1", True),
        _Label("RLY3", False),
        _Label("RLY4", False),
        _Label("T", False),
    ]
    monkeypatch.setattr(rl, "text_records", lambda *_: records)
    got = _layer(EMPTY, y)
    assert [ln["value"] for ln in got["ref_lines"]] == [1200.0]
    assert got["ref_lines_not_drawn"] == ["label"]
    # the same name on the other axis, a hidden label, a label of a line that is not drawn: nothing
    monkeypatch.setattr(
        rl, "text_records", lambda *_: [_Label("RLX3", False), _Label("RLY3", True)]
    )
    assert "ref_lines_not_drawn" not in _layer(EMPTY, y)
    monkeypatch.setattr(rl, "text_records", lambda *_: [_Label("RLY4", False)])
    assert "ref_lines_not_drawn" not in _layer(EMPTY, y)


def test_a_line_on_a_date_axis_moves_with_that_axis() -> None:
    fig = {
        "name": "G",
        "layer": 1,
        "x_from": 2460000.0,
        "x_to": 2460010.0,
        "curves": [{"book": "B", "x": "A", "y": "C"}],
        "ref_lines": [
            {"axis": "x", "value": 2460005.0, "dash": "solid"},
            {"axis": "y", "value": 3.0, "dash": "solid"},
        ],
    }
    out = convert_figure(fig, {("B", "A"): "datetime"})
    assert out["ref_lines"][0]["value"] == (2460005.0 - 2440587.0) * 86400.0
    assert out["ref_lines"][1]["value"] == 3.0
    assert out["x_from"] == (2460000.0 - 2440587.0) * 86400.0


def test_the_fidelity_manifest_names_what_is_drawn_and_what_is_not() -> None:
    fig = {
        "name": "G",
        "layer": 1,
        "x_from": 0.0,
        "x_to": 1.0,
        "y_from": 0.0,
        "y_to": 1.0,
        "curves": [{"book": "B", "x": "A", "y": "C"}],
        "ref_lines": [{"axis": "y", "value": 0.5, "dash": "solid"}],
        "ref_lines_not_drawn": ["formula"],
    }
    figs, _ = assess_origin_figures(
        [fig], container="opju", source_names={"B"}, preview_diagnostics=[]
    )
    assert "reference_lines" in figs[0]["fidelity"]["recovered"]
    assert "ref_lines_not_drawn" in figs[0]["fidelity"]["omissions"]


def _typed_list(group: bytes) -> list[float] | None:
    """The values the user typed for the axis, where the group keeps that list as a short text
    right behind the table (the Axis dialog's own edit box): an independent copy in the file."""
    if len(group) < 3:
        return None
    body = group[3 + group[2] :]
    for q in range(len(body)):
        table = rl._table_at(body, q)
        if table is None:
            continue
        p = table[1]
        text = body[p + 1 : p + 1 + body[p]] if p < len(body) else b""
        try:
            return [float(t) for t in text.decode("ascii").split()] or None
        except ValueError:
            return None
    return None


@pytest.mark.realdata
def test_an_axis_begin_turned_on_says_from_whatever_value_it_stores() -> None:
    y = _group(_table(_entry(777.0, kind=1), _plain(10.0, 2)))
    [line] = _layer(EMPTY, y)["ref_lines"]
    assert (line["axis"], line["edge"], "value" in line) == ("y", "from", False)


def test_an_entry_with_the_field_a_whole_format_apply_adds_still_reads() -> None:
    edited = _group(_table(*BEGIN_END, _entry(777.25, extra={292: _vint(300)})))
    out = _layer(edited, EMPTY)
    assert [ln["value"] for ln in out["ref_lines"]] == [777.25] and rl.NOT_DRAWN_KEY not in out


def test_a_frame_line_stays_a_frame_line_on_a_date_axis_and_the_second_scale() -> None:
    edge = {"axis": "y", "edge": "to", "dash": "solid"}
    fig = {"name": "G", "curves": [{"book": "B", "x": "A", "y": "C"}], "y_from": 0.0, "y_to": 1.0}
    out = convert_figure({**fig, "ref_lines": [edge]}, {("B", "C"): "datetime"})
    assert out["ref_lines"] == [edge]
    assert _moved_lines([edge], fig, {"y2_from": 0.0, "y2_to": 2.0}) == [edge]


def _page(*layers: dict[str, Any]) -> list[dict[str, Any]]:
    frame = {"left": 0, "top": 0, "right": 10, "bottom": 10}
    line = [{"axis": "x", "value": 1.0, "dash": "solid"}]
    base = {"name": "G", "frame": frame, "x_from": 0.0, "x_to": 1.0, "y_from": 0.0, "y_to": 1.0,
            "curves": [{"book": "B", "x": "A", "y": "C"}], "ref_lines": line}  # fmt: skip
    return [{**base, "layer": n, **extra} for n, extra in enumerate(layers, 1)]


@pytest.mark.parametrize(
    ("layers", "carried"),
    [
        (({}, {"y_to": 5.0}), [True, True]),  # a doubled Y axis draws both
        (({}, {"x_to": 9.0}), [True, False]),  # the upper layer of a top-X pair
        (({}, {"y_to": 5.0}, {"y_to": 7.0}), [True, True, False]),  # a third Y axis
        (({}, {}, {}), [True, True, True]),  # layers on the host's own Y
        (({"axes_exchanged": True},), [False]),
    ],
)
def test_lines_the_plot_cannot_carry_are_not_counted_as_recovered(
    layers: tuple[dict[str, Any], ...], carried: list[bool]
) -> None:
    figs, _ = assess_origin_figures(_page(*layers), container="opju", source_names={"B"})
    assert ["reference_lines" in f["fidelity"]["recovered"] for f in figs] == carried
    assert ["ref_lines_not_drawn" in f["fidelity"]["omissions"] for f in figs] == [
        not c for c in carried
    ]


@pytest.mark.parametrize(
    ("extra", "carried"),
    [
        ({"curves": [{"book": "B", "x": "A", "y": "C", "plotType": "box"}]}, False),
        ({"curves": [{"book": "B", "x": "A", "y": "C", "plotType": "column"}]}, True),
        (
            {"curves": [{"book": "B", "x": "A", "y": "C", "plotType": "column"}],
             "bar_layout": "grouped"},  # fmt: skip
            False,
        ),
        ({"stat_layer": {"mode": "violin"}}, False),
        # a line on the frame's edge is the plot's own frame: nothing is lost
        (
            {"stat_layer": {"mode": "violin"},
             "ref_lines": [{"axis": "y", "edge": "from", "dash": "solid"}]},  # fmt: skip
            True,
        ),
    ],
)
def test_lines_across_a_statistics_plot_are_not_counted_as_recovered(
    extra: dict[str, Any], carried: bool
) -> None:
    figs, _ = assess_origin_figures(_page(extra), container="opju", source_names={"B"})
    assert ("reference_lines" in figs[0]["fidelity"]["recovered"]) is carried
    assert ("ref_lines_not_drawn" in figs[0]["fidelity"]["omissions"]) is not carried


def test_realdata_the_values_equal_the_list_the_axis_keeps_as_text() -> None:
    """Every corpus layer whose axis keeps the typed list: the decoded lines at a typed value are
    that list, in order. Expectations come from the file itself at run time."""
    root = origin_corpus_dir() / "public"
    if not root.is_dir():
        pytest.skip("corpus absent")
    checked = drawn = 0
    for path in sorted(root.rglob("*.opju")):
        if not has_project(path):
            continue
        for cart in cart_objects(path.read_bytes()):
            tree = parse_cart(cart)
            if tree is None:
                continue
            for group, _leaves in tree[1]:
                typed = _typed_list(group)
                lines = rl.axis_ref_lines(group)
                if lines:
                    drawn += sum(ln["shown"] for ln in lines)
                if typed is None or not lines:
                    continue
                values = [ln["value"] for ln in lines if ln["kind"] == "value"]
                if len(values) != len(typed):
                    continue  # another text behind the table, not the list
                assert values == pytest.approx(typed, rel=1e-12), path.name
                checked += 1
    assert checked >= 5 and drawn >= 50
