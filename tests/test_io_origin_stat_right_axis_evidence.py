"""Which plots of a stat layer sit on the RIGHT-hand Y axis: read, proven, and drawn (F-965, F-967).

Origin's saved picture of ``ZPL_16violins`` draws four violins (NV) on a left axis of 0.01 to 0.07
and eleven (SiV / GeV / SnV) on a right axis of -0.1 to 0.9. The assignment is one bit of each
plot's own record (``opju_stat_right_y``): the COM recipe of ``tools/plot_corpus/
stat_right_y_oracle.py`` toggled it plot by plot on a violin and a box page and the read-back
(``DataPlot::GetAttachedAxis``) followed; a read-back of all 77 box-family pages of the corpus
agreed on 76 (the 77th has a record without the anchor) and found right-hand plots only here.

The figure says which columns sit on the right (``stat_right_y``). Since F-967 the Stat Stage has
a right Y, so a layer whose plots on the right AND right range (F-970) are both read is drawn
(F-976); one with the plots read and no range, or a second-axis title with no readable split, is
still refused under ``stat_layer_second_y_axis``. Synthetic records for the shape (CI);
``realdata`` anchors for the corpus; the specimens are local (``QZ_ORIGIN_SPECIMENS_W35`` or
``~/origin_specimens_w35``) and skip without.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import (
    drop_empty_library_books,
    opju_stat_plots,
    opju_stat_right_y,
    read_origin_project_all,
)
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_plots import STAT_SECOND_Y_AXIS, apply_stat_kinds
from quantized.io.origin_project.opju_stat_right_y import (
    RIGHT_BIT,
    page_right_flags,
    plot_records,
    right_plot_columns,
)
from test_io_origin_opju_numeric_columns import _MAGIC
from test_io_origin_opju_template_offset import _box, _page_at_name_start

_ZPL = origin_corpus_dir() / (
    "public/howgoods_Diamond-color-centers-python-code/Origin/ZPL_violin.opju"
)
_PAGE = "ZPL_16violins"
_BYTE = 379  # of the 2,287-byte expanded plot record: 0 on four plots, 0x10 on eleven
_ANCHOR = bytes.fromhex("9a99993e00000000")
real = pytest.mark.realdata


# ---- synthetic records: the shape, in CI --------------------------------------------------------


def _record(flag: int | None, pad: int) -> bytes:
    """One plot record as the file stores it: ``0a <clen> <literal tokens>`` of a chain that begins
    ``3d 46 51``, ``pad`` filler bytes, the 0.3 float and (when ``flag`` is not None) the flag byte
    18 bytes after the float's first byte."""
    head = b"".join(bytes([t, 0x11, 0x11, 0x11]) for t in (0x3D, 0x46, 0x51))
    body = head + b"\x01" * pad
    if flag is not None:
        body += _ANCHOR + b"\x02" * 10 + bytes([flag]) + b"\x03" * 7
    tokens = b""
    for i in range(0, len(body), 100):
        chunk = body[i : i + 100]
        tokens += bytes([len(chunk)]) + chunk
    n = len(tokens)
    varint = bytes([n]) if n < 128 else bytes([0x80 | (n & 0x7F), n >> 7])
    return b"\x0a" + varint + tokens


def _region(*records: bytes) -> bytes:
    return b"\x00\x00" + b"\x00".join(records) + b"\x00\x00"


