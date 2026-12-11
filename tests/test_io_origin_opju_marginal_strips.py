"""What the importer does with the split violin and the marginal strip kinds (F-890 to F-893).

These are `realdata` anchors on the wave-35 follow-up specimens (``tools/plot_corpus/
variant_recipes_strips.py``, built with ``variant_specimens.py --family split_violin --family
marginal_strips``; local only, skipped when the folder is absent). They pin the CURRENT, honest
outcome of each case so a later decode has to change the test on purpose:

* a split violin stays left out: the file names no group column (F-890);
* a marginal page whose strips are box / violin / distribution curves, or mixed, stays three
  layers and is never folded into the histogram marginal plot (F-891);
* a histogram-strip page with rugs or stacked strips folds as before, and the rugs are not
  drawn (F-892, F-893).
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import pytest

from quantized.io.origin_project.opju_stat_plots import BOX_KIND_NOT_DECODED
from quantized.io.origin_project.opju_text_frames import layer_text
from test_io_origin_opju_stat_plots import _figures


def _specimen(family: str, name: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / family / name / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"{family}/{name} specimen not present")
    return path


def _templates(fig: dict[str, Any]) -> list[str]:
    return [
        a.replace("\\", "/").rpartition("/")[2]
        for a in layer_text(fig)
        if isinstance(a, str) and a.lower().endswith(".otpu")
    ]


@pytest.mark.realdata
@pytest.mark.parametrize("name", ["split", "split_levels_swapped", "split_block", "split_three_y"])
def test_realdata_split_violin_with_a_group_column_stays_left_out(name: str) -> None:
    """Origin DOES draw a split violin once the last column is a two-level group (COM + PNG:
    red / blue halves per Y column), but the plots name only the Y columns: the group column
    and its levels are in no plot or layer record (F-890), so the page is left out."""
    (fig,) = [f for f in _figures(_specimen("split_violin", name)) if f.get("name") == "Graph1"]
    assert fig["curves"] == []
    omitted = fig["curve_sheet_omitted"]
    assert {n["reason"] for n in omitted} == {BOX_KIND_NOT_DECODED}
    assert [n["y"] for n in omitted] == ["A", "B", "C"][: len(omitted)]  # never the group column


@pytest.mark.realdata
def test_realdata_full_violin_control_is_a_violin() -> None:
    """The negative control: the same two Y columns without a group column are a plain violin."""
    (fig,) = [
        f for f in _figures(_specimen("split_violin", "violin_full")) if f["name"] == "Graph1"
    ]
    assert [(c["y"], c["plotType"]) for c in fig["curves"]] == [("A", "violin"), ("B", "violin")]


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("name", "strips"),
    [
        ("box_box", ["Marginal_Box.otpu", "Marginal_Box.otpu"]),
        ("violin_violin", ["Marginal_Violin.otpu", "Marginal_Violin.otpu"]),
        ("dist_dist", ["Marginal_Dist.otpu", "Marginal_Dist.otpu"]),
        ("box_top_hist_right", ["Marginal_Box.otpu", "Marginal_Hist.otpu"]),
        ("hist_top_box_right", ["Marginal_Hist.otpu", "Marginal_Box.otpu"]),
        ("box_box_rugs", ["Marginal_Box.otpu", "Marginal_Box.otpu"]),
    ],
)
def test_realdata_marginal_strip_kind_is_the_strip_layers_template(
    name: str, strips: list[str]
) -> None:
    """The strip kind is the template path in each strip layer's record (F-891); only an
    all-histogram page is the Stat marginal plot, every other page keeps its three layers."""
    figs = [f for f in _figures(_specimen("marginal_strips", name)) if f.get("name") == "Graph1"]
    assert [f["layer"] for f in figs] == [1, 2, 3]
    assert [_templates(f) for f in figs] == [
        ["Marginal_Scatter.otpu"],
        [strips[0]],
        [strips[1]],
    ]
    assert all(c.get("plotType") != "marginal" for f in figs for c in f["curves"])


@pytest.mark.realdata
@pytest.mark.parametrize("name", ["hist_hist", "hist_hist_rugs", "stacked_hist_both"])
def test_realdata_histogram_strip_pages_fold_to_one_marginal_plot(name: str) -> None:
    """Rugs (F-892) and stacked strips (F-893) leave the layer templates as they were, so these
    pages fold like the control: the histograms are right, the rugs of F-892 are not drawn."""
    figs = [f for f in _figures(_specimen("marginal_strips", name)) if f.get("name") == "Graph1"]
    assert len(figs) == 1
    assert [c["plotType"] for c in figs[0]["curves"]] == ["marginal"]
