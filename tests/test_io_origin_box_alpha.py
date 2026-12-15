"""The transparency of a box plot's outlier and Extreme symbols (F-1160, F-1161).

Synthetic: the records are the 62-byte type-``0x75`` chunks Origin saved for the specimens
``box_alpha/*`` (stored byte = ``round(255 x percent / 100)``, AutoAlpha bits ``0x08`` outlier and
``0x20`` extreme of the flags word). The specimens' pictures are the oracle for the meaning; the
corpus (realdata, skipped without it) holds no transparent symbol, so its test pins that NO box
page gains an opacity.
"""

from __future__ import annotations

import matplotlib
import numpy as np
import pytest

from quantized.calc.figure_box_look import apply_box_looks
from quantized.calc.statplots import box_stats
from quantized.io.origin_project import opju_box_look as bl
from quantized.io.origin_project import opju_box_outliers as ob
from quantized.io.origin_project.opju_box_alpha import box_alphas

matplotlib.use("Agg")
AUTO, SUB_OWN_A0, BOTH_A0 = 0x303C, 0x3030, 0x3000  # AutoAlpha cleared: outlier / both nodes


def _rec(**poke: int) -> bytes:
    r = bytearray(ob._DEFAULT)
    for at, v in poke.items():
        r[int(at[1:])] = v
    return bytes(r)


def test_the_stored_byte_is_the_percent_of_255() -> None:
    # specimens box_alpha/sub_alpha0_t25..t100 and both_alpha0_t30_t60 (read back from the tree)
    for percent, byte in ((25, 64), (50, 128), (75, 191), (100, 255), (30, 77), (60, 153)):
        assert int(255 * percent / 100 + 0.5) == byte
    sub, ext, ok = box_alphas([(SUB_OWN_A0, _rec(b14=128))])
    assert ok and sub == pytest.approx(0.498, abs=1e-3) and ext == sub


def test_the_transparency_counts_only_while_auto_alpha_is_zero() -> None:
    # sub_t50: AutoAlpha 1 with 128 stored is drawn opaque red
    assert box_alphas([(AUTO, _rec(b14=128, b30=64))]) == (None, None, True)
    # sub_alpha0_t75: 191 stored, AutoAlpha 0
    sub, _, _ = box_alphas([(SUB_OWN_A0, _rec(b14=191))])
    assert sub == pytest.approx(0.251, abs=1e-3)


def test_the_extreme_follows_the_outlier_unless_it_has_its_own_alpha() -> None:
    # sub_alpha0_t50_ext_own_auto_alpha: the extreme (AutoAlpha 1) wears the outlier's 50 %
    sub, ext, _ = box_alphas([(SUB_OWN_A0, _rec(b14=128, b30=0))])
    assert ext == sub
    # both_alpha0_t30_t60: each point its own
    sub, ext, _ = box_alphas([(BOTH_A0, _rec(b14=77, b30=153))])
    assert (sub, ext) == (pytest.approx(0.698, abs=1e-3), pytest.approx(0.4, abs=1e-3))
    # ext_alpha0_t50 (0x300C): only the extreme is translucent
    assert box_alphas([(0x300C, _rec(b30=128))])[0] is None


def test_the_head_alpha_stands_for_every_box_of_a_group() -> None:
    head = (SUB_OWN_A0, _rec(b14=128))
    default = (AUTO, _rec())  # group_head_alpha0_t50: the member states the default
    assert box_alphas([head, default])[2] is True
    other = (SUB_OWN_A0, _rec(b14=64))
    assert box_alphas([head, other]) == (None, None, False)
    assert box_alphas([head, None]) == (None, None, False)
    assert box_alphas([]) == (None, None, False)


def test_a_transparency_no_longer_makes_the_symbol_records_unreadable() -> None:
    rec = _rec(b14=128, b30=153)
    assert ob.automatic_symbol([(0x3014, rec)]) is not None  # flags |= alpha bits: still automatic
    assert ob.record_symbol(0x3030 & ~0x04, rec) is not None  # an own symbol


