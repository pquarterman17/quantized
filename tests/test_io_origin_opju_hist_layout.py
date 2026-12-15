"""Side by side against overlaid for a grouped multi-column histogram (ledger F-1130).

The layout is the PAGE record's byte 177 bit 0x80 (clear: clustered, set: overlaid) of a layer whose
plots form a group; an ungrouped layer is overlaid. Synthetic pages lock the rule; the realdata
anchor reads SOP_meas, whose Graph7 / 8 / 16 are side by side and Graph9 overlaid in Origin's own
exports (and the specimens of ``tools/plot_corpus/hist_page_bit_w61.py``: 9 of 9 projects follow
the rule).
"""

from __future__ import annotations

import struct
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project import opju_hist_page_bins as bins_mod
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_hist_layout import page_hist_layout
from quantized.io.origin_project.opju_hist_page_bins import apply_page_hist_bins
from quantized.io.origin_project.opju_layer_hist_bins import _COUNT, _HEAD, _RECORD
from quantized.io.origin_project.opju_stat_plots import (
    HISTOGRAM_OF_SEVERAL_COLUMNS,
    apply_stat_kinds,
)
from test_io_origin_opju_numeric_columns import _MAGIC, _graph_page


def _packed(obj: bytes) -> bytes:
    """``obj`` as one packed object of literal tokens (``80 <clen> {<n> <n bytes>}``)."""
    body = b"".join(
        bytes((len(obj[i : i + 100]),)) + obj[i : i + 100] for i in range(0, len(obj), 100)
    )
    n = len(body)
    return bytes((0x80, n)) + body if n < 0x80 else bytes((0x80, 0x80 | (n & 0x7F), n >> 7)) + body


def _page_record(name: str, overlay: bool) -> bytes:
    rec = bytearray(199)
    rec[2 : 2 + len(name)] = name.encode()
    rec[177] = 0x80 if overlay else 0x00
    return _packed(bytes(rec))


def _plot(role: int) -> bytes:
    rec = bytearray(519)
    rec[76] = 0xDB
    rec[6] = role
    return _packed(bytes(rec))


def _page(name: str, template: str, roles: list[int], overlay: bool) -> bytes:
    return (
        _MAGIC
        + _graph_page(name, template)
        + _page_record(name, overlay)
        + b"".join(_plot(r) for r in roles)
    )


def _figs(n: int, **extra: Any) -> list[dict[str, Any]]:
    curves = [{"book": "Bk", "x": "", "y": "BCDEF"[i], "plotType": "histogram"} for i in range(n)]
    return [{"name": "G1", "curves": curves, **extra}]


GROUP = [0x21, 0x11, 0x11]
FREE = [0x01, 0x01, 0x01]


@pytest.mark.parametrize("template", ["HistStack", "Hist"])
def test_a_grouped_layer_with_the_overlay_bit_clear_is_side_by_side(template: str) -> None:
    b = _page("G1", template, GROUP, overlay=False)
    assert page_hist_layout(b, "G1", 3) == "side"
    (out,) = apply_stat_kinds(_figs(3), b)
    assert out["hist_side"] is True and len(out["curves"]) == 3 and "hist_stacked" not in out


@pytest.mark.parametrize("template", ["HistStack", "Hist"])
def test_the_overlay_bit_or_no_group_draws_overlaid(template: str) -> None:
    for roles, overlay in ((GROUP, True), (FREE, False), (FREE, True)):
        b = _page("G1", template, roles, overlay)
        assert page_hist_layout(b, "G1", 3) == "overlaid"
        (out,) = apply_stat_kinds(_figs(3), b)
        assert "hist_side" not in out and "hist_stacked" not in out
        assert [c["plotType"] for c in out["curves"]] == ["histogram"] * 3


def test_the_stack_bit_wins_over_the_page_layout() -> None:
    b = _page("G1", "HistStack", GROUP, overlay=False)
    (out,) = apply_stat_kinds(_figs(3, layer_stacked=True), b)
    assert out["hist_stacked"] is True and "hist_side" not in out


