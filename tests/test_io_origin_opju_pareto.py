"""The Origin ``ParetoRaw`` page against the Stat Stage Pareto mode (F-165 to F-169).

The page stays left out: its category column cannot reach the Stat Stage (F-168). What the file DOES
prove is pinned here against the specimen Origin 2026b built (``origin_specimens_w25/pareto``,
read in place, never copied): the derived sheet's numbers are exactly what the new mode draws, so
the day the category column can be carried, the mapping only has to name the columns. Anchors skip
when the specimen folder is absent; the ledger's synthetic controls live in test_stat_pareto.py.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.statplots_pareto import pareto_geometry, pareto_series
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

COUNTS = [42.0, 27.0, 15.0, 9.0, 4.0]
LABELS = ["alpha", "beta", "gamma", "delta", "eps"]


def _load() -> tuple[bytes, Any, list[Any]]:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w25")
    path = root / "pareto" / "specimen.opju"
    if not path.is_file():
        pytest.skip("pareto specimen not present")
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    return raw, primary, drop_empty_library_books(books)


def _derived(books: list[Any]) -> Any:
    return next(b for b in books if b.metadata.get("origin_book") == "Specimen@2")


@pytest.mark.realdata
def test_the_derived_sheet_is_what_the_pareto_mode_draws() -> None:
    """Origin's ``ParetoRaw1`` sheet: B "Count" (layer 1, plot 203), D "Cumulative Frequency"
    (layer 2, plot 202). The mode, fed the sheet's counts per category, reproduces B as the bars and
    D as its cumulative line (a leading 0, then each running percent), to the printed digits."""
    _, _, books = _load()
    d = _derived(books)
    assert list(d.labels) == ["Count", "Cumulative Frequency"]
    count = d.values[:, 0]
    cum = d.values[:, 1]
    res = pareto_series(LABELS, COUNTS)
    np.testing.assert_allclose(count[:5], res["values"])  # B, in Origin's own (descending) order
    assert np.isnan(count[5])  # the sheet's 6th row exists only for the cumulative line
    np.testing.assert_allclose(cum, [0.0, *res["cumulative"]])  # D = 0, then the running percent
    assert cum[-1] == pytest.approx(100.0)
    # its X: 0.5 ... 5.5, i.e. each running percent sits on the bar's right edge, the 0 on the left
    np.testing.assert_allclose(d.time, [0.5, 1.5, 2.5, 3.5, 4.5, 5.5])
    geo = pareto_geometry(res)
    assert geo["line"][0] == [-0.5, 0.0] and geo["line"][1][0] == 0.5 and geo["line"][-1][0] == 4.5
    assert geo["y_domain"] == [0.0, 97.0]  # Origin's left axis ends at 97 (axes: y 0 to 97)


@pytest.mark.realdata
def test_the_pictures_table_cells_are_the_modes() -> None:
    """``specimen.png``'s Count / Percent / Cum % rows (read off the picture)."""
    rows = [label for label, n in zip(LABELS, COUNTS, strict=True) for _ in range(int(n))]
    res = pareto_series(rows)
    assert pareto_geometry(res, table=True)["table"]["cells"] == [
        ["42", "27", "15", "9", "4"],
        ["43.3", "27.84", "15.46", "9.28", "4.12"],
        ["43.3", "71.13", "86.6", "95.88", "100"],
    ]


@pytest.mark.realdata
def test_the_page_is_now_the_pareto_mode() -> None:
    """F-181 (it stayed left out through F-168): layer 2 still decodes to no curve (F-167), but
    the derived sheet proves the page by its numbers (``opju_pareto``), so the page is ONE figure
    whose curve is the Pareto-tagged B against the text column A, with the table object proven
    equal to the mode's cells (``pareto_table``). Its category column has 5 cells on a 6-row
    sheet, which the Stat Stage now accepts as a category (F-180)."""
    raw, primary, books = _load()
    layers = [f for f in extract_figures_opju(raw) if f.get("name") == "Graph1"]
    assert [len(f["curves"]) for f in layers] == [1, 0]  # the decoder still sees no layer-2 curve
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    (fig,) = [f for f in figs if f.get("name") == "Graph1"]
    got = [(c["book"], c["x"], c["y"], c["plotType"]) for c in fig["curves"]]
    assert got == [("Specimen@2", "A", "B", "pareto")]
    assert not fig.get("curve_sheet_omitted")
    assert fig["pareto_table"] is True
    d = _derived(books)
    cells = d.metadata["origin_text_columns"]["A"]
    assert (len(cells), d.values.shape[0]) == (5, 6)


@pytest.mark.realdata
def test_the_specimens_titles_and_the_unproven_reference() -> None:
    """F-195 to F-197 against the file: the plot title template and the cumulative column's long
    name are in it and map; no reference level is (no 80 or 0.8 double in the whole file), so the
    mapped figure carries no cut-off."""
    import struct

    raw, primary, books = _load()
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    (fig,) = [f for f in figs if f.get("name") == "Graph1"]
    # the template is the plot title (drawn as ``plot_title``): not repeated as a note (F-299)
    assert "%(1X,@LA)" not in fig["annotations"]
    assert fig["plot_title"] == "A"  # the category column's long name, which the template names
    assert fig["pareto_right_title"] == "Cumulative Frequency"  # column D, picture's right title
    for level in (80.0, 0.8):
        assert struct.pack("<d", level) not in raw
    assert not any("cutoff" in k or "reference" in k for k in fig)