@pytest.fixture
def whole_file_page(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(opju_stat_right_y, "page_span", lambda b, name: (0, len(b)))


def test_records_expand_and_the_flag_is_read_relative_to_the_float(
    whole_file_page: None,
) -> None:
    # three records whose float sits at different offsets: a fixed offset would misread two of them
    b = _region(_record(0x00, 150), _record(0x10, 230), _record(0x00, 40))
    assert [len(r) > 0 for r in plot_records(b)] == [True] * 3
    assert page_right_flags(b, "G", 3) == [False, True, False]


def test_only_bit_0x10_is_the_axis_other_bits_are_not(whole_file_page: None) -> None:
    # 0x40 is what ``SOP_meas`` holds on every box plot (read back: left); 0x50 has the axis bit too
    assert RIGHT_BIT == 0x10
    b = _region(_record(0x40, 10), _record(0x50, 10), _record(0xEF, 10), _record(0x13, 10))
    assert page_right_flags(b, "G", 4) == [False, True, False, True]


def test_a_page_that_does_not_map_one_to_one_or_lacks_the_anchor_reads_nothing(
    whole_file_page: None,
) -> None:
    two = _region(_record(0x10, 10), _record(0x00, 10))
    assert page_right_flags(two, "G", 3) is None  # more curves than records
    assert page_right_flags(two, "G", 1) is None  # fewer
    assert page_right_flags(two, "G", 0) is None
    no_anchor = _region(_record(0x10, 10), _record(None, 10))
    assert page_right_flags(no_anchor, "G", 2) is None  # one unreadable record spoils the page
    assert page_right_flags(b"\x00" * 64, "G", 1) is None


def test_right_plot_columns_names_the_columns_and_only_for_the_box_family(
    whole_file_page: None,
) -> None:
    b = _region(_record(0x00, 10), _record(0x10, 10), _record(0x10, 10))
    curves = [_box("B"), _box("C"), _box("D")]
    assert right_plot_columns(b, "G", "violin", curves) == {"left": ["B"], "right": ["C", "D"]}
    assert right_plot_columns(b, "G", "histogram", curves) is None  # another layout
    assert right_plot_columns(b, "", "box", curves) is None
    all_left = _region(_record(0, 10), _record(0, 10), _record(0, 10))
    assert right_plot_columns(all_left, "G", "box", curves) is None


def test_a_layer_with_plots_on_the_right_but_no_title_is_refused_and_says_which(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    b = _MAGIC + _page_at_name_start("Fig", "ViolinDat")
    fig = {"name": "Fig", "curves": [_box("B"), _box("C")]}
    monkeypatch.setattr(opju_stat_plots, "right_plot_columns", lambda *a: None)
    (kept,) = apply_stat_kinds([fig], b)
    assert [c["plotType"] for c in kept["curves"]] == ["violin", "violin"]
    assert "stat_right_y" not in kept
    monkeypatch.setattr(
        opju_stat_plots, "right_plot_columns", lambda *a: {"left": ["B"], "right": ["C"]}
    )
    monkeypatch.setattr(opju_stat_plots, "layer_right_ranges", lambda *a: None)
    (out,) = apply_stat_kinds([fig], b)  # plots on the right, no right range read: refused
    assert out["curves"] == []
    assert {n["reason"] for n in out["curve_sheet_omitted"]} == {STAT_SECOND_Y_AXIS}
    assert out["stat_right_y"] == {"left": ["B"], "right": ["C"]}
    assert "stat_right_y_range" not in out
    # both read (F-976): lifted, the curves are the violins they are, the two facts on the figure
    span = {"from": -0.1, "to": 0.9, "step": 0.1}
    monkeypatch.setattr(opju_stat_plots, "layer_right_ranges", lambda *a: [span])
    (lifted,) = apply_stat_kinds([fig], b)
    assert [c["plotType"] for c in lifted["curves"]] == ["violin", "violin"]
    assert lifted["stat_right_y"] == {"left": ["B"], "right": ["C"]}
    assert lifted["stat_right_y_range"] == span and not lifted.get("curve_sheet_omitted")
    # a title on a layer with no readable plot split stays refused, whatever the range
    monkeypatch.setattr(opju_stat_plots, "right_plot_columns", lambda *a: None)
    (still,) = apply_stat_kinds([{**fig, "y2_title": "Right"}], b)
    assert still["curves"] == [] and "stat_right_y" not in still
    monkeypatch.setattr(opju_stat_plots, "layer_right_ranges", lambda *a: None)
    # a title with no readable plot split stays refused, as before F-965, and says nothing more
    monkeypatch.setattr(opju_stat_plots, "right_plot_columns", lambda *a: None)
    (titled,) = apply_stat_kinds([{**fig, "y2_title": "Right"}], b)
    assert titled["curves"] == [] and "stat_right_y" not in titled


# ---- the corpus ---------------------------------------------------------------------------------


@real
def test_the_data_and_the_plot_bit_split_the_plots_four_left_eleven_right() -> None:
    if not has_project(_ZPL):
        pytest.skip("ZPL_violin not in the local corpus")
    raw = _ZPL.read_bytes()
    span = page_span(raw, _PAGE)
    assert span is not None
    recs = plot_records(raw[span[0] : span[1]])
    assert [len(r) for r in recs] == [2287] * 15
    assert [r[_BYTE] for r in recs] == [0] * 4 + [0x10] * 11  # at this layout the offset is 379
    assert page_right_flags(raw, _PAGE, 15) == [False] * 4 + [True] * 11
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
def test_the_page_is_drawn_with_its_right_hand_columns_and_range() -> None:
    if not has_project(_ZPL):
        pytest.skip("ZPL_violin not in the local corpus")
    raw = _ZPL.read_bytes()
    prim, books = read_origin_project_all(_ZPL, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    fig = next(f for f in figs if f.get("name") == _PAGE)
    # F-967: plots on the right AND the right range both read, so the Stat Stage draws the page
    assert [c["plotType"] for c in fig["curves"]] == ["violin"] * 15
    assert not fig.get("curve_sheet_omitted")
    letters = "ABCDEFGHIJKLMNO"
    assert fig["stat_right_y"] == {"left": list(letters[:4]), "right": list(letters[4:])}
    assert fig["stat_right_y_range"] == {"from": -0.1, "to": 0.9, "step": pytest.approx(0.1)}
    assert fig["y2_title"] == "SiV-GeV-SnV DWF" and (fig["y_from"], fig["y_to"]) == (0.01, 0.07)


@real
def test_the_offset_is_not_the_rule_the_anchor_is() -> None:
    """A fixed offset reads other fields on other layouts: 379 is 0x13 in ``soil deep``'s longer
    record (a byte of another field, bit 0x10 set on a left-hand plot) and 0x40 on ``SOP_meas``;
    read relative to the 0.3 float the same pages are left-hand (Origin's read-back: 0 / 0)."""
    root = origin_corpus_dir() / "public"
    soil = root / "2021555811-hub_UAV-Soil-Moisture-Systematic-Review/origin/soil deep.opju"
    sop = root / "Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    if not (has_project(soil) and has_project(sop)):
        pytest.skip("soil deep / SOP_meas not in the local corpus")
    raw = soil.read_bytes()
    span = page_span(raw, "Graph4")
    assert span is not None
    recs = plot_records(raw[span[0] : span[1]])
    # the old offset reads a wrong "right" here
    assert [(len(r), r[_BYTE]) for r in recs] == [(2295, 0x13)] * 2
    assert page_right_flags(raw, "Graph4", 2) == [False, False]
    raw = sop.read_bytes()
    span = page_span(raw, "Graph77")
    assert span is not None
    assert {r[_BYTE] for r in plot_records(raw[span[0] : span[1]]) if len(r) > _BYTE} >= {64}
    assert page_right_flags(raw, "Graph77", 4) == [False] * 4


@real
@pytest.mark.parametrize(
    ("rel", "page", "plots"),
    [
        ("2021555811-hub_UAV-Soil-Moisture-Systematic-Review/origin/soil deep.opju", "Graph1", 3),
        ("2021555811-hub_UAV-Soil-Moisture-Systematic-Review/origin/soil deep.opju", "Graph2", 1),
    ],
)
def test_other_violin_pages_of_the_corpus_have_no_right_hand_plot(
    rel: str, page: str, plots: int
) -> None:
    path = origin_corpus_dir() / "public" / rel
    if not has_project(path):
        pytest.skip("project not in the local corpus")
    assert page_right_flags(path.read_bytes(), page, plots) == [False] * plots


@real
def test_the_byte_is_not_an_axis_flag_in_general() -> None:
    """The same offset holds 64, 129 and others on the box plots of ``SOP_meas`` (other layouts):
    a single page's split is not a rule (hence the anchor)."""
    sop = origin_corpus_dir() / (
        "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    )
    if not has_project(sop):
        pytest.skip("SOP_meas not in the local corpus")
    raw = sop.read_bytes()
    values = {r[_BYTE] for r in plot_records(raw) if len(r) > _BYTE}
    assert {0, 64, 129} <= values


# ---- the specimens (COM-built, local) -----------------------------------------------------------


def _specimens() -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    folder = root / "stat_right_y"
    if not (folder / "violin_result.json").is_file():
        pytest.skip("stat_right_y specimens are local only")
    return folder


_STATES = (
    "s0_left",
    "s1_p2right",
    "s1b_right_axis_shown",
    "s2_independent",
    "s3_ranges",
    "c1_allleft_range_kept",
    "c2_p1right",
    "c3_p3right",
    "c4_allright",
    "c5_p2right_again",
)


@real
@pytest.mark.parametrize("kind", ["violin", "box"])
def test_specimens_the_bit_follows_origins_read_back_plot_by_plot(kind: str) -> None:
    folder = _specimens()
    result: dict[str, Any] = json.loads((folder / f"{kind}_result.json").read_text("utf-8"))
    base: list[bytes] | None = None
    for state in _STATES:
        raw = (folder / f"{kind}_{state}.opju").read_bytes()
        attached = [bool(p["attached"]) for p in result[state]["plots"]]
        assert page_right_flags(raw, "Graph1", 3) == attached, state
        span = page_span(raw, "Graph1")
        assert span is not None
        recs = plot_records(raw[span[0] : span[1]])
        if base is None:
            base = recs
            continue
        # the flag byte is the one byte of the plot's leading fields that moves with the assignment
        # (per-plot id counters further on change between any two saves, assigned or not)
        for r0, r, on in zip(base, recs, attached, strict=True):
            assert len(r0) == len(r)
            at = r.find(_ANCHOR) + 18
            assert r0[at] == 0x00 and r[at] == (0x10 if on else 0x00), state
            moved = [i for i in range(len(r)) if r0[i] != r[i] and i < 1100]
            assert moved == ([at] if on else []), (state, moved)


@real
def test_specimens_the_right_axis_is_drawn_against_its_own_range() -> None:
    """Negative controls for the stage: every state's read-back is the layer's own (``layer.y2`` is
    the right range once the axis is independent), and the controls restore the left."""
    folder = _specimens()
    result = json.loads((folder / "violin_result.json").read_text("utf-8"))
    s3 = result["s3_ranges"]
    assert s3["axes"]["IndividualRescale"] == "1"
    assert s3["labtalk"]["layer.y2.from"] == 0.2 and s3["labtalk"]["layer.y2.to"] == 0.7
    assert s3["labtalk"]["layer.y.from"] == 0.0 and s3["labtalk"]["layer.y.to"] == 0.06
    assert result["s1_p2right"]["axes"]["IndividualRescale"] == "0"  # no own range yet
    c1 = result["c1_allleft_range_kept"]  # every plot back on the left: the range stays stored
    assert [p["attached"] for p in c1["plots"]] == [0, 0, 0]
    assert c1["axes"]["Scale2/From"] == s3["axes"]["Scale2/From"]
