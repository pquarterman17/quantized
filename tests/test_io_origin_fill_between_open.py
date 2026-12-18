"""Fill BETWEEN two curves on the real corpus (heatbudget ``Graph1``; ledger F-945, F-950).

Origin draws ``heatbudget`` ``Graph1`` with a green band where the first curve lies BELOW the fifth
and a red band where it lies above (one translucent colour per side, 50 % opaque). The decode is
proven (controlled specimens + Origin's own read-back of all 93 fill-between plots of the corpus,
``tools/plot_corpus/fill_between_w35.py`` and ``fill_between_corpus_w35.py``): the importer states
the two colours, the opacity and the offset of the first curve, and nothing for the other four.
"""

from __future__ import annotations

from collections import Counter

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_dates_figures import _CURVE_OK
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.curve_style_fill_between import is_fill_between
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_figure_curves import CURVE_TOKEN
from quantized.io.origin_project.opju_style_record import opju_style_record

_HEAT = origin_corpus_dir() / "public/Yuhan-xue_re_heatbudget/nocode/heatbudget.opju"
real = pytest.mark.realdata


@real
def test_heatbudget_fills_its_first_curve_to_the_fifth_in_two_colours() -> None:
    if not has_project(_HEAT):
        pytest.skip("heatbudget not in the local corpus")
    raw = _HEAT.read_bytes()
    prim, books = read_origin_project_all(_HEAT, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    assert [f["name"] for f in figs] == ["Graph1"]
    curves = figs[0]["curves"]
    assert len(curves) == 5
    # Origin's read-back: Above = palette 2 (green), Below = palette 1 (red), Transparency 50,
    # FillToNextOffset 4
    assert curves[0]["fillBetween"] == {
        "above": "#00FF00",
        "below": "#FF0000",
        "alpha": 0.5,
        "offset": 4,
        # the band names its partner plot (F-1430, #1808): the fifth curve, Book1 column F
        "partner": {"book": "Book1", "y": "F"},
    }
    assert all("fillBetween" not in c for c in curves[1:])
    # no data coordinate in the key: it must not stop a date page converting
    assert "fillBetween" in _CURVE_OK


@real
def test_the_mode_is_93_plots_of_five_projects() -> None:
    """The census behind F-950: every ``.opju`` of the public and owner corpus (generated
    specimens are not read), the plots Origin reports as ``LineFillArea`` 9."""
    if not has_project(_HEAT):
        pytest.skip("heatbudget not in the local corpus")
    hits: Counter[str] = Counter()
    for p in sorted(origin_corpus_dir().rglob("*.opju")):
        if {"generated", "_baselines"} & set(p.parts):
            continue
        b = p.read_bytes()
        for m in CURVE_TOKEN.finditer(b):
            rec = opju_style_record(b, m.start() + 3)
            if rec is not None and is_fill_between(rec):
                hits[p.name] += 1
    assert hits == {
        "origin_scientific_colors.opju": 85,
        "XPS_non_in_situ.opju": 4,
        "fig01_line_ci_fmri.opju": 2,
        "fig02_grouped_scatter_iris.opju": 1,
        "heatbudget.opju": 1,
    }
