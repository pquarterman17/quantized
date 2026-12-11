"""Scatter-with-marginal-histograms pages of a ``.opju`` (F-147, ``opju_marginal``).

Synthetic layer dicts pin the rule and its refusals; the ``realdata`` anchors
read the Origin 2026b specimens (``qq`` and ``marginal``, local only, skipped
when the folder is absent) through the real import.
"""

from __future__ import annotations

import copy
from typing import Any

import numpy as np
import pytest

from quantized.calc.statplots import histogram
from quantized.calc.statplots_marginal import marginal_series
from quantized.io.origin_project import read_origin_project_all
from quantized.io.origin_project.opju_marginal import apply_marginal, strip_kinds
from quantized.io.origin_project.opju_stat_plots import HISTOGRAM_BINS_NOT_DECODED
from test_io_origin_opju_stat_plots import _figures, _specimen

_DIR = r"C:\Program Files\OriginLab\Origin2026b" + "\\"


def _page(name: str = "Graph1") -> list[dict[str, Any]]:
    def layer(i: int, tpl: str, **kw: Any) -> dict[str, Any]:
        return {
            "name": name,
            "layer": i,
            "annotations": [_DIR + tpl, "xWeight"],
            "curves": [],
            **kw,
        }

    scatter = {"book": "Bk", "x": "A", "y": "B", "style": "scatter", "color": "#1A6FDF"}
    top = {"book": "Bk", "x": "A", "y": "A", "recorded": "Bk", "reason": "stat_plot_x_not_decoded"}
    right = {"book": "Bk", "x": "", "y": "B", "recorded": "Bk", "reason": "plot_type_not_drawn"}
    return [
        layer(1, "Marginal_Scatter.otpu", curves=[scatter]),
        layer(2, "Marginal_Hist.otpu", curve_sheet_omitted=[top]),
        layer(3, "Marginal_Hist.otpu", curve_sheet_omitted=[right], axes_exchanged=True),
    ]


def test_marginal_page_folds_into_one_tagged_figure() -> None:
    (fig,) = apply_marginal(_page())
    assert fig["layer"] == 1
    (c,) = fig["curves"]
    assert (c["book"], c["x"], c["y"], c["plotType"]) == ("Bk", "A", "B", "marginal")
    assert "style" not in c and c["color"] == "#1A6FDF"
    assert fig[HISTOGRAM_BINS_NOT_DECODED] == "marginal"


def test_other_pages_are_returned_untouched() -> None:
    other = [{"name": "G2", "layer": 1, "annotations": [], "curves": [{"x": "A", "y": "B"}]}]
    figs = [*_page(), *other]
    out = apply_marginal(figs)
    assert out[1:] == other and len(out) == 2
    plain = [{"name": "", "layer": 1, "curves": []}]
    assert apply_marginal(plain) is plain


def _mutated(edit: Any) -> list[dict[str, Any]]:
    figs = copy.deepcopy(_page())
    edit(figs)
    return figs


@pytest.mark.parametrize(
    "edit",
    [
        lambda f: f[1]["annotations"].__setitem__(0, _DIR + "Marginal_Box.otpu"),  # box not turned
        lambda f: f[1]["annotations"].__setitem__(0, _DIR + "Marginal_Violin.otpu"),
        lambda f: f[0]["annotations"].__setitem__(0, _DIR + "Scatter.otpu"),
        lambda f: f[1]["curve_sheet_omitted"][0].__setitem__("y", "C"),  # not the scatter's X
        lambda f: f[2]["curve_sheet_omitted"][0].__setitem__("y", "A"),  # not the scatter's Y
        lambda f: f[2].__setitem__("axes_exchanged", False),  # the right strip is turned
        lambda f: f[2]["curve_sheet_omitted"][0].__setitem__("book", "Other"),
        lambda f: f[0]["curves"].append({"book": "Bk", "x": "A", "y": "C"}),
        lambda f: f[0]["curves"][0].__setitem__("plotType", "column"),
        lambda f: f[0]["curves"][0].__setitem__("y", "A"),
        lambda f: f.pop(),  # two layers
        lambda f: f[1].__setitem__("curves", [{"book": "Bk", "x": "A", "y": "A"}]),
    ],
)
def test_anything_unproven_stays_as_layers(edit: Any) -> None:
    figs = _mutated(edit)
    assert apply_marginal(copy.deepcopy(figs)) == figs


def _box_page() -> list[dict[str, Any]]:
    """The box-strip page: both strips ``Marginal_Box``, turned the opposite way (F-891)."""
    figs = copy.deepcopy(_page())
    for f in figs[1:]:
        f["annotations"][0] = _DIR + "Marginal_Box.otpu"
    figs[1]["axes_exchanged"] = True
    figs[2]["axes_exchanged"] = False
    return figs


