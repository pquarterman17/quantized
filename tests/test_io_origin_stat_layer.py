"""A violin layer on a multi-layer page (F-560 to F-563, ``opju_stat_layer``)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import opju_stat_plots
from quantized.io.origin_project.fidelity import _left_out_codes, _omitted_reasons
from quantized.io.origin_project.opju_stat_layer import (
    VIOLIN_SUBOBJECTS,
    page_is_all_violin,
    plot_subobject_counts,
)
from quantized.io.origin_project.opju_stat_plots import STAT_LAYER_IN_PANELS, apply_stat_kinds
from test_io_origin_opju_stat_plots import _figures

RAW = b"\x00" * 64


def _page() -> list[dict[str, Any]]:
    box = lambda y: {"book": "Bk", "x": "", "y": y, "plotType": "box"}  # noqa: E731
    return [
        {"name": "G", "layer": 1, "curves": []},
        {"name": "G", "layer": 2, "curves": [box("B")]},
        {"name": "G", "layer": 3, "curves": [box("C")]},
    ]


def test_violin_layers_get_a_panel_and_keep_their_omission(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[int] = []

    def fake(b: bytes, name: str, n: int) -> bool:
        seen.append(n)
        return True

    monkeypatch.setattr(opju_stat_plots, "page_is_all_violin", fake)
    out = apply_stat_kinds(_page(), RAW)
    assert seen == [2]  # asked once for the page, with its row-less box curves
    assert out[1]["stat_layer"] == {"kind": "violin", "book": "Bk", "ys": ["B"]}
    assert out[2]["stat_layer"]["ys"] == ["C"]
    for f in out[1:]:  # an older reader still sees the layer left out
        assert f["curves"] == [] and f["curve_sheet_omitted"][0]["reason"] == STAT_LAYER_IN_PANELS
        assert _left_out_codes(_omitted_reasons(f)) == []  # and the fidelity report counts no loss
    assert "stat_layer" not in out[0]


def test_no_proof_no_panel(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(opju_stat_plots, "page_is_all_violin", lambda *a: False)
    out = apply_stat_kinds(_page(), RAW)
    assert all("stat_layer" not in f for f in out)
    assert _left_out_codes(_omitted_reasons(out[1])) == ["curves_left_out"]


def test_unreadable_bytes_prove_nothing() -> None:
    assert plot_subobject_counts(RAW) == []
    assert page_is_all_violin(RAW, "G", 2) is False
    assert page_is_all_violin(RAW, "G", 0) is False


@pytest.mark.realdata
def test_realdata_the_violin_layers_of_soil_deep_and_no_box_page() -> None:
    root = origin_corpus_dir() / "public"
    soil = root / "2021555811-hub_UAV-Soil-Moisture-Systematic-Review/origin/soil deep.opju"
    if not soil.is_file():
        pytest.skip("soil deep not present")
    figs = _figures(soil)
    drawn = [(f["name"], f["layer"]) for f in figs if f.get("stat_layer")]
    assert len(drawn) == 28 and len({n for n, _ in drawn}) == 14
    assert all(f["stat_layer"]["kind"] == "violin" for f in figs if f.get("stat_layer"))
    # the single-layer violin pages carry the same sub-object count (the signal's positive control)
    raw = soil.read_bytes()
    assert page_is_all_violin(raw, "Graph2", 1) and page_is_all_violin(raw, "Graph1", 3)
    assert VIOLIN_SUBOBJECTS == 10


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("rel", "page", "curves"),
    [
        (
            "public/he-xiaolin_Online-perceived-risk-study/Fig4_ExtFig9/OverallError.opju",
            "Graph6",
            3,
        ),
        (
            "public/joyrajbanshi91_India-Land-Use/figure_code/supplementary/"
            "Supplemetary_Fig_6/Boxplot_vegC.opju",
            "Graph1",
            5,
        ),
    ],
)
def test_realdata_a_box_page_is_never_a_violin(rel: str, page: str, curves: int) -> None:
    path: Path = origin_corpus_dir() / rel
    if not path.is_file():
        pytest.skip("not present")
    assert page_is_all_violin(path.read_bytes(), page, curves) is False
