"""Marginal axis titles and the CDF legend of a ``.opju`` page (F-149, pass 24 C2 / C3).

Synthetic cases pin the resolution rules and refusals; the ``realdata`` anchors read the
local specimens Origin 2026b built (``origin_specimens_w25``) and skip when absent.
Ridgeline colours / legend / axis and the marginal bin width and legend are recorded as
open in the ledger (F-150 to F-152), not mapped.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from quantized.io.origin_project import opju_stat_titles
from quantized.io.origin_project.opju_stat_titles import apply_stat_titles
from test_io_origin_opju_stat_plots import _figures, _specimen

_META = {
    "origin_book": "Bk",
    "x_column_name": "A",
    "x_column_long": "A",
    "x_column_unit": "",
    "origin_column_names": ["B"],
    "origin_column_labels": ["B"],
    "column_comments": {},
}


def _fig(plot_type: str = "marginal", name: str = "Graph1") -> dict[str, Any]:
    return {"name": name, "curves": [{"book": "Bk", "x": "A", "y": "B", "plotType": plot_type}]}


def _run(
    monkeypatch: pytest.MonkeyPatch,
    figs: list[dict[str, Any]],
    meta: dict[str, Any] | None = None,
    units: tuple[str, ...] = ("",),
    texts: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    monkeypatch.setattr(opju_stat_titles, "page_span", lambda b, n: (0, 1))
    given = {"x_title": "%(?X)", "y_title": "%(?Y)"} if texts is None else texts
    monkeypatch.setattr(opju_stat_titles, "page_title_texts", lambda b, s: given)
    book = SimpleNamespace(metadata=meta or _META, units=units)
    return apply_stat_titles(figs, b"", [book])


def test_a_plain_marginal_page_gets_both_axis_titles(monkeypatch: pytest.MonkeyPatch) -> None:
    (out,) = _run(monkeypatch, [_fig()])
    assert (out["x_title"], out["y_title"]) == ("A", "B")


@pytest.mark.parametrize(
    ("change", "units"),
    [
        ({"x_column_long": "Field"}, ("",)),
        ({"x_column_unit": "T"}, ("",)),
        ({"column_comments": {"A": "note"}}, ("",)),
        ({"origin_column_labels": ["Moment"]}, ("",)),
        ({}, ("emu",)),
        ({"column_comments": {"B": "note"}}, ("",)),
    ],
)
def test_a_column_with_a_long_name_unit_or_comment_is_not_resolved(
    monkeypatch: pytest.MonkeyPatch, change: dict[str, Any], units: tuple[str, ...]
) -> None:
    (out,) = _run(monkeypatch, [_fig()], {**_META, **change}, units)
    # the column carrying the extra gets no title; the plain one still does
    assert not (out.get("x_title") and out.get("y_title"))


def test_only_the_two_proven_templates_are_carried(monkeypatch: pytest.MonkeyPatch) -> None:
    texts = {"x_title": "Field (T)", "y_title": "%(?X)"}
    (out,) = _run(monkeypatch, [_fig()], texts=texts)
    assert "x_title" not in out and "y_title" not in out


def test_other_figures_are_untouched(monkeypatch: pytest.MonkeyPatch) -> None:
    for fig in (_fig("ridgeline"), _fig("histogram"), {"name": "G", "curves": []}):
        assert _run(monkeypatch, [fig]) == [fig]
    # two layers sharing a page name are never read as one page
    twin = [_fig(), _fig()]
    assert _run(monkeypatch, twin) == twin


def test_a_title_already_on_the_figure_is_kept(monkeypatch: pytest.MonkeyPatch) -> None:
    (out,) = _run(monkeypatch, [{**_fig(), "x_title": "Mine"}])
    assert out["x_title"] == "Mine"


@pytest.mark.realdata
def test_realdata_marginal_specimen_carries_its_axis_titles() -> None:
    """Origin's picture: x axis "A", y axis "B" (``specimen.png``)."""
    (fig,) = [f for f in _figures(_specimen("marginal")) if f.get("name") == "Graph1"]
    assert (fig["x_title"], fig["y_title"]) == ("A", "B")


@pytest.mark.realdata
def test_realdata_cdf_specimen_hides_its_legend_and_no_other_specimen_does() -> None:
    """Origin's CDF picture draws no legend, and neither does the paired page's (its saved picture,
    F-501: a layer with no ``Legend`` object). Negative controls: the specimens whose layer holds
    a legend object (marginal, ridgeline, Q-Q, stacked histogram ...) carry no ``show_legend``."""
    (cdf,) = [f for f in _figures(_specimen("cdf")) if f.get("name") == "Graph1"]
    assert cdf["show_legend"] is False
    (paired,) = [f for f in _figures(_specimen("paired")) if f.get("name") == "Graph1"]
    assert paired["show_legend"] is False
    for name in ("marginal", "ridgeline", "qq", "stacked_histogram", "half_violin"):
        assert all("show_legend" not in f for f in _figures(_specimen(name))), name


@pytest.mark.realdata
def test_realdata_cdf_specimen_carries_its_titles() -> None:
    """The imported CDF page holds Origin's titles (pass 25 C2): the Stat Stage's own CDF mode,
    drawn from the raw column, is a different path and labels itself from the column."""
    (cdf,) = [f for f in _figures(_specimen("cdf")) if f.get("name") == "Graph1"]
    assert (cdf["x_title"], cdf["y_title"], cdf["plot_title"]) == ("X", "Percent", "CDF Plot of B")


@pytest.mark.realdata
def test_realdata_ridgeline_title_stays_unread() -> None:
    """Origin's ridgeline picture shows no x title though layer 1 holds ``%(?X)``: none carried."""
    (fig,) = [f for f in _figures(_specimen("ridgeline")) if f.get("name") == "Graph1"]
    assert not fig.get("x_title") and not fig.get("y_title")
