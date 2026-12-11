"""The `ParetoBin` page shapes against the Pareto fold (F-912, F-913).

Origin 2026b's own ``plot_paretobin`` writes the SAME derived sheet as ``plot_paretoraw`` (text A,
Count B, X edges C, cumulative with a leading 0 D), so the F-181 fold opens it. The MCM pages (an
older, hand-styled layout: sheet A / B / C, the line on the bar centres, axes 0 to 60 and 0 to 110,
a bin merged into "Other" placed last) are NOT that shape and stay left out: the Stat Pareto mode
cannot draw them as Origin does. Local specimens come from
``tools/plot_corpus/paretobin_oracle.py`` (2026-12-11, Origin read-back of every plotted point).
"""

from __future__ import annotations

import copy
import os
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.statplots_pareto import pareto_series
from quantized.datastruct import DataStruct
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_pareto import apply_pareto
from test_io_origin_opju_pareto_page import _page, _sheet, _table

_LABELS = ["a", "b", "c", "d", "e", "f", "Other"]


def test_a_combined_bin_in_its_sorted_place_is_a_pareto_page() -> None:
    """``combine`` merges small bins into "Other" AFTER sorting; when that sum still sorts last
    the sheet is descending and the page is the same Pareto the mode draws (Origin read-back:
    specimen ``combine_unsorted``, bars 31 / 20 / 9 / 7 / 7)."""
    counts = [31.0, 20.0, 9.0, 7.0, 7.0]
    labels = ["beta", "eps", "eta", "alpha", "Other"]
    figs = _page()
    for f in figs:
        f["x_to"] = 5.5
    (fig,) = apply_pareto(figs, [_sheet(labels=labels, counts=counts), _table(counts)])
    assert fig["curves"][0]["plotType"] == "pareto"


def test_a_combined_bin_larger_than_the_one_before_it_is_refused() -> None:
    """NEG: Origin draws "Other" last even when it outweighs its neighbours (specimen
    ``combine3``: 33 24 12 9 6 5 11); the mode sorts descending and would draw it third from the
    end. The sheet is not descending, so the page stays as it was."""
    counts = [33.0, 24.0, 12.0, 9.0, 6.0, 5.0, 11.0]
    figs = _page()
    for f in figs:
        f["x_to"] = 7.5
    before = copy.deepcopy(figs)
    assert pareto_series(_LABELS, counts)["labels"] != _LABELS  # the mode would reorder it
    assert apply_pareto(figs, [_sheet(labels=_LABELS, counts=counts)]) == before


def _legacy_sheet(counts: list[float], labels: list[str]) -> DataStruct:
    """The MCM sheet shape: A text, B Count, C cumulative % WITHOUT a leading 0, X = row index."""
    n = len(labels)
    cum = (100 * np.cumsum(counts) / sum(counts)).tolist()
    return DataStruct.create(
        time=np.arange(n, dtype=float),
        values=np.column_stack([counts, cum]),
        labels=["B", "C"],
        units=["", ""],
        metadata={
            "origin_book": "Raw@2",
            "origin_column_names": ["B", "C"],
            "origin_text_columns": {"A": list(labels)},
        },
    )


def test_the_mcm_sheet_shape_is_refused() -> None:
    """NEG: counts descending and the cumulative column right, but no X edges and no leading 0
    (the line sits on the bar centres in Origin's picture): not the shape the mode draws."""
    counts = [42.0, 27.0, 15.0, 9.0, 4.0]
    labels = ["alpha", "beta", "gamma", "delta", "eps"]
    figs = _page()
    before = copy.deepcopy(figs)
    assert apply_pareto(figs, [_legacy_sheet(counts, labels), _table(counts)]) == before


# ---- realdata anchors ----

_MCM = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


def _specimen(name: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w25")
    path = root / f"paretobin_{name}" / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"paretobin_{name} specimen not present")
    return path


def _figs(path: Path) -> tuple[list[dict[str, Any]], list[Any]]:
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    books = drop_empty_library_books(books)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    return figs, books


@pytest.mark.realdata
@pytest.mark.parametrize("name", ["sorted", "unsorted", "combine_unsorted"])
def test_origins_own_paretobin_page_opens_as_the_pareto_mode(name: str) -> None:
    """Origin 2026b's ``plot_paretobin`` page: bars = Count in the sheet's (descending) order,
    line = ``[0, cumulative %]`` on X edges, both read back from Origin to 1e-12."""
    figs, books = _figs(_specimen(name))
    (fig,) = [f for f in figs if f.get("name") == "Graph1"]
    assert [c["plotType"] for c in fig["curves"]] == ["pareto"]
    assert not fig.get("curve_sheet_omitted")
    sheet = next(b for b in books if b.metadata.get("origin_book") == fig["curves"][0]["book"])
    cells = sheet.metadata["origin_text_columns"]["A"]
    count = sheet.values[: len(cells), 0]
    res = pareto_series(cells, count)
    assert res["labels"] == cells
    np.testing.assert_allclose(sheet.values[:, 1], [0.0, *res["cumulative"]], atol=1e-9)


@pytest.mark.realdata
def test_a_combined_bin_out_of_order_stays_left_out() -> None:
    figs, _books = _figs(_specimen("combine3"))
    (fig,) = [f for f in figs if f.get("name") == "Graph1" and f["layer"] == 1]
    assert fig["curves"] == []
    assert [n["reason"] for n in fig["curve_sheet_omitted"]] == ["x_not_imported"]


@pytest.mark.realdata
@pytest.mark.parametrize(("page", "bins"), [("Graph1B", 11), ("Graph2A", 8)])
def test_realdata_mcm_pages_stay_left_out_with_their_shape_booked(
    corpus_dir: Path, page: str, bins: int
) -> None:
    """F-913: bars equal the Stat mode's (Graph1B) or are NOT in its order (Graph2A: "Other" 8
    after 3), and the sheet has no X edges and no leading 0, so neither page is the mode's."""
    path = corpus_dir / _MCM
    if not path.is_file():
        pytest.skip("MCM project not present")
    figs, books = _figs(path)
    layers = [f for f in figs if f.get("name") == page]
    assert [f["curves"] for f in layers] == [[], []]
    assert {n["reason"] for f in layers for n in f["curve_sheet_omitted"]} == {"x_not_imported"}
    key = layers[0]["curve_sheet_omitted"][0]["recorded"]
    sheet = next(b for b in books if b.metadata.get("origin_book") == key)
    cells = sheet.metadata["origin_text_columns"]["A"]
    assert len(cells) == bins == sheet.values.shape[0]
    assert list(sheet.time) == list(range(bins))  # no X edges 0.5 .. n + 0.5
    count, cum = sheet.values[:, 0], sheet.values[:, 1]
    np.testing.assert_allclose(cum, 100 * np.cumsum(count) / count.sum(), atol=1e-9)
    assert cum[0] == count[0] / count.sum() * 100  # the line starts at the first bar: no leading 0
    in_mode_order = pareto_series(cells, count)["labels"] == cells
    assert in_mode_order == (page == "Graph1B")
    assert layers[1]["y_to"] > 100  # the right axis runs past 100 (the mode's stops at 100)