def test_the_look_carries_the_opacity_and_adds_an_extreme_mark_for_a_differing_alpha(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    both = [(BOTH_A0, _rec(b14=77, b30=153))]
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: both)
    mark, ext = bl._outlier_marks(b"", (0, 0), "#000000", 1)
    assert mark["opacity"] == pytest.approx(0.698, abs=1e-3)
    assert ext["opacity"] == pytest.approx(0.4, abs=1e-3) and ext["shape"] == "circle"
    same = [(SUB_OWN_A0, _rec(b14=128))]  # the extreme follows: no second mark
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: same)
    mark, ext = bl._outlier_marks(b"", (0, 0), "#000000", 1)
    assert mark["opacity"] == pytest.approx(0.498, abs=1e-3) and ext == {}
    opaque = [(AUTO, _rec(b14=128))]
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: opaque)
    mark, ext = bl._outlier_marks(b"", (0, 0), "#000000", 1)
    assert "opacity" not in mark and ext == {}
    odd = [(SUB_OWN_A0, _rec(b14=128)), (SUB_OWN_A0, _rec(b14=64))]
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: odd)
    assert bl._outlier_marks(b"", (0, 0), "#000000", 2) == ({}, {})  # no mark on a half-known page


def test_the_export_draws_the_opacity_of_a_mark() -> None:
    import matplotlib.pyplot as plt

    data = np.array([3.0] * 3 + [5.0] * 12 + [7.0] * 10 + [9.0] * 13 + [14.5, 16.0, 20.5, 21.5])
    fig, ax = plt.subplots()
    parts = ax.boxplot([data], positions=[1.0])
    mark = {"shape": "circle", "size": 12.0, "fill": "#dc1e1e", "edge": "#dc1e1e", "opacity": 0.5}
    look = {
        "style": "box", "fill": "#669999", "fill_alpha": 1.0, "edge": "#000000", "edge_width": 1.0,
        "median": "#000000", "median_width": 1.0, "whisker": "#000000", "whisker_width": 1.0,
        "whisker_dash": None, "cap": 50.0, "width": 0.6, "outliers": mark,
        "extreme": {**mark, "opacity": 0.25},
        "mean": None, "median_mark": None, "percentiles": [],
    }  # fmt: skip
    apply_box_looks(ax, parts, [look], [data], [box_stats(data)], [1.0])
    alphas = {
        float(y): line.get_alpha()
        for line in ax.get_lines()
        if line.get_marker() == "o"
        for y in line.get_ydata()
    }
    plt.close(fig)
    assert alphas[16.0] == 0.5 and alphas[20.5] == 0.5 and alphas[21.5] == 0.25


def test_wire_mark_carries_an_opacity_through_the_route() -> None:
    from quantized.routes.export_statplots_box import MarkFields

    assert MarkFields(shape="circle", size=5.0, edge="#000000", opacity=0.5).opacity == 0.5
    assert MarkFields(shape="circle", size=5.0, edge="#000000").opacity is None
    with pytest.raises(ValueError):
        MarkFields(shape="circle", size=5.0, edge="#000000", opacity=1.5)


def test_a_page_without_outliers_and_a_non_default_alpha_keeps_the_old_reading(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Significance_boxplot: outlier AutoAlpha 0, transparency 0, Extreme AutoAlpha 1 with 255
    # stored, outliers unchecked in Origin: the app draws its own dots there, so no symbol is read
    sig = [(0x3034, _rec(b30=255))] * 2
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: sig)
    assert bl._outlier_marks(b"", (0, 0), "#808080", 2, False) == ({}, {})
    mark, _ = bl._outlier_marks(b"", (0, 0), "#808080", 2, True)  # outliers shown: read, opaque
    assert mark == {"shape": "diamond", "edge": "#808080", "fill": "#808080", "size": 5.0}
    plain = [(AUTO, _rec())] * 2  # the default alpha state is read either way (as before F-1160)
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: plain)
    assert bl._outlier_marks(b"", (0, 0), "#808080", 2, False)[0]["shape"] == "diamond"
