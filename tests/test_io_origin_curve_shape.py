"""Where Origin draws a curve and what shape it draws (F-450, F-451; ``curve_style_offset`` and
``curve_style_look.is_spline``). The synthetic tests build the record shape; the ``realdata`` ones
replay the import against Origin's read-back (``tools/plot_corpus/curve_style_oracle.py``, which
now also reads each plot's group offsets) and skip when it is absent.
"""

from __future__ import annotations

import json
import math
import os
import struct
import sys
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_color import style_fields
from quantized.io.origin_project.curve_style_look import is_spline, look_fields
from quantized.io.origin_project.curve_style_offset import offset_fields
from quantized.io.origin_project.fidelity import assess_origin_figures

TOOLS = Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import curve_style_compare as ccmp  # noqa: E402

LINE, SCATTER, LINE_SYMBOL = 0xC8, 0xC9, 0xCA


def record(
    *,
    style: int = LINE,
    connect: int = 1,
    y_offset: float = 0.0,
    scalers: tuple[float, float, float, float] = (1.0, 1.0, 1.0, 1.0),
    length: int = 519,
) -> bytes:
    buf = bytearray(519)
    buf[76] = style
    buf[17] = connect
    for off, val in zip((442, 450, 466, 474), scalers, strict=True):
        struct.pack_into("<d", buf, off, val)
    struct.pack_into("<d", buf, 458, y_offset)
    return bytes(buf[:length])


# ------------------------------------------------------------- Y offset (F-450)


def test_an_aligned_offset_block_gives_the_plots_own_y_offset() -> None:
    assert offset_fields(record(y_offset=560.2891913966785)) == {"yOffset": 560.2891913966785}
    assert offset_fields(record(y_offset=-12.5)) == {"yOffset": -12.5}
    assert offset_fields(record(style=LINE_SYMBOL, y_offset=3.0)) == {"yOffset": 3.0}
    assert offset_fields(record(style=SCATTER, y_offset=3.0)) == {"yOffset": 3.0}


def test_no_offset_is_no_field() -> None:
    assert offset_fields(record()) == {}
    assert offset_fields(record(y_offset=-0.0)) == {}


def test_a_misaligned_or_scaled_block_reads_nothing() -> None:
    """A scaler other than exactly 1 means the block is not where it should be (a different record
    layout holds junk there: 373 records of the corpus) or the plot is scaled: never a guess."""
    for k in range(4):
        scalers = [1.0, 1.0, 1.0, 1.0]
        scalers[k] = 2.0
        assert offset_fields(record(y_offset=5.0, scalers=tuple(scalers))) == {}  # type: ignore[arg-type]
    assert offset_fields(record(y_offset=5.0, scalers=(0.0, 0.0, 0.0, 0.0))) == {}


def test_junk_and_unfitting_records_read_nothing() -> None:
    assert offset_fields(record(y_offset=math.nan)) == {}
    assert offset_fields(record(y_offset=math.inf)) == {}
    assert offset_fields(record(y_offset=1e300)) == {}
    assert offset_fields(record(style=0xE7, y_offset=5.0)) == {}  # not a line / scatter plot
    assert offset_fields(record(y_offset=5.0, length=300)) == {}  # a short record


def test_style_fields_carry_the_offset_and_keep_every_other_key() -> None:
    plain = style_fields(record())
    shifted = style_fields(record(y_offset=1130.4))
    assert shifted.pop("yOffset") == 1130.4
    assert shifted == plain


