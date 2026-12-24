"""Tick names an ``.opju`` axis takes from a worksheet dataset it does not plot (F-1321, F-1322),
and the axis title objects Origin does not have (F-1320).

Synthetic shapes run in CI; the ``realdata`` anchors read the corpus in place and compute their
expectations at run time.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import opju_axis_frames
from quantized.io.origin_project import opju_label_dataset as mod
from quantized.io.origin_project.opju_label_dataset import (
    REFS_KEY,
    apply_label_datasets,
    label_refs_of_records,
)

SIDE = b"\xf7\xff"


def _rec(side: bool, kind: int = 0, cid: int = 0) -> bytes:
    r = bytearray(519)
    r[15:17] = SIDE if side else b"\x12\x00"
    r[35:37] = cid.to_bytes(2, "little")
    r[37] = kind
    return bytes(r)


def _recs(x: tuple[int, int] = (0, 0), y: tuple[int, int] = (0, 0)) -> list[bytes]:
    recs = [_rec(False)] * 12
    for i in (2, 4, 8, 10):
        recs[i] = _rec(True)
    recs[2] = _rec(True, *x)
    recs[8] = _rec(True, *y)
    return recs


def test_a_dataset_type_reads_its_id_per_axis() -> None:
    assert label_refs_of_records(_recs(y=(1, 20))) == {REFS_KEY: {"y": [1, 20]}}
    assert label_refs_of_records(_recs(x=(10, 1), y=(1, 7))) == {
        REFS_KEY: {"x": [10, 1], "y": [1, 7]}
    }
    assert label_refs_of_records(_recs(x=(0x10 | 1, 3)))[REFS_KEY] == {
        "x": [1, 3]
    }  # numFormat bits


@pytest.mark.parametrize("kind", [0, 2, 6, 13, 15])
def test_other_label_types_and_a_zero_id_read_nothing(kind: int) -> None:
    assert label_refs_of_records(_recs(x=(kind, 5))) == {}
    assert label_refs_of_records(_recs(x=(1, 0))) == {}


def test_a_layer_that_is_not_the_2d_shape_reads_nothing() -> None:
    assert label_refs_of_records(_recs(y=(1, 20))[:11]) == {}
    bad = _recs(y=(1, 20))
    bad[4] = _rec(False)
    assert label_refs_of_records(bad) == {}


def _sheet(book: str, text: dict[str, list[str]], **extra: Any) -> Any:
    meta = {"origin_book": book, "origin_text_columns": text, "origin_column_names": [], **extra}
    return SimpleNamespace(metadata=meta, time=np.arange(3.0), values=np.zeros((3, 0)))


def _run(
    figs: list[dict[str, Any]], sheets: list[Any], ids: dict[int, tuple[str, str]], monkeypatch: Any
) -> list[dict[str, Any]]:
    monkeypatch.setattr(mod, "opju_pages", lambda b: [])
    monkeypatch.setattr(mod, "column_id_table", lambda b, p: SimpleNamespace(ids=ids))
    return apply_label_datasets(figs, b"", sheets)


def _fig(refs: dict[str, list[int]], curves: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    cv = curves if curves is not None else [{"book": "C0", "x": "A", "y": "B"}]
    return {"name": "Figure", REFS_KEY: refs, "curves": cv}


def test_type_one_names_the_ticks_by_row_and_the_scratch_is_dropped(monkeypatch: Any) -> None:
    sheets = [_sheet("yLabels", {"B": ["low", "mid", "high", "", ""]})]
    out = _run([_fig({"y": [1, 20]})], sheets, {20: ("yLabels", "B")}, monkeypatch)
    assert out[0]["tick_names"] == {"y": ["low", "mid", "high"]}
    assert REFS_KEY not in out[0]


def test_type_ten_names_the_distinct_values_in_order_of_first_appearance(monkeypatch: Any) -> None:
    sheets = [_sheet("Book1", {"A": ["a", "a", "b", "b", "c"]})]
    fig = _fig({"x": [10, 1]}, [{"book": "Book1", "x": "", "y": "A"}])
    out = _run([fig], sheets, {1: ("Book1", "A")}, monkeypatch)
    assert out[0]["tick_names"] == {"x": ["a", "b", "c"]}


def test_type_ten_names_nothing_from_a_numeric_dataset(monkeypatch: Any) -> None:
    """mcm ``Graph26``: ``DatasetName`` is the numeric column E (1, 2, 3, 4) and Origin's picture
    prints ``R NR R NR`` from column D: a numeric index dataset is not the label text (F-1362)."""
    book = SimpleNamespace(
        metadata={"origin_book": "Book26", "origin_column_names": ["E"], "x_column_name": "A"},
        time=np.arange(4.0),
        values=np.array([[1.0], [2.0], [3.0], [4.0]]),
    )
    fig = _fig({"x": [10, 5]}, [{"book": "Book26", "x": "", "y": "F"}])
    out = _run([fig], [book], {5: ("Book26", "E")}, monkeypatch)
    assert "tick_names" not in out[0]


def test_the_axis_own_plotted_column_is_the_text_axis_already_drawn(monkeypatch: Any) -> None:
    sheets = [_sheet("Book1", {"A": ["a", "b"]})]
    fig = _fig({"x": [1, 1]}, [{"book": "Book1", "x": "A", "y": "B"}])
    assert "tick_names" not in _run([fig], sheets, {1: ("Book1", "A")}, monkeypatch)[0]


@pytest.mark.parametrize(
    "cells",
    [["a", "", "c"], [""], ["x" * 101], [str(i) for i in range(51)]],
)
def test_an_empty_cell_inside_a_long_or_oversized_list_reads_nothing(
    cells: list[str], monkeypatch: Any
) -> None:
    out = _run([_fig({"y": [1, 2]})], [_sheet("L", {"B": cells})], {2: ("L", "B")}, monkeypatch)
    assert "tick_names" not in out[0]


def test_unresolved_multisheet_hidden_and_curveless_pages_read_nothing(monkeypatch: Any) -> None:
    one = [_sheet("L", {"B": ["a", "b"]})]
    two = [_sheet("L", {"B": ["a"]}), _sheet("L@2", {"B": ["b"]})]
    ids = {2: ("L", "B")}
    assert "tick_names" not in _run([_fig({"y": [1, 9]})], one, ids, monkeypatch)[0]
    assert "tick_names" not in _run([_fig({"y": [1, 2]})], two, ids, monkeypatch)[0]
    hid = {**_fig({"y": [1, 2]}), "tick_labels_hidden": ["y"]}
    assert "tick_names" not in _run([hid], one, ids, monkeypatch)[0]
    assert "tick_names" not in _run([_fig({"y": [1, 2]}, [])], one, ids, monkeypatch)[0]


def test_a_numeric_dataset_gives_its_values_as_text(monkeypatch: Any) -> None:
    book = SimpleNamespace(
        metadata={"origin_book": "N", "origin_column_names": ["B"], "x_column_name": "A"},
        time=np.array([-20.0, 0.0, 25.0]),
        values=np.array([[1.5], [2.0], [np.nan]]),
    )
    out = _run([_fig({"y": [1, 4]})], [book], {4: ("N", "B")}, monkeypatch)
    assert out[0]["tick_names"] == {"y": ["1.5", "2"]}


# --- F-1320: an axis title object the layer does not hold ---------------------------------------


def _obj(name: str) -> bytes:
    head = bytes([0x82, 0x01, 0xF9, 0x8A, 0x04, 0x10, 0, 0, 0x02, 0x80, len(name)]) + name.encode()
    return head + b"\x00" * 40


def _absent(*names: str) -> frozenset[str]:
    b = b"".join(_obj(n) for n in names)
    return opju_axis_frames.absent_axis_titles(b, 0, len(b))


def test_a_missing_title_object_is_absent_where_others_stand() -> None:
    assert _absent("XB", "YR", "XT") == {"y"}
    assert _absent("YL", "XT") == {"x", "y2"}
    assert _absent("XB", "YL", "YR") == frozenset()


def test_a_window_with_no_title_object_claims_nothing() -> None:
    assert _absent() == frozenset()


# --- realdata anchors ---------------------------------------------------------------------------


def _public(*parts: str) -> Path:
    return origin_corpus_dir() / "public" / Path(*parts)


def _figures(path: Path) -> list[dict[str, Any]]:
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools" / "plot_corpus"))
    from score_import import import_specimen

    return import_specimen(path)[1]


@pytest.mark.realdata
def test_realdata_sm_x1_names_its_y_ticks_and_has_no_y_title() -> None:
    root = next(_public().glob("Linfeng12321_*/figures/sm/sm_X1_valid.opju"), None)
    if root is None:
        pytest.skip("corpus absent")
    fig = next(f for f in _figures(root) if f["name"] == "Figure")
    names = fig["tick_names"]["y"]
    assert len(names) == 9 and names[0] == "SmolLM2 1.7B Ceil" and names[-1] == "Qwen3 4B C0"
    assert fig["y_title_hidden"] is True and fig["y_title"] == ""


@pytest.mark.realdata
def test_realdata_soil_graph1_violin_is_named_by_its_depth_ranges() -> None:
    path = next(_public().glob("2021555811-hub_*/origin/soil deep.opju"), None)
    if path is None:
        pytest.skip("corpus absent")
    fig = next(f for f in _figures(path) if f["name"] == "Graph1")
    assert fig["tick_names"] == {"x": ["0\u201310 cm", "10\u201330 cm", ">30 cm"]}


@pytest.mark.realdata
def test_realdata_sop_graph5a_is_a_grouped_bar_chart_on_index_positions() -> None:
    path = next(_public().glob("Techboyjohnny-98_*/*/SOP_meas.opju"), None)
    if path is None:
        pytest.skip("corpus absent")
    fig = next(f for f in _figures(path) if f["name"] == "Graph5A")
    assert fig.get("bar_layout") == "grouped"
    assert all(c.get("plotType") == "column" for c in fig["curves"])


@pytest.mark.realdata
def test_realdata_every_title_we_call_absent_is_absent_in_origin() -> None:
    """Origin's own ``exist`` read-back (axis-title oracle): an axis this reader newly calls
    hidden because its title object is missing is an object Origin does not have."""
    from quantized.io.origin_project import figures_opju

    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    oracle_path = root / "axis_title_oracle" / "axis_titles.json"
    if not oracle_path.is_file():
        pytest.skip("axis-title oracle absent")
    oracle = json.loads(oracle_path.read_text(encoding="utf-8"))
    corpus = origin_corpus_dir()
    checked = 0
    for rel, entry in oracle.items():
        path = corpus / rel
        if rel == "_meta" or entry.get("status") != "ok" or not path.is_file():
            continue
        pages = {p.get("name"): p for p in entry["pages"] if "layers" in p}
        for fig in figures_opju.extract_figures_opju(path.read_bytes()):
            layers = pages.get(fig["name"], {}).get("layers", [])
            if fig["layer"] - 1 >= len(layers):
                continue
            for axis, obj in (("x", "xb"), ("y", "yl"), ("y2", "yr")):
                if fig.get(f"{axis}_title_hidden") is True:
                    got = layers[fig["layer"] - 1][obj]
                    shown = got.get("show") and str(got.get("text") or "").strip()  # blank: none
                    assert not shown, (rel, fig["name"], fig["layer"], axis)
                    checked += 1
    assert checked or not any(k != "_meta" for k in oracle)
