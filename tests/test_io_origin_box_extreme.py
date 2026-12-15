"""A box plot's EXTREME-outlier symbol (F-1010 to F-1012): the second outlier node of Origin's box
plot, read from the plot's 62-byte outlier record and drawn on the values past 3 IQR.

Synthetic: the records are the bytes Origin saved for the specimens ``box_extreme/*`` (the unpacked
type-``0x75`` chunk), built field by field. The specimens' pictures are the oracle for the meaning;
the corpus (realdata, skipped without it) holds NO own Extreme symbol, only automatic ones.
"""

from __future__ import annotations

import struct
from typing import Any

import matplotlib
import numpy as np
import pytest

from quantized.calc.figure_box_look import apply_box_looks, is_extreme
from quantized.calc.statplots import box_stats
from quantized.io.origin_project import opju_box_extreme as ex
from quantized.io.origin_project import opju_box_look as bl
from quantized.io.origin_project import opju_box_outliers as ob

matplotlib.use("Agg")
AUTO, EXT_OWN, SUB_OWN = 0x303C, 0x302C, 0x3038
RED, BLUE, GREEN = 0x011E1EDC, 0x01DC3C1E, 0x013CB41E  # 0x01BBGGRR as Origin stores them
AUTO_COLOUR = 0xFFFFFFF7


def _record(
    *,
    sub: tuple[int, int, int, int, int] = (2, 1, 0, AUTO_COLOUR, AUTO_COLOUR),
    ext: tuple[int, int, int, int, int] = (2, 1, 0, AUTO_COLOUR, AUTO_COLOUR),
    **poke: int,
) -> bytes:
    """``(shape, fill flag, size u16, edge, fill colour)`` per node, the other bytes plain."""
    r = bytearray(ob._DEFAULT)
    r[2], r[3] = sub[0], sub[1]
    struct.pack_into("<H", r, 4, sub[2])
    struct.pack_into("<II", r, 6, sub[3], sub[4])
    r[15], r[16] = ext[0], ext[1]
    struct.pack_into("<H", r, 18, ext[2])
    struct.pack_into("<II", r, 22, ext[3], ext[4])
    for at, v in poke.items():
        r[int(at[1:])] = v
    return bytes(r)


def test_the_extreme_node_sits_13_bytes_after_the_outlier_node() -> None:
    # specimen ``both_set``: outlier triangle, green edge; extreme diamond, 12 pt, red edge, blue
    rec = bytes.fromhex(
        "803f030100001eb43c01f7ffffff0005010370170000dc1e1e011e3cdc01"
        "0000000050000000000000000000000000000000010101010100000000040000"
    )
    assert struct.unpack_from("<H", rec, 18)[0] == 6000  # 12 pt in 1/500
    assert rec[15] == 5 and rec[22:26] == struct.pack("<I", RED)
    assert ob.record_symbol(0x3028, rec) == {"shape": "triangle", "solid": False, "edge": "#1EB43C"}
    assert ex._read(0x3028, rec) == {
        "shape": "diamond", "solid": False, "size": 12.0, "edge": "#DC1E1E", "fill": "#1E3CDC"
    }  # fmt: skip


def test_an_automatic_extreme_wears_the_outlier_symbol_with_its_own_size_and_edge() -> None:
    auto = {"shape": "diamond", "solid": True, "size": 5.0}
    plain = [(AUTO, _record()), (AUTO, _record())]
    assert ex.extreme_symbol(plain, auto) == (True, None)  # the same symbol: nothing to add
    sized = [(AUTO, _record(ext=(2, 1, 6000, AUTO_COLOUR, AUTO_COLOUR))), (AUTO, _record())]
    assert ex.extreme_symbol(sized, auto) == (True, {**auto, "size": 12.0})  # ext_auto_size_12
    red = [(AUTO, _record(ext=(2, 1, 0, RED, AUTO_COLOUR)))]
    assert ex.extreme_symbol(red, auto) == (True, {**auto, "edge": "#DC1E1E"})
    # shape and Fill are ignored while automatic: Significance_boxplot stores shape 5, Fill 0
    ignored = [(AUTO, _record(ext=(5, 0, 0, AUTO_COLOUR, AUTO_COLOUR)))]
    assert ex.extreme_symbol(ignored, auto) == (True, None)


def test_an_own_extreme_is_its_own_symbol_whatever_the_outlier_is() -> None:
    auto = {"shape": "diamond", "solid": True, "size": 5.0}
    own = [(EXT_OWN, _record(ext=(3, 0, 6000, RED, AUTO_COLOUR)))]
    ok, sym = ex.extreme_symbol(own, auto)
    assert ok and sym == {"shape": "triangle", "solid": True, "size": 12.0, "edge": "#DC1E1E"}
    open_circle = [(EXT_OWN, _record())]  # ext_auto_off: an open circle in the border's colour
    assert ex.extreme_symbol(open_circle, auto) == (True, {"shape": "circle", "solid": False})


