"""A box page whose Origin Outliers setting is off draws no outlier dot (F-1170).

The importer decodes the setting (``stat_box.outliers``, ``_BCO2`` flag 0x40); the app seeds it as
the Stat Stage's Points setting. The look's outlier mark used to carry ``on: true`` and overrode it
(``frontend/src/lib/originStatMarks.ts``, tested in ``originStatBoxOutliers.test.ts``). The export
half, a look whose ``outliers`` is null draws no outlier symbol over data that has outliers, is
checked here, with the realdata anchor: the 16 pages of ``Significance_boxplot`` decode the setting
OFF with Origin's default whisker (1.5 x IQR).
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")

from origin_corpus import origin_corpus_dir  # noqa: E402
from quantized.calc.figure_box_look import apply_box_looks  # noqa: E402
from quantized.calc.statplots import box_stats  # noqa: E402

_MARK: dict[str, Any] = {"shape": "diamond", "size": 5.0, "fill": "#808080", "edge": "#808080"}


def _look(outliers: dict[str, Any] | None) -> dict[str, Any]:
    return {
        "style": "box", "fill": "#669999", "fill_alpha": 1.0, "edge": "#808080", "edge_width": 1.0,
        "median": "#808080", "median_width": 1.0, "whisker": "#808080", "whisker_width": 1.0,
        "whisker_dash": None, "cap": 50.0, "width": 0.6, "outliers": outliers, "extreme": None,
        "mean": None, "median_mark": None, "percentiles": [],
    }  # fmt: skip


def _markers(look: dict[str, Any]) -> list[float]:
    import matplotlib.pyplot as plt

    data = np.array([3.0] * 3 + [5.0] * 12 + [7.0] * 10 + [9.0] * 13 + [14.5, 16.0, 20.5])
    fig, ax = plt.subplots()
    parts = ax.boxplot([data], positions=[1.0])
    apply_box_looks(ax, parts, [look], [data], [box_stats(data)], [1.0])
    ys = [
        float(y)
        for line in ax.get_lines()
        if line.get_marker() not in ("", "None", None)
        for y in line.get_ydata()
    ]
    plt.close(fig)
    return ys


def test_a_look_with_no_outlier_mark_draws_no_outlier_symbol_and_one_with_it_does() -> None:
    assert _markers(_look(None)) == []
    assert sorted(_markers(_look(_MARK))) == [16.0, 20.5]


def _significance() -> Path:
    root = origin_corpus_dir() / "public"
    hits = sorted(root.glob("*/*/Fig2/Significance_boxplot.opju")) + sorted(
        root.glob("*/Fig2/Significance_boxplot.opju")
    )
    if not hits:
        pytest.skip("public corpus is local only")
    return hits[0]


@pytest.mark.realdata
def test_all_16_significance_pages_decode_outliers_off_with_the_default_whisker() -> None:
    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    path = _significance()
    primary, books = read_origin_project_all(path)
    figs, _ = origin_figures_and_fidelity(path.read_bytes(), ".opju", books, primary)
    boxes = [f["stat_box"] for f in figs if f.get("stat_box")]
    assert len(boxes) == 16
    assert all(b["outliers"] is False and b["whisker"] == 6 for b in boxes)
    assert all(b["whisker_coeff"] == 1.5 for b in boxes)
