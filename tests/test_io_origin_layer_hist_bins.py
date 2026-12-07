"""Histogram layers of a multi-layer ``.opju`` page, drawn from Origin's own bins
(``io/origin_project/opju_layer_hist_bins.py``, ledger F-255..F-264).

CI part: synthetic bytes and figures of the general shape, with a NEG for every refusal. Realdata
part: the Origin 2026b ``hist_layer`` specimens (local, skipped when absent: DataHeight byte, bin
counts against Origin's own ``freqcounts``) and ``SOP_meas`` (the drawn bars' edges against the
axis oracle's x ranges), each expectation computed at run time.
"""

from __future__ import annotations

import json
import os
import struct
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.calc.hist_bins import hist_counts, hist_edges, hist_spec
from quantized.io.origin_project import opju_layer_hist_bins as mod
from quantized.io.origin_project.opju_layer_hist_bins import (
    HISTOGRAM_AXIS_DIFFERS,
    HISTOGRAM_HEIGHT_UNPROVEN,
    HISTOGRAM_INSET_NOT_PLACED,
    data_height,
    hist_page_layers,
    layer_hist_bins,
    page_hist_plan,
)

HEAD = mod._HEAD
COUNT = HEAD + mod._COUNT
PROB = HEAD + mod._ENTRY + bytes.fromhex("2f0100010022241440")
DENS = HEAD + mod._ENTRY + bytes.fromhex("2f0200010022241440")
REC = mod._RECORD


def _record(begin: float, end: float, width: float) -> bytes:
    return REC + struct.pack("<3d", begin, end, width) + b"\x00" * 16


# --- the DataHeight byte, by pattern -----------------------------------------------------------


def test_data_height_reads_the_three_proven_shapes() -> None:
    assert data_height(b"xx" + COUNT + b"yy", 2) == 0
    assert data_height(PROB, 0) == 1
    assert data_height(DENS, 0) == 2


A8_COUNT = HEAD + mod._COUNT_A8
A8_PROB = HEAD + mod._ENTRY + bytes.fromhex("2f0100010022") + bytes.fromhex("04a800201440")
A8_DENS = HEAD + mod._ENTRY + bytes.fromhex("2f0200010022") + bytes.fromhex("04a800201440")


def test_data_height_reads_the_bin_size_5_tail_only_for_width_5() -> None:
    for block, want in ((A8_COUNT, 0), (A8_PROB, 1), (A8_DENS, 2)):
        assert data_height(block, 0, 5.0) == want
        # NEG: any other saved width, or none, never reads the BinSize-5 tail
        for w in (None, 4.0, 6.0, 0.5, 50.0, 5.0000001):
            assert data_height(block, 0, w) is None
    assert data_height(COUNT, 0, 5.0) == 0  # the plain tail still reads at width 5


@pytest.mark.parametrize(
    "block",
    [
        HEAD + bytes.fromhex("2f010001002a141498001040"),  # begin -5 alone
        HEAD + bytes.fromhex("031a000508000f01001c04a800201440"),  # AutoBin+DH
        HEAD + bytes.fromhex("2f010001002a04a800201441"),  # a8 with another tail
        HEAD + mod._ENTRY + bytes.fromhex("2f0300010022") + bytes.fromhex("04a800201440"),
    ],
)
def test_data_height_still_refuses_the_unproven_shapes_at_width_5(block: bytes) -> None:
    assert data_height(block, 0, 5.0) is None


@pytest.mark.parametrize(
    "block",
    [
        HEAD + mod._ENTRY + bytes.fromhex("2f0300010022241440"),  # a value Origin never wrote
        HEAD + mod._ENTRY + bytes.fromhex("2f0100010022"),  # truncated
        HEAD + bytes.fromhex("2f010001002a2414ff"),  # the count shape with another tail
        HEAD + bytes.fromhex("04a800") + COUNT,  # another entry (key 0xa8): not proven
        b"",
    ],
)
def test_data_height_is_unproven_for_any_other_bytes(block: bytes) -> None:
    assert data_height(block, 0) is None


# --- tying records to layers --------------------------------------------------------------------


def _page(layers: list[tuple[int, int, bytes, tuple[float, float, float]]]) -> bytes:
    """One head per layer then its records: ``(layer, count, block after the head, triple)``."""
    out = b""
    for _layer, count, block, triple in layers:
        out += HEAD + block[len(HEAD) :] + b"\x00\x00" + _record(*triple) * count
    return out


