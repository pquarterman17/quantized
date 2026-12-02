"""The ``04 a8 00`` specimens and tools (wave 36, round 4, ``hist-a8-specimen``), without Origin.

What the Origin 2026b specimens showed (local, ``hist_layer``): a histogram layer whose
``Histogram/BinSize`` is exactly 5 saves the entry ``04 a8 00 20 14 40`` where every other width
saves ``24 14 40``, whatever the bin begin, the AutoBin flag or the data; with a non-default
DataHeight the DataHeight entry comes FIRST. Here: the recipes toggle one thing, the byte
classifier and the tree-diff tool behave on synthetic bytes and dumps, the COM tool cannot reach
the owner's Origin, and ``--variant`` never rewrites an earlier specimen.
"""

from __future__ import annotations

import os
import re
import sys
from contextlib import nullcontext
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import hist_a8_bytes  # noqa: E402
import hist_a8_diff  # noqa: E402
import hist_a8_trees  # noqa: E402
import variant_data  # noqa: E402
import variant_recipes_hist as rh  # noqa: E402
import variant_specimens  # noqa: E402

HEAD = hist_a8_bytes._HEAD
BYNAME = {v.name: v for v in rh.HIST_LAYER.variants}
WIDTHS = {
    "size_0p5": 0.5,
    "size_1": 1,
    "size_2": 2,
    "size_3": 3,
    "size_4": 4,
    "size_6": 6,
    "size_7p5": 7.5,
    "size_8": 8,
    "size_10": 10,
    "size_15": 15,
    "size_25": 25,
    "size_50": 50,
}
ENTRY = bytes.fromhex("04a800201440")


def _block(entry: str) -> bytes:
    return b"\0" * 7 + HEAD + bytes.fromhex(entry) + b"\x08\x00\x00\x5c\x00" + b"\0" * 20


def test_the_classifier_tells_the_shapes_apart() -> None:
    cases = {
        "2f 01 00 01 00 2a 24 14 40": "count",
        "2f 01 00 01 00 2a 04 a8 00 20 14 40": "a8",
        "04 3d 00 2f 01 00 01 00 22 24 14 40": "height=1",
        "04 3d 00 2f 02 00 01 00 22 24 14 40": "height=2",
        # DataHeight first, then the entry in place of ``24`` (size_5_prob / size_5_density)
        "04 3d 00 2f 01 00 01 00 22 04 a8 00 20 14 40": "other",
        "2f 01 00 01 00 2a 04 a9 00 20 14 40": "other",
    }
    for entry, want in cases.items():
        b = _block(entry)
        assert hist_a8_bytes.classify(b, hist_a8_bytes.heads(b)[0]) == want, entry


def test_the_entry_replaces_the_24_flag_and_keeps_the_14_40_tail() -> None:
    count, a8 = hist_a8_bytes.COUNT, hist_a8_bytes.A8
    assert count.endswith(bytes.fromhex("24 14 40"))
    assert a8 == count[:6] + ENTRY


def test_every_width_variant_changes_only_the_width() -> None:
    for name, width in WIDTHS.items():
        v = BYNAME[name]
        assert any(f"BinSize={width}" in s for s in v.steps), name
        assert v.asked == {"bin_size": float(width)} and v.data is None and v.base is None
        assert not any("BinBegin" in s or "AutoBin" in s for s in v.steps)
    assert 5 not in WIDTHS.values()
    assert any("BinSize=5" in s for s in BYNAME["size_5"].steps)
    assert any("BinBegin=-5" in s for s in BYNAME["begin_m5"].steps)
    assert not any("BinSize" in s for s in BYNAME["begin_m5"].steps)
    assert any("AutoBin=1" in s for s in BYNAME["autobin_on"].steps)
    assert BYNAME["autobin_small"].data is not None and BYNAME["small_explicit"].data is not None


def test_a_redraw_ends_in_the_asked_data_height() -> None:
    for name, end in (("size_5_prob", 1), ("size_5_density", 2), ("autobin_on_prob", 1)):
        assert f"DataHeight={end}" in BYNAME[name].steps[-1]
        assert BYNAME[name].asked["data_height"] == float(end)
    assert "DataHeight=0" in BYNAME["size_5"].steps[-1]  # count last, like the first-wave base


def test_the_small_samples_span_minus_4_2_to_36_4() -> None:
    values = [v for col in variant_data.HIST_SMALL_SAMPLES for v in col]
    assert min(values) == -4.2 and max(values) == 36.4
    cols = variant_data.build_columns(variant_data.DataSpec("hist_small", 3))
    assert len(cols) == 4 and len({len(c) for c in cols}) == 1


