"""Normal Q-Q pages of a ``.opju`` (F-148 / F-170, ``opju_qq``).

Synthetic books pin the rule and its refusals; the ``realdata`` anchors read the Origin 2026b ``qq``
specimen (local only, skipped when the folder is absent) through the real import and check Origin's
own columns against quantized's Q-Q (``line="moment"``, ``band="wald"``).
"""

from __future__ import annotations

import copy
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest
from scipy import stats as sps

from quantized.calc.figure_qq import qq_geometry
from quantized.calc.statplots import qq_plot
from quantized.calc.statplots_qq import wald_half_width
from quantized.io.origin_project import read_origin_project_all
from quantized.io.origin_project.opju_qq import apply_qq
from test_io_origin_opju_stat_plots import _figures, _specimen

SAMPLE = np.array([10.7, 9.9, 8.9, 5.4, 10.0, 11.8, 12.0, 8.9, 14.4, 13.8, 9.5, 9.6])


def _books(level: float = 95.0, sample: np.ndarray = SAMPLE) -> list[Any]:
    n = sample.size
    a = np.sort(sample)
    mean, sd = a.mean(), a.std(ddof=1)
    z = sps.norm.ppf((np.arange(1, n + 1) - 0.375) / (n + 0.25))
    t = np.linspace(-1.0, 1.0, 21)
    half = (
        sps.norm.ppf(0.5 + level / 200) * sd * np.sqrt(1 / n + ((t - mean) / sd) ** 2 / (2 * n - 3))
    )
    rows = 21
    pad = lambda v: np.concatenate([v, np.full(rows - v.size, np.nan)])  # noqa: E731
    src = SimpleNamespace(
        metadata={"origin_book": "Bk", "origin_column_names": ["B"], "x_column_name": "A"},
        time=np.arange(1.0, n + 1),
        values=sample.reshape(-1, 1),
    )
    derived = SimpleNamespace(
        metadata={
            "origin_book": "Bk@2",
            "x_column_name": "A",
            "origin_column_names": ["B", "C", "D", "G", "H", "I"],
            "origin_column_labels": [
                "Expected Normal Value",
                "X",
                "Y",
                "Percentiles",
                f"{level:g}% Confidence Band",
                f"{level:g}% Confidence Band (2)",
            ],
            "origin_text_columns": {
                "E": ["Input Data", "Distribution"],
                "F": ["[Bk]Sheet1!Col(B)", "Normal"],
            },
        },
        time=pad(a),
        values=np.column_stack(
            [
                pad(mean + sd * z),
                pad(np.array([-1.0, 1.0])),
                pad(np.array([-1.0, 1.0])),
                t,
                t - half,
                t + half,
            ]
        ),
    )
    return [src, derived]


def _page(name: str = "Graph1") -> list[dict[str, Any]]:
    def c(x: str, y: str, style: str) -> dict[str, Any]:
        return {"book": "Bk@2", "x": x, "y": y, "style": style}

    curves = [c("A", "B", "scatter"), c("C", "D", "line"), c("G", "H", "line"), c("G", "I", "line")]
    return [{"name": name, "layer": 1, "annotations": [], "curves": curves, "n_curves": 4}]


def test_page_folds_into_one_qq_figure_with_origins_options() -> None:
    (fig,) = apply_qq(_page(), _books())
    assert fig["curves"] == [{"book": "Bk", "x": "", "y": "B", "plotType": "qq"}]
    assert fig["qq"] == {
        "orientation": "data",
        "line": "moment",
        "band": {"method": "wald", "level": 0.95},
    }


def test_the_level_comes_from_the_columns_long_names() -> None:
    (fig,) = apply_qq(_page(), _books(level=90.0))
    assert fig["qq"]["band"]["level"] == pytest.approx(0.9)


def test_other_pages_are_returned_untouched() -> None:
    other = [{"name": "G2", "layer": 1, "annotations": [], "curves": [{"x": "A", "y": "B"}]}]
    figs = [*_page(), *other]
    out = apply_qq(figs, _books())
    assert out[1:] == other and len(out) == 2
    plain = [{"name": "", "layer": 1, "curves": []}]
    assert apply_qq(plain, _books()) is plain


def _refused(edit: Any, books: list[Any] | None = None) -> None:
    figs = copy.deepcopy(_page())
    bk = books if books is not None else _books()
    edit(figs, bk)
    assert apply_qq(figs, bk) == figs


@pytest.mark.parametrize(
    "edit",
    [
        lambda f, b: f[0]["curves"].pop(),  # three curves
        lambda f, b: f[0]["curves"][1].update(style="scatter"),  # the line is not a line
        lambda f, b: f[0]["curves"][3].update(x="C"),  # bands on different X
        lambda f, b: f[0]["curves"][3].update(y="H"),  # one band column twice
        lambda f, b: f[0]["curves"][0].update(plotType="column"),  # already tagged
        lambda f, b: f[0].update(axes_exchanged=True),
        lambda f, b: f.append({**f[0], "layer": 2}),  # two layers
        lambda f, b: b[1].metadata["origin_text_columns"]["F"].__setitem__(1, "Lognormal"),
        lambda f, b: (
            b[1].metadata["origin_text_columns"]["F"].__setitem__(0, "[Nope]Sheet1!Col(B)")
        ),
        lambda f, b: b[1].metadata["origin_column_labels"].__setitem__(4, "Confidence Band"),
        lambda f, b: (
            b[1].metadata["origin_column_labels"].__setitem__(5, "90% Confidence Band")
        ),  # two levels
        lambda f, b: b[0].values.__setitem__((0, 0), 11.1),  # the sorted copy is not that column's
        lambda f, b: b[1].values.__setitem__(
            (3, 0), b[1].values[3, 0] + 0.01
        ),  # expected values off
        lambda f, b: b[1].values.__setitem__((5, 4), b[1].values[5, 4] - 0.01),  # lower band off
        lambda f, b: b[1].values.__setitem__((5, 5), b[1].values[5, 5] + 0.01),  # upper band off
        lambda f, b: b[1].values.__setitem__((1, 2), 0.5),  # the line is not Y = X
    ],
)
def test_refusals_leave_the_page_as_it_was(edit: Any) -> None:
    _refused(edit)


