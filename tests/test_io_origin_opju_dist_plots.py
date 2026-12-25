"""Ridgeline, stacked histogram and CDF titles of a ``.opju`` page (F-137 to F-141).

Synthetic bytes pin the shapes; the ``realdata`` anchors read the local
specimens Origin 2026b built (``origin_specimens_w25``) and skip when the
folder is absent. Pareto and lollipop pages stay left out (F-139, F-140).
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import pytest

from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_plot_gates import PLOT_TYPE_OFF
from quantized.io.origin_project.opju_plot_kinds import X_NOT_A_COLUMN, rowless_kind, stat_x_reason
from quantized.io.origin_project.opju_stat_plots import (
    BOX_KIND_NOT_DECODED,
    HISTOGRAM_OF_SEVERAL_COLUMNS,
    apply_stat_kinds,
)
from test_io_origin_opju_numeric_columns import _MAGIC, _graph_page


def _rec(code: int) -> bytes:
    rec = bytearray(PLOT_TYPE_OFF + 8)
    rec[PLOT_TYPE_OFF] = code
    return bytes(rec)


def _curve(y: str, kind: str) -> dict[str, str]:
    return {"book": "Bk", "x": "", "y": y, "plotType": kind}


def test_121_is_a_ridgeline_only_where_the_record_has_no_x() -> None:
    assert rowless_kind(X_NOT_A_COLUMN, _rec(121)) == "ridgeline"
    assert rowless_kind("", _rec(121)) is None  # an X column: not this shape
    # a 121 that is not row-less keeps drawing as before (the 206 / 219 rule is theirs)
    assert stat_x_reason(None, _rec(121)) == ""
    assert stat_x_reason(None, _rec(206)) == "stat_plot_x_not_decoded"


def test_ridgeline_page_keeps_one_ridge_per_column() -> None:
    b = _MAGIC + _graph_page("Graph1", "Ridgeline")
    figs = [{"name": "Graph1", "curves": [_curve(y, "ridgeline") for y in "BCD"]}]
    (out,) = apply_stat_kinds(figs, b)
    assert [(c["y"], c["plotType"], c["x"]) for c in out["curves"]] == [
        ("B", "ridgeline", ""),
        ("C", "ridgeline", ""),
        ("D", "ridgeline", ""),
    ]


@pytest.mark.parametrize("template", ["Line", "MergeGrap", "Box"])
def test_a_121_on_another_template_is_left_out(template: str) -> None:
    b = _MAGIC + _graph_page("Graph1", template)
    figs = [{"name": "Graph1", "curves": [_curve("B", "ridgeline")]}]
    (out,) = apply_stat_kinds(figs, b)
    assert out["curves"] == []
    assert {n["reason"] for n in out["curve_sheet_omitted"]} == {BOX_KIND_NOT_DECODED}
    (bare,) = apply_stat_kinds(figs, _MAGIC)
    assert bare["curves"] == []


def test_stacked_histogram_page_stays_left_out_without_the_layer_bit() -> None:
    """The template names a stacked histogram but does not prove the layout (F-138): without
    the layer's own stack bit (``layer_stacked``) a ``HistStack`` page stays out."""
    two = [{"name": "G1", "curves": [_curve("B", "histogram"), _curve("C", "histogram")]}]
    for template in ("HistStack", "HISTPROB", "Line"):
        (out,) = apply_stat_kinds(two, _MAGIC + _graph_page("G1", template))
        assert out["curves"] == []
        assert {n["reason"] for n in out["curve_sheet_omitted"]} == {HISTOGRAM_OF_SEVERAL_COLUMNS}
    (plain,) = apply_stat_kinds(two, _MAGIC + _graph_page("G1", "Hist"))
    assert {c["plotType"] for c in plain["curves"]} == {"histogram"}
    assert "hist_stacked" not in plain


@pytest.mark.parametrize("template", ["HistStack", "Hist", "HIST"])
def test_a_layer_with_the_stack_bit_draws_a_stacked_histogram(template: str) -> None:
    """F-824: the layer's ``Stack/Offset`` 1 (byte 104 bit 0x20) is what stacks, whatever the
    template says: the figure keeps both columns and carries ``hist_stacked``."""
    two = [
        {
            "name": "G1",
            "layer_stacked": True,
            "curves": [_curve("B", "histogram"), _curve("C", "histogram")],
        }
    ]
    (out,) = apply_stat_kinds(two, _MAGIC + _graph_page("G1", template))
    assert [c["plotType"] for c in out["curves"]] == ["histogram", "histogram"]
    assert out["hist_stacked"] is True and not out.get("curve_sheet_omitted")


@pytest.mark.parametrize("template", ["HISTPROB", "Line"])
def test_the_stack_bit_does_not_open_a_template_it_cannot_read(template: str) -> None:
    """A probability histogram (normalisation not decoded) or a page naming another template
    stays out even when stacked."""
    two = [
        {
            "name": "G1",
            "layer_stacked": True,
            "curves": [_curve("B", "histogram"), _curve("C", "histogram")],
        }
    ]
    (out,) = apply_stat_kinds(two, _MAGIC + _graph_page("G1", template))
    assert out["curves"] == [] and "hist_stacked" not in out