def test_a_member_may_state_the_default_but_not_another_symbol() -> None:
    auto = {"shape": "diamond", "solid": True, "size": 5.0}
    head = (EXT_OWN, _record(ext=(3, 1, 0, AUTO_COLOUR, AUTO_COLOUR)))
    default = (AUTO, _record())
    assert ex.extreme_symbol([head, default], auto)[0] is True  # both_set: Origin draws the head's
    other = (EXT_OWN, _record(ext=(5, 1, 0, AUTO_COLOUR, AUTO_COLOUR)))
    assert ex.extreme_symbol([head, other], auto) == (False, None)
    assert ex.extreme_symbol([head, None], auto) == (False, None)


@pytest.mark.parametrize(
    "poke",
    [{"b46": 0x21}, {"b20": 1}],  # a text symbol, the size pad (transparency: ``opju_box_alpha``)
)
def test_what_the_stage_cannot_draw_blocks_the_extreme_and_so_the_marks(
    poke: dict[str, int],
) -> None:
    auto = {"shape": "diamond", "solid": True}
    assert ex.extreme_symbol([(AUTO, _record(**poke))], auto) == (False, None)


def test_an_extreme_node_does_not_make_the_outlier_record_unreadable() -> None:
    rec = _record(sub=(3, 0, 0, AUTO_COLOUR, AUTO_COLOUR), ext=(5, 0, 6000, RED, BLUE))
    assert ob.record_symbol(0x3028, rec) == {"shape": "triangle", "solid": True}  # F-925
    assert ob.automatic_symbol([(0x302C, _record())]) is not None  # own extreme


def test_the_look_carries_the_extreme_mark_only_where_it_differs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    recs = [(EXT_OWN, _record(ext=(3, 0, 6000, RED, AUTO_COLOUR)))] * 2
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: recs)
    mark, ext = bl._outlier_marks(b"", (0, 0), "#000000", 2)
    assert mark == {"shape": "diamond", "edge": "#000000", "fill": "#000000", "size": 5.0}
    assert ext == {"shape": "triangle", "edge": "#DC1E1E", "fill": "#DC1E1E", "size": 12.0}
    bad = [(EXT_OWN, _record(b46=0x21))] * 2  # a text symbol is still not drawn
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: bad)
    assert bl._outlier_marks(b"", (0, 0), "#000000", 2) == ({}, {})  # no mark on a half-known page


def test_the_fence_is_three_iqr_from_the_nearer_quartile() -> None:
    # specimens ``box_fence`` (IQR 4): 20.5 an outlier and 21.5 extreme above Q3 9
    assert not is_extreme(5.0, 9.0, 20.5) and is_extreme(5.0, 9.0, 21.5)
    assert not is_extreme(3.0, 7.0, -8.5) and is_extreme(3.0, 7.0, -9.5)
    assert not is_extreme(5.0, 9.0, 21.0)  # on the fence: not beyond it


def test_the_export_draws_the_extreme_symbol_on_the_values_past_the_fence() -> None:
    import matplotlib.pyplot as plt

    data = np.array([3.0] * 3 + [5.0] * 12 + [7.0] * 10 + [9.0] * 13 + [14.5, 16.0, 20.5, 21.5])
    fig, ax = plt.subplots()
    parts = ax.boxplot([data], positions=[1.0])
    mark: dict[str, Any] = {"shape": "diamond", "size": 5.0, "fill": "#000000", "edge": "#000000"}
    look = {
        "style": "box", "fill": "#669999", "fill_alpha": 1.0, "edge": "#000000", "edge_width": 1.0,
        "median": "#000000", "median_width": 1.0, "whisker": "#000000", "whisker_width": 1.0,
        "whisker_dash": None, "cap": 50.0, "width": 0.6, "outliers": mark,
        "extreme": {**mark, "shape": "triangle", "size": 12.0, "fill": "#dc1e1e"},
        "mean": None, "median_mark": None, "percentiles": [],
    }  # fmt: skip
    apply_box_looks(ax, parts, [look], [data], [box_stats(data)], [1.0])
    drawn: dict[str, list[float]] = {}
    for line in ax.get_lines():
        if line.get_marker() not in ("", "None", None):
            drawn.setdefault(line.get_marker(), []).extend(float(y) for y in line.get_ydata())
    plt.close(fig)
    assert drawn["^"] == [21.5]  # the extreme one, in its own symbol
    assert sorted(drawn["D"]) == [16.0, 20.5]  # the others keep the outlier symbol