def test_two_sheets_holding_the_sample_are_ambiguous() -> None:
    books = _books()
    books.append(
        SimpleNamespace(
            metadata={"origin_book": "Bk@3", "origin_column_names": ["B"], "x_column_name": "A"},
            time=books[0].time,
            values=books[0].values,
        )
    )
    _refused(lambda f, b: None, books)


def test_the_sample_must_be_a_channel_the_stage_can_pick() -> None:
    books = _books()
    books[0].metadata["origin_column_names"] = ["C"]  # B is no channel of the source
    _refused(lambda f, b: None, books)


# ---- realdata anchors: the Origin 2026b ``qq`` specimen ----------------------------


def _specimen_sheets() -> tuple[np.ndarray, Any]:
    path = _specimen("qq")
    primary, rest = read_origin_project_all(path, raw=path.read_bytes())
    sheet = next(b for b in rest if np.asarray(b.values).shape[1] == 7)
    return np.asarray(primary.values, float)[:, 0], sheet


@pytest.mark.realdata
def test_realdata_the_page_folds_onto_the_source_column() -> None:
    (fig,) = [f for f in _figures(_specimen("qq")) if f.get("name") == "Graph1"]
    assert [(c["book"], c["x"], c["y"], c["plotType"]) for c in fig["curves"]] == [
        ("Specimen", "", "B", "qq")
    ]
    assert fig["qq"] == {
        "orientation": "data",
        "line": "moment",
        "band": {"method": "wald", "level": 0.95},
        # Origin's shown Mean / SD / N / AD / P box, reproduced by the stage (F-900 to F-902)
        "stats": ["mean", "sd", "n", "ad", "p"],
        # Origin's default legend, its four names the Y columns' comments (F-932)
        "legend": ["Expected Value", "Reference Line", "Lower Percentiles", "Upper Percentiles"],
    }


@pytest.mark.realdata
def test_realdata_origins_columns_are_quantizeds_moment_line_and_wald_band() -> None:
    sample, sheet = _specimen_sheets()
    n = sample.size
    res = qq_plot(sample, line="moment", band="wald", level=0.95)
    vals = np.asarray(sheet.values, float)
    sorted_a = np.asarray(sheet.time, float)[:n]
    # X is the sorted sample, Y the expected value in the sample's units: quantized's
    # line at each theo
    np.testing.assert_allclose(sorted_a, res["sample_quantiles"], rtol=0, atol=0)
    expected = res["intercept"] + res["slope"] * np.array(res["theoretical_quantiles"])
    np.testing.assert_allclose(vals[:n, 0], expected, rtol=1e-9)
    # Origin's band grid t is the centre; its half width is the Wald one at z = (t - mean) / sd
    t, lo, hi = vals[:, 4], vals[:, 5], vals[:, 6]
    mean, sd = sample.mean(), sample.std(ddof=1)
    half = wald_half_width((t - mean) / sd, n, sd, 0.95)
    np.testing.assert_allclose(lo, t - half, rtol=1e-9)
    np.testing.assert_allclose(hi, t + half, rtol=1e-9)
    # what the Stat Stage DRAWS (data on X) is that same function, at each sample value: a vertical
    # interval about y = x in Origin's units, converted to the plot's z axis
    geo = qq_geometry(res, "data")
    t_i = np.array([v[0] for v in geo["lower"]])
    h = wald_half_width((t_i - mean) / sd, n, sd, 0.95)
    np.testing.assert_allclose(
        mean + sd * np.array([v[1] for v in geo["lower"]]), t_i - h, rtol=1e-9
    )
    np.testing.assert_allclose(
        mean + sd * np.array([v[1] for v in geo["upper"]]), t_i + h, rtol=1e-9
    )


@pytest.mark.realdata
def test_realdata_the_saved_grid_is_a_placeholder_range_not_the_data_range() -> None:
    """The reason a picture of Origin's preview misleads (ledger F-148): the line and the band grid
    run -1..1 while the sample lies 5..15, so the preview draws them far left of the points."""
    sample, sheet = _specimen_sheets()
    vals = np.asarray(sheet.values, float)
    t = vals[:, 4]
    assert t.min() > -1.0 and t.max() == pytest.approx(1.0)
    assert sample.min() > 1.0


@pytest.mark.realdata
@pytest.mark.parametrize(
    "name",
    [
        "cdf",
        "marginal",
        "paired",
        "pareto",
        "ridgeline",
        "half_violin",
        "stacked_histogram",
        "lollipop",
    ],
)
def test_realdata_other_specimens_are_not_taken_for_a_qq(name: str) -> None:
    figs = _figures(_specimen(name))
    assert all(c.get("plotType") != "qq" for f in figs for c in f.get("curves", []))
    assert all("qq" not in f for f in figs)