# ── realdata anchors (Origin 2026b COM, wave 25 specimens, local only) ────────


def _specimen(name: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w25")
    path = root / name / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"{name} specimen not present")
    return path


def _graph1(name: str) -> dict[str, Any]:
    path = _specimen(name)
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=primary
    )
    return next(f for f in figs if f.get("name") == "Graph1")


@pytest.mark.realdata
def test_realdata_ridgeline_specimen() -> None:
    """Plot 121 on a ``Ridgeline`` page, B, C, D against no X."""
    fig = _graph1("ridgeline")
    assert [(c["x"], c["y"], c["plotType"]) for c in fig["curves"]] == [
        ("", "B", "ridgeline"),
        ("", "C", "ridgeline"),
        ("", "D", "ridgeline"),
    ]
    assert not fig.get("curve_sheet_omitted")


@pytest.mark.realdata
def test_realdata_ridgeline_is_the_kde_of_the_columns_values() -> None:
    """Read off ``specimen.png``, B's ridge peaks near 0.05, dips near 0.6 to about
    0.3 of the peak and has a second hump near 0.85; scipy's KDE of B's values agrees,
    so the picture is a density of the column's VALUES (what the Stat ridgeline draws)."""
    import numpy as np
    from scipy.stats import gaussian_kde

    path = _specimen("ridgeline")
    primary, _ = read_origin_project_all(path, raw=path.read_bytes())
    b = np.asarray(primary.values[:, 0], dtype=float)
    grid = np.linspace(-0.3, 1.3, 161)
    d = gaussian_kde(b)(grid)
    d = d / d.max()
    assert abs(grid[int(np.argmax(d))] - 0.05) < 0.1
    assert 0.2 < d[int(np.argmin(np.abs(grid - 0.6)))] < 0.4
    sel = (grid > 0.7) & (grid < 1.1)
    assert abs(grid[sel][int(np.argmax(d[sel]))] - 0.85) < 0.1


@pytest.mark.realdata
def test_realdata_stacked_histogram_specimen_and_corpus_pages(corpus_dir: Path) -> None:
    """The specimen (``HistStack``, two columns, ``Stack/Offset`` 1) draws stacked in Origin and
    its layer record carries the stack bit, so it opens stacked. SOP_meas shows why the layout
    is the LAYER's: Graph7 / 8 / 16 (same template, bit clear, drawn side by side in their
    saved previews) open side by side since F-1130 (their page records have the overlay bit clear:
    ``test_io_origin_opju_hist_layout.py``), Graph21 (bit set, stacked in its preview) opens
    stacked (F-824)."""
    fig = _graph1("stacked_histogram")
    assert fig.get("hist_stacked") is True
    assert [c["plotType"] for c in fig["curves"]] == ["histogram", "histogram"]
    rel = "origin/public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    path = corpus_dir / rel
    if not path.is_file():
        pytest.skip("SOP_meas not present")
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=primary
    )
    by = {f.get("name"): f for f in figs}
    for name in ("Graph7", "Graph8", "Graph16"):
        assert not by[name].get("hist_stacked") and by[name].get("hist_side") is True
        assert {c["plotType"] for c in by[name]["curves"]} == {"histogram"}
    assert by["Graph21"].get("hist_stacked") is True
    assert {c["plotType"] for c in by["Graph21"]["curves"]} == {"histogram"}
    # Graph43 / 44 are stacked too and hold a step line over the bars: the page opens as its
    # stacked histograms and the line is named as left out (F-1804; before, the bars were left out)
    for name in ("Graph43", "Graph44"):
        assert by[name].get("hist_stacked") is True
        assert {c["plotType"] for c in by[name]["curves"]} == {"histogram"}
        reasons = [o["reason"] for o in by[name]["curve_sheet_omitted"]]
        assert reasons == ["curve_over_histogram_not_drawn"]


@pytest.mark.realdata
def test_realdata_lollipop_stays_left_out() -> None:
    """Lollipop (a text category X on an axes-exchanged scatter, dots only in Origin's picture)
    has no proven mapping onto the Stat lollipop (F-140, F-183). The Pareto page, left out here
    until F-181, is mapped: ``test_io_origin_opju_pareto.py``."""
    fig = _graph1("lollipop")
    assert fig["curves"] == []
    assert fig["curve_sheet_omitted"]


@pytest.mark.realdata
def test_realdata_cdf_specimen_carries_its_titles() -> None:
    """Origin's picture: x axis "X", y axis "Percent", title "CDF Plot of B"
    (``%(1X,@LC)`` = the X column's Comments, "B" on the specimen's CDF sheet)."""
    fig = _graph1("cdf")
    assert (fig["x_title"], fig["y_title"], fig["plot_title"]) == ("X", "Percent", "CDF Plot of B")


@pytest.mark.realdata
@pytest.mark.parametrize("name", ["half_violin", "paired", "lollipop"])
def test_realdata_other_pages_carry_no_plot_title(name: str) -> None:
    assert "plot_title" not in _graph1(name)