def test_the_diff_lists_only_nodes_that_split_carriers_from_the_rest(tmp_path: Path) -> None:
    def dump(name: str, hist: str) -> None:
        d = tmp_path / name
        d.mkdir()
        (d / "hist.txt").write_text(hist, encoding="utf-8")

    for i in range(2):  # carriers agree on size 5; their ends differ (not a candidate)
        dump(f"carrier__A{i}_L0", f"/BinSize=5|5\n/BinEnd={40 + 5 * i}|{40 + 5 * i}")
    dump("noncarrier__B_L0", "/BinSize=10|10\n/BinEnd=90|90")
    dump("autobin0__C_L0", "/BinSize=20|20\n/BinEnd=90|90")
    groups: dict[str, list[dict[str, str]]] = {}
    for d in sorted(tmp_path.iterdir()):
        groups.setdefault(d.name.split("__")[0], []).append(hist_a8_diff.load(d))
    assert [k for k, _, _ in hist_a8_diff.candidates(groups)] == ["hist:/BinSize"]


def test_the_com_tool_is_owned_session_only_and_never_saves() -> None:
    text = (TOOLS / "hist_a8_trees.py").read_text(encoding="utf-8")
    assert "OriginSession(" in text
    assert not re.search(r"ApplicationSI|\bDispatch(Ex)?\(|plottreemapm\s*\(|\.Save\(", text)
    assert not re.search(r"doc\s+-s\b", text.split('"""', 2)[2])
    assert {g for _, g, _ in hist_a8_trees.TARGETS} == {"carrier", "noncarrier", "autobin0"}
    carriers = [p for _, g, ls in hist_a8_trees.TARGETS if g == "carrier" for p in ls]
    assert len(carriers) == 5 and ("Graph44", 0) in carriers


def test_the_variant_filter_leaves_earlier_specimens_alone(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    built: list[Path] = []

    def fake(session: Any, fam: Any, var: Any, dest: Path, base_tree: Any) -> dict[str, Any]:
        built.append(dest)
        return {"status": "ok", "family": fam.name, "variant": var.name}

    class _Session:
        def deadline(self, _seconds: float) -> Any:
            return nullcontext()

    monkeypatch.setattr(variant_specimens, "build_variant", fake)
    fam = rh.HIST_LAYER
    variant_specimens.run_family(
        fam,
        tmp_path,
        5.0,
        _Session(),  # type: ignore[arg-type]
        frozenset({"size_5"}),
    )
    assert [p.name for p in built] == ["_control", "size_5"]
    assert (tmp_path / fam.name / "manifest_partial.json").is_file()
    assert not (tmp_path / fam.name / "manifest.json").exists()
    assert not (tmp_path / fam.name / "base").exists()


# --- realdata: the Origin-built specimens (local only) ------------------------------------------


def _spec(name: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    p = root / "hist_layer" / name / "specimen.opju"
    if not p.is_file():
        pytest.skip("hist_layer specimens are local-only")
    return p


def _histogram_block(name: str) -> bytes:
    """The bytes from the LAST head (layer 2, the histogram) on."""
    b = _spec(name).read_bytes()
    return b[hist_a8_bytes.heads(b)[-1] :]


def _last_shape(name: str) -> str:
    b = _spec(name).read_bytes()
    return hist_a8_bytes.classify(b, hist_a8_bytes.heads(b)[-1])


@pytest.mark.realdata
def test_only_a_width_of_exactly_5_writes_the_entry() -> None:
    assert _last_shape("size_5") == "a8"  # SPEC
    for name in WIDTHS:  # NEG: twelve other widths
        assert _last_shape(name) == "count", name
    assert _last_shape("autobin_on") == "count"  # NEG: AutoBin alone
    # NEG: a begin of -5 alone writes its own entry, not this one
    assert _last_shape("begin_m5") == "other"
    assert ENTRY not in _histogram_block("begin_m5")[:60]


@pytest.mark.realdata
def test_the_entry_is_independent_of_the_begin_the_autobin_flag_and_the_data() -> None:
    for name in ("size_5", "bins_m5_5", "autobin_small", "small_explicit"):
        assert _last_shape(name) == "a8", name


@pytest.mark.realdata
def test_with_a_data_height_both_entries_are_written_height_first() -> None:
    for name, value in (("size_5_prob", 1), ("size_5_density", 2)):
        want = bytes.fromhex(f"043d002f{value:02x}0001002204a800201440")
        assert _histogram_block(name)[9:].startswith(want), name