def _mixed_page(top: str, right: str) -> list[dict[str, Any]]:
    """A box strip beside a histogram strip: each strip is turned like ITS kind (F-891, F-899)."""
    figs = copy.deepcopy(_page())
    figs[1]["annotations"][0] = _DIR + top
    figs[2]["annotations"][0] = _DIR + right
    figs[1]["axes_exchanged"] = top == "Marginal_Box.otpu"
    figs[2]["axes_exchanged"] = right == "Marginal_Hist.otpu"
    return figs


def test_box_and_histogram_strips_fold_with_a_kind_each() -> None:
    (fig,) = apply_marginal(_mixed_page("Marginal_Box.otpu", "Marginal_Hist.otpu"))
    assert fig["curves"][0]["plotType"] == "marginal"
    assert (fig["marginal_strip"], fig["marginal_strip_right"]) == ("box", "histogram")
    assert fig[HISTOGRAM_BINS_NOT_DECODED] == "marginal"  # the histogram strip's bins
    (fig,) = apply_marginal(_mixed_page("Marginal_Hist.otpu", "Marginal_Box.otpu"))
    assert (fig["marginal_strip"], fig["marginal_strip_right"]) == ("histogram", "box")
    assert strip_kinds(fig) == ("histogram", "box")
    assert strip_kinds(apply_marginal(_box_page())[0]) == ("box", "box")
    assert strip_kinds(apply_marginal(_page())[0]) == ("histogram", "histogram")


def test_a_strip_turned_the_wrong_way_for_its_own_kind_stays_layers() -> None:
    # a box top strip NOT exchanged is a histogram's turn: neither kind is proven for it
    figs = _mixed_page("Marginal_Box.otpu", "Marginal_Hist.otpu")
    figs[1]["axes_exchanged"] = False
    assert apply_marginal(copy.deepcopy(figs)) == figs


def test_box_strip_page_folds_tagged_box_without_a_bin_note() -> None:
    (fig,) = apply_marginal(_box_page())
    (c,) = fig["curves"]
    assert c["plotType"] == "marginal" and fig["marginal_strip"] == "box"
    assert HISTOGRAM_BINS_NOT_DECODED not in fig
    assert "marginal_strip" not in apply_marginal(_page())[0]


@pytest.mark.parametrize(
    "edit",
    [
        lambda f: f[2]["annotations"].__setitem__(0, _DIR + "Marginal_Hist.otpu"),  # mixed kinds
        lambda f: f[1].__setitem__("axes_exchanged", False),  # a box strip turned like a histogram
        lambda f: f[2].__setitem__("axes_exchanged", True),
        lambda f: f[1]["curve_sheet_omitted"][0].__setitem__("y", "C"),
    ],
)
def test_unproven_box_pages_stay_as_layers(edit: Any) -> None:
    figs = _box_page()
    edit(figs)
    assert apply_marginal(copy.deepcopy(figs)) == figs


def test_two_marginal_pages_both_fold() -> None:
    out = apply_marginal([*_page("G1"), *_page("G2")])
    assert [(f["name"], f["curves"][0]["plotType"]) for f in out] == [
        ("G1", "marginal"),
        ("G2", "marginal"),
    ]


@pytest.mark.realdata
def test_realdata_marginal_specimen_is_one_marginal_plot() -> None:
    """The specimen's three layers (COM: 201 scatter of Specimen_B against
    Specimen_A, then 219 of A and 219 of B) are one marginal plot of A, B; its
    strips are quantized's histograms of those two columns, counted by numpy."""
    path = _specimen("marginal")
    figs = [f for f in _figures(path) if f.get("name") == "Graph1"]
    assert len(figs) == 1 and not figs[0].get("curve_sheet_omitted")
    assert [(c["x"], c["y"], c["plotType"]) for c in figs[0]["curves"]] == [("A", "B", "marginal")]
    primary, _ = read_origin_project_all(path, raw=path.read_bytes())
    x, y = np.asarray(primary.time, float), np.asarray(primary.values, float)[:, 0]
    got = marginal_series(x, y)["marginals"]
    for axis, v in (("x", x), ("y", y)):
        want = histogram(v)
        np.testing.assert_allclose(got[axis]["edges"], want["edges"])
        np.testing.assert_array_equal(got[axis]["counts"], np.histogram(v, bins=want["edges"])[0])


@pytest.mark.realdata
def test_realdata_qq_page_is_no_longer_four_lines() -> None:
    """Q-Q (F-148, mapped in F-170 by ``opju_qq``): the page is ONE qq figure now; its anchors are
    in ``test_io_origin_opju_qq.py``."""
    (fig,) = [f for f in _figures(_specimen("qq")) if f.get("name") == "Graph1"]
    assert [c["plotType"] for c in fig["curves"]] == ["qq"]
