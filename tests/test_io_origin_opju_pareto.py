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
def test_why_the_page_stays_left_out() -> None:
    """The blocks, each measured on the specimen (F-167, F-168):

    * layer 2 (the 202 line of D) decodes to no curve at all, so nothing in the file names D as the
      page's cumulative line except the numbers above;
    * layer 1's curve is B against the TEXT column A, omitted ``x_not_imported`` (the text-X rule of
      ``opju_curve_sheets``, admitted for pie pages only);
    * A holds 5 cells on a sheet of 6 rows, and the Stat Stage's text group rule
      (``textGroupColumns``: one cell per row) refuses such a column, so even an admitted X
      could not be the mode's category."""
    raw, primary, books = _load()
    layers = [f for f in extract_figures_opju(raw) if f.get("name") == "Graph1"]
    assert [len(f["curves"]) for f in layers] == [1, 0]
    assert layers[0]["curves"][0]["plotType"] == "column" and layers[0]["curves"][0]["x"] == "A"
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    (fig,) = [f for f in figs if f.get("name") == "Graph1"]
    assert fig["curves"] == []
    assert [n["reason"] for n in fig["curve_sheet_omitted"]] == ["x_not_imported"]
    d = _derived(books)
    cells = d.metadata["origin_text_columns"]["A"]
    assert (len(cells), d.values.shape[0]) == (5, 6)