@pytest.mark.parametrize(
    "roles", [GROUP[:2], [0x21, 0x21, 0x11], [0x11, 0x21, 0x11], [0x21, 0x01, 0x11]]
)
def test_records_that_are_not_exactly_the_layer_claim_nothing(roles: list[int]) -> None:
    """Fewer plot records than curves, two heads, a head not first, or a mixed group: ``None``;
    a ``HistStack`` page then stays left out as before, a plain ``Hist`` one draws overlaid."""
    b = _page("G1", "HistStack", roles, overlay=False)
    assert page_hist_layout(b, "G1", 3) is None
    (out,) = apply_stat_kinds(_figs(3), b)
    assert out["curves"] == []
    assert {n["reason"] for n in out["curve_sheet_omitted"]} == {HISTOGRAM_OF_SEVERAL_COLUMNS}
    (plain,) = apply_stat_kinds(_figs(3), _page("G1", "Hist", roles, overlay=False))
    assert len(plain["curves"]) == 3 and "hist_side" not in plain


def test_no_page_record_or_one_column_claims_nothing() -> None:
    assert page_hist_layout(_MAGIC + _graph_page("G1", "HistStack"), "G1", 3) is None
    assert page_hist_layout(_page("G1", "HistStack", GROUP, False), "G1", 1) is None
    assert page_hist_layout(_page("G1", "HistStack", GROUP, False), "Other", 3) is None


def _bin_page(*triples: tuple[float, float, float]) -> bytes:
    """One node-block head (DataHeight count) then one bin record per triple (F-805)."""
    return _HEAD + _COUNT + b"".join(_RECORD + struct.pack("<3d", *tr) for tr in triples)


def _bin_fig(n: int) -> dict[str, Any]:
    figs = _figs(n)[0]
    figs["curves"] = [{**c, "book": "Bk", "y": "BCDEF"[i]} for i, c in enumerate(figs["curves"])]
    return {**figs, bins_mod.HISTOGRAM_BINS_NOT_DECODED: "histogram"}


@pytest.fixture
def _one_page(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(bins_mod, "page_span", lambda b, name: (0, len(b)))
    monkeypatch.setattr(bins_mod, "_column", lambda books, book, y: np.array([1.0, 2.5, 7.0]))


@pytest.mark.usefixtures("_one_page")
def test_several_columns_share_the_layers_one_triple() -> None:
    """F-1132: one record per curve, one triple, one head: ``hist_bins`` rides the figure and the
    stage's own bins are no longer claimed."""
    b = _bin_page((0.0, 10.0, 2.0), (0.0, 10.0, 2.0), (0.0, 10.0, 2.0))
    (out,) = apply_page_hist_bins([_bin_fig(3)], b, [])
    assert out["hist_bins"] == {"begin": 0.0, "end": 10.0, "width": 2.0}
    assert bins_mod.HISTOGRAM_BINS_NOT_DECODED not in out


@pytest.mark.usefixtures("_one_page")
@pytest.mark.parametrize(
    "triples",
    [
        [(0.0, 10.0, 2.0)] * 2,  # fewer records than curves
        [(0.0, 10.0, 2.0), (0.0, 10.0, 2.0), (0.0, 20.0, 2.0)],  # two triples
    ],
)
def test_several_columns_with_unmatched_records_keep_the_stages_bins(
    triples: list[tuple[float, float, float]],
) -> None:
    fig = _bin_fig(3)
    assert apply_page_hist_bins([fig], _bin_page(*triples), []) == [fig]


@pytest.mark.usefixtures("_one_page")
def test_a_column_outside_the_bins_keeps_the_stages_bins(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(bins_mod, "_column", lambda books, book, y: np.array([1.0, 12.0]))
    fig = _bin_fig(2)
    assert apply_page_hist_bins([fig], _bin_page(*[(0.0, 10.0, 2.0)] * 2), []) == [fig]


@pytest.mark.realdata
def test_realdata_sop_meas_pages_open_with_origins_layout(corpus_dir: Path) -> None:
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
    # Origin's bins (COM read-back of the layer's Histogram node, F-1132; last bin full width)
    edges = {"Graph7": (80.0, 10.0), "Graph8": (90.0, 20.0), "Graph16": (90.0, 20.0)}
    for name in ("Graph7", "Graph8", "Graph16"):  # side by side in Origin's own exports
        assert by[name].get("hist_side") is True and not by[name].get("hist_stacked")
        assert {c["plotType"] for c in by[name]["curves"]} == {"histogram"}
        end, width = edges[name]
        assert by[name]["hist_bins"] == {"begin": -30.0, "end": end, "width": width}
    # Graph9 has no plot group: overlaid, the same picture as Graph7 with the group removed
    assert not by["Graph9"].get("hist_side") and not by["Graph9"].get("hist_stacked")
    assert len(by["Graph9"]["curves"]) == 6
    assert by["Graph21"].get("hist_stacked") is True and not by["Graph21"].get("hist_side")
