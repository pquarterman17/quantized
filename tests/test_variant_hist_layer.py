"""The ``hist_layer`` variant specimens (wave 36), without Origin.

What must hold on every machine: the planted samples sit exactly on the bin edges the
specimens ask about, the recipe builds the SOP_meas shape (scatter layer 1, one plot-219
call PER column into layer 2), every variant changes one thing, and the Origin C file defines
every function the recipes call. The bin-counting facts below are checked here against numpy
so the recorded Origin counts (``freqcounts`` read-back, left-closed bins, last partial bin
drawn whole) have an independent computation to be compared with.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import variant_data  # noqa: E402
import variant_recipes_hist as rh  # noqa: E402

BEGIN, END, WIDTH = -30.0, 80.0, 20.0


def _left_closed_counts(values: np.ndarray, begin: float, width: float, n: int) -> list[int]:
    edges = begin + width * np.arange(n + 1)
    return [int(c) for c in np.histogram(values, bins=edges)[0]]


def test_samples_sit_on_interior_edges_and_on_the_range_ends() -> None:
    interior = {-10, 10, 30, 50, 70}
    assert min(min(c) for c in variant_data.HIST_SAMPLES) == -30
    for col in variant_data.HIST_SAMPLES:
        assert max(col) == 80, "the end is a sample of every column"
        assert interior & set(col), "an interior edge is a sample"
        assert all(BEGIN <= v <= END for v in col)
    cols = variant_data.build_columns(variant_data.DataSpec("hist", 3))
    assert len(cols) == 4 and cols[0] == [float(i) for i in range(1, 15)]


def test_a_partial_last_bin_is_5_5_bins_and_numpy_agrees_with_the_origin_readback() -> None:
    assert (END - BEGIN) / WIDTH == 5.5
    # Origin's freqcounts read-back for column B/C/D (specimen oracle.json), left-closed,
    # six bins whose last one (70..90) is drawn whole and holds the sample at 80.
    origin = {0: [1, 3, 3, 3, 3, 1], 1: [1, 3, 2, 3, 2, 3], 2: [2, 1, 3, 2, 3, 3]}
    for i, want in origin.items():
        got = _left_closed_counts(np.array(variant_data.HIST_SAMPLES[i], float), BEGIN, WIDTH, 6)
        assert got == want
    # a right-closed rule gives a different answer on the one-column control
    edges = BEGIN + WIDTH * np.arange(7)
    col = np.array(variant_data.HIST_SAMPLES[0], float)
    right = [
        int(((col > a) & (col <= b)).sum()) for a, b in zip(edges[:-1], edges[1:], strict=True)
    ]
    assert right != [1, 3, 3, 3, 3, 1]


def test_base_is_a_scatter_layer_then_one_plot_219_call_per_column() -> None:
    fam = rh.HIST_LAYER
    base = fam.base
    assert base[1] == "worksheet -p 201 Scatter;" and base[2] == "layer -n;"
    plots = [c for c in base if c.startswith("plotxy")]
    assert len(plots) == 3 and all("plot:=219" in c and "ogl:=2" in c for c in plots)
    assert all(re.search(r"iy:=\[\{book\}\]1!\d plot:=219", c) for c in plots), (
        "one column per call"
    )
    one = [c for c in rh._hist(2) if c.startswith("plotxy")]
    assert len(one) == 1


def test_the_bins_are_re_applied_and_the_data_height_toggled_last() -> None:
    base = rh.HIST_LAYER.base
    applies = [i for i, c in enumerate(base) if "qz_lhist_apply" in c]
    assert "AutoBin=0,BinBegin=-30,BinEnd=80,BinSize=20" in base[applies[0]]
    assert "DataHeight=1" in base[applies[-2]] and "DataHeight=0" in base[applies[-1]]


def test_every_property_variant_changes_exactly_one_thing() -> None:
    byname = {v.name: v for v in rh.HIST_LAYER.variants}
    first_wave = {
        "base", "end_whole", "norm_probability", "norm_density", "norm_percent",
        "stacked", "inset", "one_column",
    }  # fmt: skip
    assert first_wave <= set(byname)
    assert set(byname) - first_wave, "the 04 a8 00 variants are in the family too"
    assert any("BinEnd=90" in s for s in byname["end_whole"].steps)
    assert "DataHeight=1" in byname["norm_probability"].steps[0]
    assert "DataHeight=2" in byname["norm_density"].steps[0]
    assert (
        byname["norm_percent"].not_exercised and "percent" in byname["norm_percent"].not_exercised
    )
    assert "layer.left" in byname["inset"].steps[0]
    assert byname["one_column"].base is not None


def test_the_origin_c_file_defines_every_function_the_recipes_call() -> None:
    src = (TOOLS / "qz_hist.c").read_text(encoding="utf-8")
    defined = set(re.findall(r"^\w+ (qz_\w+)\(", src, re.M))
    recipes = (TOOLS / "variant_recipes_hist.py").read_text(encoding="utf-8")
    hist_py = (TOOLS / "variant_hist.py").read_text(encoding="utf-8")
    used = set(re.findall(r"\b(qz_lhist_\w+)", recipes + hist_py))
    assert used and used <= defined, used - defined
    import variant_specimens

    assert "qz_hist.c" in variant_specimens.TOOLS_C
