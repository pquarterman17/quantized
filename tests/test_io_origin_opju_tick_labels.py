"""Axes that show no tick numbers (F-883): byte 38 of the side records (``opju_tick_labels``)."""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_tick_labels import hidden_label_axes

CORPUS = origin_corpus_dir()
SHOWN, SHOWN_2026B = 0x40, 0x80  # older files / Origin 2026b saves


def _triple(rec: bytes, j: int) -> bool:
    return j + 2 < len(rec) and rec[j] == rec[j + 1] == rec[j + 2]


def _pack(rec: bytes) -> bytes:
    """``80 <clen> <tokens>`` for a 519-byte axis record: zero runs, repeats, literals."""
    toks = bytearray()
    i = 0
    while i < len(rec):
        n = 1
        while i + n < len(rec) and rec[i + n] == rec[i] and n < 66:
            n += 1
        if n >= 3:
            toks += bytes((0x80 | (n - 3),)) if rec[i] == 0 else bytes((0xC0 | (n - 3), rec[i]))
            i += n
            continue
        j = i
        while j < len(rec) and j - i < 127 and not _triple(rec, j):
            j += 1
        j = max(j, i + 1)
        toks += bytes((j - i,)) + rec[i:j]
        i = j
    assert len(toks) < 256
    return b"\x80" + bytes((len(toks),)) + bytes(toks)


def _record(flag: int, side: bool) -> bytes:
    rec = bytearray(519)
    rec[0:7] = bytes((0x11, 0, 0, 0, 0, 0, 0x0B))
    if side:
        rec[15:17] = b"\xf7\xff"
        rec[21] = 28
        rec[38] = flag
    return bytes(rec)


def _layer(xb: int, xt: int, yl: int, yr: int, *, sides: bool = True) -> bytes:
    """Twelve axis records: per axis 1200, 1200, side, axis, side, axis."""
    out = b"\x00\x01\x02"
    for first, second in ((xb, xt), (yl, yr)):
        out += _pack(_record(0, False)) * 2
        out += _pack(_record(first, sides)) + _pack(_record(0, False))
        out += _pack(_record(second, sides)) + _pack(_record(0, False))
    return out + b"\x03"


def _hidden(b: bytes) -> list[str]:
    return hidden_label_axes(b, 0, len(b)).get("tick_labels_hidden", [])


def test_an_axis_with_no_flag_on_either_side_is_hidden() -> None:
    assert _hidden(_layer(SHOWN, 0, 0, 0)) == ["y"]  # Raman Graph2's shape: X numbers only
    assert _hidden(_layer(0, 0, SHOWN, 0)) == ["x"]
    assert _hidden(_layer(0, 0, 0, 0)) == ["x", "y"]


def test_both_flag_values_and_the_label_type_bits_read_as_shown() -> None:
    assert _hidden(_layer(SHOWN | 3, SHOWN_2026B, SHOWN, SHOWN_2026B)) == []
    assert _hidden(_layer(0, SHOWN_2026B, SHOWN, 0)) == []  # top side only: still shown
    assert _hidden(_layer(0, 0, 0, SHOWN)) == ["x"]  # numbers on the right only: Y is shown


def test_the_label_type_alone_is_not_the_flag() -> None:
    assert _hidden(_layer(0x0A, 0x03, SHOWN, 0)) == ["x"]


def test_a_layer_that_is_not_the_two_d_shape_reads_nothing() -> None:
    assert _hidden(_layer(0, 0, 0, 0, sides=False)) == []  # no side id: a ghost / other-kind layer
    whole = _layer(0, 0, 0, 0)
    assert _hidden(whole[: len(whole) // 2]) == []  # fewer than twelve records


def _mixed(*, x_sides: bool, y_sides: bool) -> bytes:
    """Twelve records, every flag 0; each axis' side records carry ``f7 ff`` or ``0000``."""
    out = b"\x00\x01\x02"
    for sides in (x_sides, y_sides):
        out += _pack(_record(0, False)) * 2
        out += _pack(_record(0, sides)) + _pack(_record(0, False))
        out += _pack(_record(0, sides)) + _pack(_record(0, False))
    return out + b"\x03"


def test_sides_origin_never_set_read_as_hidden_beside_one_set_side() -> None:
    """XRD Graph2 layer 2 (COM: x and y showLabels 0): x sides ``f7 ff``, y sides ``0000``."""
    assert _hidden(_mixed(x_sides=True, y_sides=False)) == ["x", "y"]
    assert _hidden(_mixed(x_sides=False, y_sides=True)) == ["x", "y"]  # TEP Graph4 layer 2
    assert _hidden(_mixed(x_sides=False, y_sides=False)) == []  # a ghost: no side record at all


@pytest.mark.realdata
def test_raman_graph2_hides_its_y_numbers_and_shows_its_x_numbers() -> None:
    """Origin (COM, 2026-12-07): Graph1 and Graph2, layer 1: x.showLabels 1, y.showLabels 0."""
    path = next(CORPUS.rglob("Raman.opju"), None) if CORPUS.is_dir() else None
    if path is None or not has_project(path):
        pytest.skip("Raman.opju is not in the local corpus")
    layers = {(f["name"], f["layer"]): f for f in extract_figures_opju(path.read_bytes())}
    assert layers[("Graph2", 1)]["tick_labels_hidden"] == ["y"]
    assert layers[("Graph1", 1)]["tick_labels_hidden"] == ["y"]


def test_the_export_draws_no_numbers_on_the_axes_the_page_hides() -> None:
    """The format `lib/originTickLabels.ts` writes (`lines.labels.show` false) reaches matplotlib
    for X, Y and a right-hand Y2: the numbers go, the tick marks stay."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    from quantized.calc.axis_style import apply_axis_style

    fmt = {"mode": "auto", "digits": 2, "lines": {"labels": {"show": False}}}
    fig, ax = plt.subplots()
    ax2 = ax.twinx()
    ax.plot([0, 9], [0, 9])
    apply_axis_style(ax, "x", fmt, side="bottom")
    apply_axis_style(ax, "y", fmt, side="left")
    apply_axis_style(ax2, "y", fmt, side="right")
    fig.canvas.draw()
    assert not ax.xaxis._major_tick_kw["label1On"]
    assert not ax.yaxis._major_tick_kw["label1On"]
    assert not ax2.yaxis._major_tick_kw["label2On"]
    assert ax.xaxis._major_tick_kw.get("tick1On", True)  # the ticks themselves stay
    assert ax.yaxis._major_tick_kw.get("tick1On", True)
    plt.close(fig)
