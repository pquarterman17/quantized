"""A stat layer's right-hand Y (ZPL_16violins): the evidence is booked, the page stays out (F-960).

Origin's saved picture of ``ZPL_16violins`` draws four violins (NV) on a left axis of 0.01 to
0.07 and eleven (SiV / GeV / SnV) on a right axis of -0.1 to 0.9. The data prove the split for
this page, and one byte of every plot record agrees, but no specimen toggles that byte and the
right axis's range sits in a record nothing reads. Until a COM read-back does, the importer must
keep the layer out (``stat_layer_second_y_axis``): these tests pin the evidence and the refusal.
"""

from __future__ import annotations

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_layer import _CHUNK_MAGIC, _HEAD, _varint
from quantized.io.origin_project.opju_stat_plots import STAT_SECOND_Y_AXIS

_ZPL = origin_corpus_dir() / (
    "public/howgoods_Diamond-color-centers-python-code/Origin/ZPL_violin.opju"
)
_PAGE = "ZPL_16violins"
_BYTE = 379  # of the 2,287-byte expanded plot record: 0 on four plots, 0x10 on eleven
real = pytest.mark.realdata


def _plot_records(raw: bytes, region: tuple[int, int]) -> list[bytes]:
    b = raw[region[0] : region[1]]
    out: list[bytes] = []
    p = 0
    while (p := b.find(b"\x0a", p)) >= 0:
        n, q = _varint(b, p + 1)
        if 20 <= n < 8000 and q + n <= len(b):
            x = rle_expand(b, q, n, 8192)
            if x is not None and tuple(x[m.start()] for m in _CHUNK_MAGIC.finditer(x))[:3] == _HEAD:
                out.append(x)
                p = q + n
                continue
        p += 1
    return out


@real
def test_the_data_and_one_record_byte_split_the_plots_four_left_eleven_right() -> None:
    if not has_project(_ZPL):
        pytest.skip("ZPL_violin not in the local corpus")
    raw = _ZPL.read_bytes()
    span = page_span(raw, _PAGE)
    assert span is not None
    recs = _plot_records(raw, span)
    flags = [r[_BYTE] for r in recs]
    assert [len(r) for r in recs] == [2287] * 15
    assert flags == [0] * 4 + [0x10] * 11
    _, books = read_origin_project_all(_ZPL, raw=raw)
    book = books[0]
    cols = [np.asarray(book.time, dtype=float)] + [
        np.asarray(book.values, dtype=float)[:, i] for i in range(14)
    ]
    for i, col in enumerate(cols):
        col = col[np.isfinite(col)]
        if i < 4:  # the left axis, 0.01 to 0.07, holds the whole of the NV plots
            assert 0.01 <= col.min() and col.max() <= 0.07
        else:  # and none of the others: they lie from 0.47 to 0.75, off that axis
            assert col.min() > 0.07 and -0.1 <= col.min() and col.max() <= 0.9


@real
def test_the_page_stays_out_until_a_read_back_proves_the_assignment() -> None:
    if not has_project(_ZPL):
        pytest.skip("ZPL_violin not in the local corpus")
    raw = _ZPL.read_bytes()
    prim, books = read_origin_project_all(_ZPL, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    fig = next(f for f in figs if f.get("name") == _PAGE)
    assert fig["curves"] == [] and "stat_layer" not in fig
    assert {n["reason"] for n in fig["curve_sheet_omitted"]} == {STAT_SECOND_Y_AXIS}
    assert not [k for k in fig if k.startswith("y2_") and k not in ("y2_title", "text_pt")]


@real
def test_the_byte_is_not_an_axis_flag_in_general() -> None:
    """The same offset holds 64, 129 and others on the box plots of ``SOP_meas`` (other layouts):
    a single page's split is not a rule."""
    sop = origin_corpus_dir() / (
        "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    )
    if not has_project(sop):
        pytest.skip("SOP_meas not in the local corpus")
    raw = sop.read_bytes()
    values = {r[_BYTE] for r in _plot_records(raw, (0, len(raw))) if len(r) > _BYTE}
    assert {0, 64, 129} <= values
