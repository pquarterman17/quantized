"""A histogram layer that also holds Origin's cumulative-percent step line (F-305,
``io/origin_project/opju_hist_mixed.py``): the bars draw from the proven bins, the line is left out
with its reason, and only when the line is PROVEN to be the cumulative percent of the pooled
columns.

CI part: synthetic books with a NEG for every refusal. Realdata part: ``SOP_meas``
``fig_CCCVerror``, every expectation recomputed with numpy at run time.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from _per_test_rng import per_test_rng
from origin_corpus import has_project, origin_corpus_dir
from quantized.calc.hist_bins import hist_counts, hist_edges, hist_spec
from quantized.io.origin_project import opju_hist_mixed as hist_mixed
from quantized.io.origin_project.opju_hist_mixed import (
    HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN,
    split_mixed_layer,
)

BINS = {
    "begin": -30.0,
    "end": 80.0,
    "width": 20.0,
    "closed": "left",
    "lastBin": "full",
    "norm": "count",
}
EDGES = hist_edges(hist_spec(BINS))
CENTRES = (EDGES[:-1] + EDGES[1:]) / 2
RNG = per_test_rng(7)
COL_N = RNG.uniform(-25, 60, 30)
COL_O = RNG.uniform(-25, 75, 20)


def _book(name: str, columns: dict[str, np.ndarray], x: str | None = None) -> Any:
    n = max(len(c) for c in columns.values())
    names = [k for k in columns if k != x]  # the X column is the book's ``.time``, as imported
    values = np.full((n, len(names)), np.nan)
    for j, k in enumerate(names):
        values[: len(columns[k]), j] = columns[k]
    meta = {"origin_book": name, "origin_column_names": names, "x_column_name": x or ""}
    time = np.asarray(columns[x], dtype=float) if x else np.arange(n, dtype=float)
    return SimpleNamespace(metadata=meta, values=values, time=time)


def _cumulative(columns: list[np.ndarray]) -> np.ndarray:
    _, counts = hist_counts(np.concatenate(columns), hist_spec(BINS))
    return 100.0 * np.cumsum(counts) / counts.sum()


def _layer(
    y: np.ndarray, x: np.ndarray = CENTRES, sheet: str = "H@4"
) -> tuple[Any, list[Any], list[dict[str, Any]]]:
    sheet_book = _book(sheet, {"A": x, "D": y}, x="A")
    data = _book("H", {"N": COL_N, "O": COL_O})
    curves = [
        {"book": "H", "x": "", "y": "N", "plotType": "histogram"},
        {"book": "H", "x": "", "y": "O", "plotType": "histogram"},
        {"book": sheet, "x": "A", "y": "D", "plotType": "step_pre"},
    ]
    return (
        [data, sheet_book],
        curves,
        [{"layer": 7, "legend_labels": ["a", "b", "c"], "curves": curves}],
    )


def _split(books: list[Any], curves: list[Any]) -> dict[str, Any] | None:
    return split_mixed_layer(
        {"layer": 7, "legend_labels": ["a", "b", "c"]}, curves, [0, 1], BINS, books
    )


def test_a_proven_cumulative_line_leaves_the_bars_and_a_noted_omission() -> None:
    books, curves, _ = _layer(_cumulative([COL_N, COL_O]))
    out = _split(books, curves)
    assert out is not None
    assert [c["plotType"] for c in out["curves"]] == ["histogram", "histogram"]
    assert all(c["histBins"] == BINS for c in out["curves"])
    (note,) = out["curve_sheet_omitted"]
    assert note["reason"] == HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN
    assert (note["book"], note["x"], note["y"], note["recorded"]) == ("H", "A", "D", "H@4")
    assert out["legend_labels"] == ["a", "b"]  # the line's caption goes with it


def test_a_line_that_is_not_the_cumulative_percent_keeps_the_layer_as_it_was() -> None:
    right = _cumulative([COL_N, COL_O])
    for y in (right + 1.0, _cumulative([COL_N]), right[::-1].copy(), right / 100.0):
        books, curves, _ = _layer(y)
        assert _split(books, curves) is None


def test_a_line_on_other_x_or_another_book_or_no_line_keeps_the_layer() -> None:
    good = _cumulative([COL_N, COL_O])
    books, curves, _ = _layer(good, x=CENTRES + 1.0)
    assert _split(books, curves) is None  # not the bin centres
    books, curves, _ = _layer(good, sheet="Other@4")
    assert _split(books, curves) is None  # a sheet of another book
    books, curves, _ = _layer(good)
    assert (
        split_mixed_layer({"layer": 7}, curves[:2], [0, 1], BINS, books) is None
    )  # no other curve
    assert (
        split_mixed_layer({"layer": 7}, curves, [0, 1], BINS, books[:1]) is None
    )  # no sheet to check
    assert split_mixed_layer({"layer": 7}, curves, [0, 1], {**BINS, "width": 0.0}, books) is None


def test_values_outside_the_bins_refuse_the_proof() -> None:
    books, curves, _ = _layer(_cumulative([COL_N, COL_O]))
    books[0].values[0, 0] = 500.0  # a value past the last edge: the counts cannot be recomputed
    assert _split(books, curves) is None


# --- realdata: SOP_meas fig_CCCVerror ------------------------------------------------------


@pytest.mark.realdata
def test_sop_meas_cccverror_mixed_layers_draw_their_bars_and_note_the_line() -> None:
    path = (
        origin_corpus_dir()
        / "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    )
    if not has_project(path):
        pytest.skip("SOP_meas is local-only")
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    raw = path.read_bytes()
    primary, all_books = read_origin_project_all(path, raw=raw)
    books = drop_empty_library_books(all_books)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    by_book = {str(b.metadata.get("origin_book")): b for b in books}
    mixed = [
        f
        for f in figs
        if f.get("name") == "fig_CCCVerror"
        and any(
            o["reason"] == HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN
            for o in f.get("curve_sheet_omitted") or []
        )
    ]
    assert len(mixed) >= 2, "fig_CCCVerror's mixed layers are proven"
    seen = 0
    for f in mixed:
        assert f["curves"] and all(
            c["plotType"] == "histogram" and c.get("histBins") for c in f["curves"]
        )
        seen += len(f["curves"])
        bins = f["curves"][0]["histBins"]
        spec = hist_spec(bins)
        pooled = []
        for c in f["curves"]:
            book = by_book[c["book"]]
            names = list(book.metadata["origin_column_names"])
            col = np.asarray(book.values[:, names.index(c["y"])], dtype=float)
            pooled.append(col[np.isfinite(col)])
        _, counts = hist_counts(np.concatenate(pooled), spec)
        for o in f["curve_sheet_omitted"]:
            if o["reason"] != HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN:
                continue
            sheet = by_book[o["recorded"]]
            names = list(sheet.metadata["origin_column_names"])
            y = np.asarray(sheet.values[:, names.index(o["y"])], dtype=float)
            np.testing.assert_allclose(y, 100.0 * np.cumsum(counts) / counts.sum())
        # numpy's own histogram over the same edges, as an independent count
        edges = hist_edges(spec)
        ref, _ = np.histogram(np.concatenate(pooled), bins=edges)
        np.testing.assert_array_equal(counts, ref)
    assert seen >= 12  # at least two layers of six


# --- a page of ONE layer: the histograms are drawn, every other curve noted (F-1804) -------


def _one_layer(
    monkeypatch: pytest.MonkeyPatch, y: np.ndarray, bins: dict[str, Any] | None
) -> dict[str, Any] | None:
    books, curves, _ = _layer(y)
    monkeypatch.setattr(hist_mixed, "layer_hist_bins", lambda *a, **k: (bins, None))
    fig = {"name": "G", "layer": 1, "legend_labels": ["a", "b", "c"], "curves": curves}
    return hist_mixed.one_layer_mixed(b"", fig, curves, [0, 1], books)


def test_a_one_layer_page_keeps_its_histograms_and_notes_the_line(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    out = _one_layer(monkeypatch, _cumulative([COL_N, COL_O]), BINS)
    assert out is not None
    # the curves are the row-less histograms as they were: the Stat Stage draws them
    assert [(c["y"], c["x"], c["plotType"]) for c in out["curves"]] == [
        ("N", "", "histogram"),
        ("O", "", "histogram"),
    ]
    assert all("histBins" not in c for c in out["curves"])
    (note,) = out["curve_sheet_omitted"]
    assert note["reason"] == HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN
    assert out["legend_labels"] == ["a", "b"]


def test_a_line_that_is_not_the_cumulative_percent_is_noted_as_a_curve_over_the_histogram(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """``SOP_meas`` Graph43: the line is the bin table of ANOTHER binning."""
    out = _one_layer(monkeypatch, _cumulative([COL_N]) / 2.0, BINS)
    assert out is not None and len(out["curves"]) == 2
    (note,) = out["curve_sheet_omitted"]
    assert note["reason"] == hist_mixed.CURVE_OVER_HISTOGRAM_NOT_DRAWN
    assert (note["book"], note["x"], note["y"], note["recorded"]) == ("H", "A", "D", "H@4")


def test_bins_that_do_not_prove_leave_the_one_layer_page_as_it_was(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert _one_layer(monkeypatch, _cumulative([COL_N, COL_O]), None) is None


@pytest.mark.realdata
def test_sop_meas_a_one_layer_stacked_histogram_under_a_line_draws_its_bars() -> None:
    path = (
        origin_corpus_dir()
        / "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    )
    if not has_project(path):
        pytest.skip("SOP_meas is local-only")
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(path)
    for page in ("Graph43", "Graph44"):
        (fig,) = [f for f in payload["figures"] if f.get("name") == page]
        assert fig["curves"] and all(c["plotType"] == "histogram" for c in fig["curves"])
        assert fig.get("hist_stacked") is True and fig.get("hist_bins")
        reasons = [o["reason"] for o in fig["curve_sheet_omitted"]]
        assert reasons == [hist_mixed.CURVE_OVER_HISTOGRAM_NOT_DRAWN]


def _apply_one_layer(
    monkeypatch: pytest.MonkeyPatch, n_hist: int, **fig_extra: Any
) -> dict[str, Any]:
    """``apply_stat_kinds`` on a one-layer page of ``n_hist`` histograms and one line, the bin
    proof standing (the page bytes are not built here)."""
    from quantized.io.origin_project import opju_stat_plots as stat_plots

    books, curves, _ = _layer(_cumulative([COL_N]) / 2.0)
    curves = curves[:n_hist] + curves[2:]
    monkeypatch.setattr(hist_mixed, "layer_hist_bins", lambda *a, **k: (BINS, None))
    fig = {"name": "G", "layer": 1, "legend_labels": [], "curves": curves, **fig_extra}
    (out,) = stat_plots.apply_stat_kinds([fig], b"", books)
    return out


def test_the_histograms_of_a_one_layer_page_are_drawn_and_the_line_noted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    out = _apply_one_layer(monkeypatch, 1)
    assert [(c["y"], c["plotType"]) for c in out["curves"]] == [("N", "histogram")]
    assert [o["reason"] for o in out["curve_sheet_omitted"]] == [
        hist_mixed.CURVE_OVER_HISTOGRAM_NOT_DRAWN
    ]


def test_histograms_that_fail_a_later_gate_leave_the_layer_as_it_was(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Several columns on a page that names no histogram template, or a second Y axis: the Stat
    Stage does not draw them, so the XY line must stay drawn (never an empty page)."""
    for n_hist, extra in ((2, {}), (1, {"y2_title": "Percent"})):
        out = _apply_one_layer(monkeypatch, n_hist, **extra)
        assert [(c["y"], c["plotType"]) for c in out["curves"]] == [("D", "step_pre")]
        reasons = [o["reason"] for o in out["curve_sheet_omitted"]]
        assert reasons == ["x_not_a_column"] * n_hist


def test_a_height_that_is_not_a_count_is_not_taken(monkeypatch: pytest.MonkeyPatch) -> None:
    """``opju_hist_page_bins`` gives a page its bins for a count height only (F-805)."""
    assert _one_layer(monkeypatch, _cumulative([COL_N]), {**BINS, "norm": "density"}) is None