@pytest.fixture
def page_at_zero(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(mod, "page_span", lambda b, name: (0, len(b)))


def test_the_plan_consumes_records_in_layer_order(page_at_zero: None) -> None:
    b = _page([(2, 2, COUNT, (-30, 80, 20)), (4, 3, PROB, (0, 10, 5))])
    plan = page_hist_plan(b, "G", [(2, 2), (4, 3)])
    assert plan == {2: ((-30.0, 80.0, 20.0), 0), 4: ((0.0, 10.0, 5.0), 1)}


def test_the_plan_refuses_what_it_cannot_tie(page_at_zero: None) -> None:
    b = _page([(2, 2, COUNT, (-30, 80, 20)), (4, 3, COUNT, (0, 10, 5))])
    assert page_hist_plan(b, "G", [(2, 2), (4, 2)]) is None  # a record count off by one (NEG)
    assert (
        page_hist_plan(b, "G", [(2, 3), (4, 2)]) is None
    )  # counts swapped: layer 2 spans two heads
    one_head = HEAD + b"\x00" + _record(0, 10, 5) * 3 + _record(0, 10, 5) * 2
    assert page_hist_plan(one_head, "G", [(2, 3), (4, 2)]) is None  # two layers under ONE head
    mixed = HEAD + b"\x00" + _record(0, 10, 5) + _record(0, 20, 5)
    assert page_hist_plan(mixed, "G", [(2, 2)]) is None  # one layer, two triples
    assert page_hist_plan(b"", "G", [(2, 1)]) is None


# --- the layer rule -----------------------------------------------------------------------------

BINS = (-30.0, 80.0, 20.0)


def _fig(
    layer: int = 2, x: tuple[float, float] = (-30.0, 90.0), frame: Any = None
) -> dict[str, Any]:
    return {
        "name": "G",
        "layer": layer,
        "x_from": x[0],
        "x_to": x[1],
        "frame": frame or _FRAME_STRIP,
    }


_FRAME_SCATTER = {"left": 0, "top": 0, "right": 100, "bottom": 60}
_FRAME_STRIP = {"left": 0, "top": 70, "right": 100, "bottom": 100}
_FRAME_INSET = {"left": 40, "top": 10, "right": 90, "bottom": 50}


class _Book:
    def __init__(self, cols: dict[str, list[float]]) -> None:
        names = list(cols)
        self.metadata = {"origin_book": "Book1", "origin_column_names": names, "x_column_name": "A"}
        self.time = np.arange(len(cols[names[0]]), dtype=float)
        self.values = np.array([cols[n] for n in names], dtype=float).T


def _run(
    values: list[float],
    *,
    height: int | None = 0,
    fig: dict[str, Any] | None = None,
    page: list[dict[str, Any]] | None = None,
    plan: Any = "ok",
    triple: tuple[float, float, float] = BINS,
) -> tuple[Any, str | None]:
    fig = fig or _fig()
    cache: dict[str, Any] = {"layers": {"G": [(2, 1)]}}
    cache["G"] = {2: (triple, height)} if plan == "ok" else plan
    page = page if page is not None else [{"name": "G", "layer": 1, "frame": _FRAME_SCATTER}, fig]
    curves = [{"book": "Book1", "x": "", "y": "B", "plotType": "histogram"}]
    return layer_hist_bins(b"", "G", page, fig, curves, [_Book({"B": values})], cache)


def test_a_proven_layer_gets_the_bins_the_specimens_prove() -> None:
    bins, why = _run([-30, -10, 10, 30, 50, 80])
    assert why is None
    assert bins == {
        "begin": -30.0,
        "end": 80.0,
        "width": 20.0,
        "closed": "left",
        "lastBin": "full",
        "norm": "count",
    }
    assert _run([1.0], height=1)[0]["norm"] == "probability"  # type: ignore[index]
    assert _run([1.0], height=2)[0]["norm"] == "density"  # type: ignore[index]


def test_the_bins_are_what_the_export_draws() -> None:
    bins, _ = _run([-30, -10, 10, 30, 50, 80])
    spec = hist_spec(bins)
    edges, heights = hist_counts(np.array([-30, -10, 10, 30, 50, 80.0]), spec)
    np.testing.assert_allclose(edges, [-30, -10, 10, 30, 50, 70, 90])
    np.testing.assert_allclose(heights, [1, 1, 1, 1, 1, 1])


def test_an_unproven_height_keeps_the_layer_out() -> None:
    assert _run([1.0], height=None) == (None, HISTOGRAM_HEIGHT_UNPROVEN)
    assert _run([1.0], height=5) == (None, HISTOGRAM_HEIGHT_UNPROVEN)


def test_the_layer_axis_clips_the_full_bins_and_need_not_equal_them() -> None:
    """Origin draws the FULL bins and the layer's own (hand-set) axis clips them (F-266): the saved
    triple is what Origin draws, so an axis narrower or wider than the edges still draws."""
    for x in [(-30.0, 80.0), (-30.0, 70.0), (-40.0, 90.0), (0.0, 50.0), (-30.0, 90.0)]:
        bins, why = _run([1.0], fig=_fig(x=x))
        assert why is None and bins is not None, x
        assert bins["end"] == 80.0  # the bins are the file's, never the axis
    assert _run([1.0], fig=_fig(x=(90.0, 120.0))) == (None, HISTOGRAM_AXIS_DIFFERS)  # shows no bin
    assert _run([1.0], fig=_fig(x=(-80.0, -30.0))) == (None, HISTOGRAM_AXIS_DIFFERS)  # NEG
    assert _run([1.0], fig={**_fig(), "x_from": None})[1] == HISTOGRAM_AXIS_DIFFERS  # undecoded
    assert _run([1.0], fig=_fig(x=(5.0, 5.0)))[1] == HISTOGRAM_AXIS_DIFFERS  # no range


def test_a_layer_inside_one_parent_frame_is_an_inset_and_is_drawn_there() -> None:
    inset = _fig(frame=_FRAME_INSET)
    page = [{"name": "G", "layer": 1, "frame": _FRAME_SCATTER}, inset]
    bins, why = _run([1.0], fig=inset, page=page)
    assert why is None and bins is not None  # placed by the stage inside its parent (F-265)
    strip = _fig()  # a strip below the scatter is tiled
    assert _run([1.0], fig=strip)[1] is None


def test_an_inset_that_cannot_be_placed_stays_out() -> None:
    """NEG: nested, doubly contained, partly overlapping and equal-framed layers; a frameless one
    keeps its page reason."""
    scatter = {"name": "G", "layer": 1, "frame": _FRAME_SCATTER}
    inset = _fig(frame=_FRAME_INSET)
    hist = (None, HISTOGRAM_INSET_NOT_PLACED)
    nest = {"name": "G", "layer": 3, "frame": {"left": 30, "top": 5, "right": 95, "bottom": 55}}
    assert _run([1.0], fig=inset, page=[scatter, nest, inset]) == hist  # inside two frames
    cross = _fig(frame={"left": 60, "top": 30, "right": 130, "bottom": 80})
    assert _run([1.0], fig=cross, page=[scatter, cross]) == hist  # partly overlapping
    same = _fig(frame=_FRAME_SCATTER)  # an equal frame is not a place of its own
    assert _run([1.0], fig=same, page=[scatter, same]) == hist
    bare = {**_fig(), "frame": None}
    # no decoded frame is no inset: nothing drawn, and the page's own reason stands
    # (`stat_layer_in_multi_layer_page`, test_io_origin_opju_stat_plots)
    assert _run([1.0], fig=bare, page=[scatter, bare]) == (None, None)
    big = _fig(frame={"left": 5, "top": 5, "right": 95, "bottom": 55})  # fills its host
    assert _run([1.0], fig=big, page=[scatter, big]) == hist


@pytest.mark.parametrize(
    "values",
    [
        [],  # empty column
        [float("nan")],  # no finite value
        [-31.0, 0.0],  # below begin
        [0.0, 91.0],  # beyond the last edge
        [0.0, 90.0],  # exactly ON the final edge (closure there is untested)
    ],
)
def test_a_column_the_bins_cannot_hold_keeps_the_layer_out(values: list[float]) -> None:
    assert _run(values) == (None, None)


def test_no_plan_or_another_layer_keeps_the_page_reason() -> None:
    assert _run([1.0], plan=None) == (None, None)
    assert _run([1.0], fig=_fig(layer=4))[0] is None  # the plan holds layer 2 only


def test_the_page_cache_counts_the_histogram_curves_of_every_layer_that_holds_any() -> None:
    hist = {"x": "", "plotType": "histogram"}
    figs = [
        {"name": "G", "layer": 1, "curves": [{"x": "A", "y": "B"}]},
        {"name": "G", "layer": 2, "curves": [hist, hist]},
        {"name": "G", "layer": 3, "curves": [hist, {"x": "A"}]},  # mixed with an XY curve
        {"name": "Solo", "layer": 1, "curves": [hist]},  # a single-layer page is the Stat Stage's
    ]
    # the mixed layer's histogram curve has a record on the page too (F-269): counted, never drawn
    assert hist_page_layers(figs) == {"layers": {"G": [(2, 2), (3, 1)]}}


def test_a_mixed_layers_records_let_the_pure_layers_of_the_page_resolve(page_at_zero: None) -> None:
    """F-269: layer 3 mixes a step line with one histogram (its record is on the page); counted, the
    page's 3 records equal its 3 histogram curves and the pure layer 2 resolves. NEG: left out
    of the count, the same page has no plan."""
    b = _page([(2, 2, COUNT, (-30, 80, 20)), (3, 1, COUNT, (-30, 80, 20))])
    figs = [
        {"name": "G", "layer": 2, "curves": [{"x": "", "plotType": "histogram"}] * 2},
        {"name": "G", "layer": 3, "curves": [{"x": "", "plotType": "histogram"}, {"x": "A"}]},
        {"name": "G", "layer": 1, "curves": [{"x": "A", "y": "B"}]},
    ]
    layers = hist_page_layers(figs)["layers"]["G"]
    assert page_hist_plan(b, "G", layers) is not None
    assert page_hist_plan(b, "G", [(2, 2)]) is None


# --- realdata: the hist_layer specimens (Origin 2026b, COM) --------------------------------------


def _specimens() -> Path:
    return (
        Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
        / "hist_layer"
    )


#: round-4 specimens whose DataHeight block is a shape NO reader proves (F-282): Begin -5 alone
#: (``14 14 98 00 10 40``) and AutoBin 1 with a data height (``03 1a 00 05 ...``). The reader must
#: refuse them, so the realdata test asserts ``None`` for these instead of a value.
_UNPROVEN = frozenset({"begin_m5", "autobin_small_prob", "autobin_on_prob"})


def _variants() -> list[str]:
    root = _specimens()
    if not root.is_dir():
        return []
    return sorted(
        d.name
        for d in root.iterdir()
        if d.is_dir()
        and (d / "specimen.opju").is_file()
        and (d / "oracle.json").is_file()
        and not d.name.startswith("_")
    )


@pytest.mark.realdata
@pytest.mark.parametrize("variant", _variants() or ["<no specimens>"])
def test_the_specimens_data_height_and_counts_are_origins(variant: str) -> None:
    root = _specimens() / variant
    if not (root / "specimen.opju").is_file():
        pytest.skip("hist_layer specimens are local-only")
    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.opju_marginal_bins import _column, strip_bin_records

    b = (root / "specimen.opju").read_bytes()
    oracle = json.loads((root / "oracle.json").read_text("utf-8"))["readback"]
    heads = mod._heads(b, (0, len(b)))
    recs = strip_bin_records(b, (0, len(b)))
    assert recs, "the plot records carry the bin triple"
    first = b.find(mod._RECORD)
    owner = [h for h in heads if h < first]
    assert owner, "the histogram layer's node block opens before its first plot record"
    width = recs[0][2]
    height = data_height(b, owner[-1], width)  # the block that owns the records, not the scatter's
    if variant in _UNPROVEN:
        assert height is None  # NEG: fail closed on a shape nothing proves
        return
    assert height is not None
    if (
        oracle.get("data_height") is not None
    ):  # Origin's own read-back (SPEC); the count variants are the NEG
        assert height == int(oracle["data_height"])
    if "freq_B" not in oracle:
        return
    _, books = read_origin_project_all(root / "specimen.opju", raw=b)
    for col, key in (("B", "freq_B"), ("C", "freq_C"), ("D", "freq_D")):
        values = _column(books, "Book1", col) if _column(books, "Book1", col) is not None else None
        if values is None or not oracle.get(key, {}).get("ok"):
            continue
        begin, end, width = recs[0]
        spec = hist_spec(
            {"begin": begin, "end": end, "width": width, "closed": "left", "lastBin": "full"}
        )
        edges, counts = hist_counts(values, spec)
        want = [row[2] for row in oracle[key]["rows"]]
        np.testing.assert_array_equal(counts, want)  # Origin's own freqcounts, bin for bin
        np.testing.assert_allclose(edges[1:], [row[1] for row in oracle[key]["rows"]])


# --- realdata: SOP_meas (the drawn bars' edges are the oracle's x ranges) ---------------------


def _sop() -> Path:
    return (
        origin_corpus_dir()
        / "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    )


@pytest.mark.realdata
def test_sop_meas_drawn_histogram_layers_sit_on_the_oracle_axis() -> None:
    path = _sop()
    if not has_project(path):
        pytest.skip("SOP_meas is local-only")
    oracle_file = origin_corpus_dir() / "ground_truth_public" / "axis_ranges.json"
    if not oracle_file.is_file():
        pytest.skip("axis oracle is local-only")
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    key = "origin/public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    oracle = json.loads(oracle_file.read_text("utf-8"))["files"][key]
    raw = path.read_bytes()
    primary, all_books = read_origin_project_all(path, raw=raw)
    books = drop_empty_library_books(all_books)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    drawn = [f for f in figs if any(c.get("histBins") for c in f.get("curves") or [])]
    assert drawn, "some SOP_meas histogram layers are proven"
    for f in drawn:
        layers = {int(layer["layer"]): layer for layer in oracle[f["name"]]["layers"]}
        axis = layers[int(f["layer"])]
        assert f["x_from"] == pytest.approx(axis["x_from"])  # the panel's axis is the oracle's
        assert f["x_to"] == pytest.approx(axis["x_to"])
        for c in f["curves"]:
            edges = hist_edges(hist_spec(c["histBins"]))
            assert edges[0] < axis["x_to"] and edges[-1] > axis["x_from"]  # shows a bin
        assert f["frame"]
    # the clipped ones (axis ends inside the bins) are drawn: Origin's axis clips the full bins
    clipped = [
        f for f in drawn if f["x_to"] < hist_edges(hist_spec(f["curves"][0]["histBins"]))[-1] - 1e-9
    ]
    assert clipped, "SOP_meas holds layers whose hand-set axis ends inside the last bin"
    omitted = {
        o["reason"]
        for f in figs
        for o in f.get("curve_sheet_omitted") or []
        if o["reason"]
        in (HISTOGRAM_INSET_NOT_PLACED, HISTOGRAM_AXIS_DIFFERS, HISTOGRAM_HEIGHT_UNPROVEN)
    }
    assert HISTOGRAM_HEIGHT_UNPROVEN not in omitted  # every SOP_meas DataHeight is read (F-281)
    insets = {f["name"]: sum(1 for c in f["curves"] if c.get("histBins")) for f in drawn}
    assert insets["Graph3"] == 6 and insets["Graph36"] == 11  # the BinSize-5 insets now draw
    assert HISTOGRAM_AXIS_DIFFERS not in omitted  # no SOP_meas axis misses every bin


def test_an_unnamed_page_and_a_page_without_histogram_layers_keep_the_page_reason() -> None:
    cache = hist_page_layers([])  # nothing recorded: the plan is empty, never a KeyError
    fig = _fig()
    curves = [{"book": "Book1", "x": "", "y": "B", "plotType": "histogram"}]
    page = [{"name": "G", "layer": 1, "frame": _FRAME_SCATTER}, fig]
    assert layer_hist_bins(b"", "G", page, fig, curves, [], cache) == (None, None)


def _oracle_json() -> Path:
    root = os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35"
    return Path(root) / "hist_bins_oracle" / "hist_bins.json"


@pytest.mark.realdata
def test_every_read_corpus_data_height_equals_the_com_oracle() -> None:
    """DataHeight of each layer the reader reads equals Origin's live read-back (COM): F-281."""
    oracle_file = _oracle_json()
    if not oracle_file.is_file() or not origin_corpus_dir().is_dir():
        pytest.skip("hist_bins oracle / corpus are local-only")
    oracle = json.loads(oracle_file.read_text("utf-8"))
    read = 0
    for rel, rec in oracle.items():
        if rel == "_meta" or rec.get("status") != "ok" or not rec.get("pages"):
            continue
        path = origin_corpus_dir() / rel
        if not path.is_file():
            continue
        b = path.read_bytes()
        for page, pg in rec["pages"].items():
            layers = sorted(pg["layers"].values(), key=lambda ly: int(ly["index"]))
            plan = page_hist_plan(
                b, page, [(int(ly["index"]), int(ly["n_hist_plots"])) for ly in layers]
            )
            for ly in layers:
                live = (ly.get("histogram") or {}).get("DataHeight")
                got = (plan or {}).get(int(ly["index"]))
                if got is None or got[1] is None or live is None:
                    continue
                assert got[1] == int(live), (rel, page, ly["index"])
                read += 1
    assert read > 0
