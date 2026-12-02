"""``hist_bins_oracle`` / ``hist_bins_compare`` without Origin: out-path guard, recipe, shapes."""

from __future__ import annotations

import re
import sys
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import hist_bins_compare as cmp  # noqa: E402
import hist_bins_oracle as oracle  # noqa: E402


def test_out_inside_the_repo_or_the_corpus_is_refused() -> None:
    with pytest.raises(SystemExit):
        oracle.refuse_out(ROOT / "scratch")
    with pytest.raises(SystemExit):
        oracle.refuse_out(ROOT.parent / "test-data" / "x") if (
            ROOT.parent / "test-data"
        ).exists() else oracle.refuse_out(ROOT / "x")
    oracle.refuse_out(Path.home() / "origin_specimens_w35")  # outside both: allowed


def test_the_origin_c_files_define_what_the_tool_calls() -> None:
    sources = {n: (TOOLS / n).read_text(encoding="utf-8") for n in oracle.TOOLS_C}
    for fn in ("qz_hl_types", "qz_lhist_file"):
        assert any(re.search(rf"\b{fn}\(", t) for t in sources.values())
    code = (TOOLS / "hist_bins_oracle.py").read_text(encoding="utf-8").split('"""')[2]
    for banned in ("ApplicationSI", "Dispatch(", "plottreemapm", ".SaveAs", "doc -s", "Save("):
        assert banned not in code, banned


def test_parsers() -> None:
    assert oracle.parse_types("219;219;") == [219, 219]
    assert oracle.parse_types("ERR layer") == []
    node = {"/BinBegin": "-5|-5", "/BinEnd": "40|40", "/BinSize": "x|--", "/Other": "1|1"}
    assert oracle.parse_node(node) == {"BinBegin": -5.0, "BinEnd": 40.0, "BinSize": None}


class FakeSession:
    def __init__(self, types: str) -> None:
        self.types = types

    def lts(self, expr: str) -> str:
        return self.types

    def ltn(self, expr: str) -> float:
        return {"layer.x.from": -30.0, "layer.x.to": 80.0}[expr]


def test_a_layer_without_a_219_plot_is_not_recorded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        oracle, "dump_hist", lambda *_a: {"/BinBegin": "-30|-30", "/DataHeight": "0|0"}
    )
    assert oracle.read_layer(FakeSession("201;201;"), "G", 1, tmp_path) is None
    rec = oracle.read_layer(FakeSession("201;219;219;"), "G", 2, tmp_path)
    assert rec is not None
    assert (rec["index"], rec["n_plots"], rec["n_hist_plots"]) == (1, 3, 2)
    assert rec["histogram"] == {"BinBegin": -30.0, "DataHeight": 0.0}
    assert (rec["x_from"], rec["x_to"]) == (-30.0, 80.0)


def _layer(index: int, n: int, begin: float = -30.0, end: float = 80.0, w: float = 20.0) -> Any:
    h = {"BinBegin": begin, "BinEnd": end, "BinSize": w}
    return {"index": index, "n_hist_plots": n, "histogram": h}


def test_records_are_attributed_in_layer_order_and_compared() -> None:
    recs = [(-30.0, 80.0, 20.0)] * 3 + [(0.0, 10.0, 1.0)]
    layers = [_layer(1, 3), _layer(2, 1, 0.0, 10.0, 1.0)]
    saved = cmp.attribute(recs, layers)
    assert saved == {"1": (-30.0, 80.0, 20.0), "2": (0.0, 10.0, 1.0)}
    assert cmp.same(saved["1"], cmp.live_triple(layers[0]))  # type: ignore[arg-type]
    assert not cmp.same((-30.0, 80.0, 10.0), cmp.live_triple(layers[0]))  # type: ignore[arg-type]


def test_a_record_count_mismatch_is_unattributed_never_guessed() -> None:
    out = cmp.attribute([(0.0, 1.0, 1.0)], [_layer(0, 2)])
    assert isinstance(out["0"], str) and out["0"].startswith("unattributed")
    differ = cmp.attribute([(0.0, 1.0, 1.0), (0.0, 2.0, 1.0)], [_layer(0, 2)])
    assert differ["0"] == "records of one layer differ"


def test_a_missing_live_value_gives_no_triple() -> None:
    assert cmp.live_triple({"histogram": {"BinBegin": 1.0, "BinEnd": None, "BinSize": 1.0}}) is None