def test_a_figure_with_an_offset_curve_says_origin_shifts_it() -> None:
    def fig(curves: list[dict[str, object]], y_log: bool) -> dict[str, object]:
        return {"name": "Graph1", "layer": 1, "curves": curves, "y_log": y_log}

    shifted = [{"y": "B", "style": "line", "yOffset": 5.0}]
    plain = [{"y": "B", "style": "line"}, {"y": "D", "style": "line"}]
    # Drawn on a linear Y axis (F-450: no note); the note stays where the app cannot draw it (a log axis).
    for curves, y_log, expect in ((shifted, True, True), (shifted, False, False), (plain, True, False)):
        figures, manifest = assess_origin_figures([fig(curves, y_log)], container="opju")
        codes = [o for f in figures for o in f["fidelity"]["omissions"]]
        assert ("curve_offset_not_drawn" in codes) is expect
        assert ("curve_offset_not_drawn" in manifest["omissions"]) is expect


# ------------------------------------------------------------ smooth line (F-451)


def test_only_connect_nine_is_the_spline() -> None:
    for connect in range(0, 20):
        assert is_spline(record(connect=connect)) is (connect == 9), connect
    assert look_fields(record(connect=9), symbols=False, line=True)["connect"] == "spline"
    assert "connect" not in look_fields(record(connect=8), symbols=False, line=True)
    assert "connect" not in look_fields(record(connect=9), symbols=False, line=False)


def test_the_spline_is_read_for_a_line_and_a_line_symbol_plot_only() -> None:
    assert is_spline(record(style=LINE_SYMBOL, connect=9))
    assert not is_spline(record(style=SCATTER, connect=9))
    assert not is_spline(record(style=0xE7, connect=9))
    assert not is_spline(record(connect=9, length=17))


def test_style_fields_state_the_spline() -> None:
    assert style_fields(record(connect=9))["connect"] == "spline"
    assert "connect" not in style_fields(record(connect=11))  # a step line is not a spline
    assert "connect" not in style_fields(record(connect=1))


# ------------------------------------------------------------------ real data


def _oracle() -> dict[str, object] | None:
    folder = os.environ.get("QZ_ORIGIN_SPECIMENS_W35")
    base = Path(folder) if folder else Path.home() / "origin_specimens_w35"
    path = base / "curve_style_oracle" / "curve_style.json"
    if not (base.is_dir() and path.is_file()):
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    return data if isinstance(data, dict) else None


def _has_new_fields(row: dict[str, object]) -> bool:
    """A file whose read-back holds a non-zero offset list entry or a connect 9 plot."""
    for pg in row["pages"]:  # type: ignore[attr-defined]
        for ly in pg["layers"]:
            for p in ly["plots"]:
                lst = ccmp.offset_list(p)
                if p.get("get_connect") == ccmp.SPLINE_BYTE or (lst and any(lst)):
                    return True
    return False


@pytest.mark.realdata
def test_realdata_offsets_and_splines_equal_the_read_back() -> None:
    """Every file that has a shifted plot or a connect 9 one: no decoded ``yOffset`` or ``connect``
    differs from Origin's read-back, and some of each were compared and equal."""
    data = _oracle()
    corpus = origin_corpus_dir()
    if data is None or corpus is None or data.get("_meta", {}).get("complete") is not True:  # type: ignore[attr-defined]
        pytest.skip("curve_style oracle with group offsets, or the Origin corpus, absent")
    different: list[str] = []
    equal_offset = equal_spline = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or not rel.endswith(".opju"):  # type: ignore[attr-defined]
            continue
        if not (corpus / rel).is_file() or not _has_new_fields(row):  # type: ignore[arg-type]
            continue
        counts, cases, _ = ccmp.compare_file(row, ccmp.decode_file(corpus / rel))  # type: ignore[arg-type]
        for field in ("y_offset", "connect"):
            if counts[(field, "different")]:
                different.append(f"{rel}: {field} x{counts[(field, 'different')]}")
        equal_offset += sum(
            1 for c in cases if c["y_offset"] == "equal" and c["oracle"]["y_offset"]
        )
        equal_spline += sum(
            1 for c in cases if c["oracle"]["connect"] == "spline" and c["connect"] == "equal"
        )
    assert not different, different
    assert equal_offset > 0 and equal_spline > 0, (equal_offset, equal_spline)
