"""A box page's own settings read from its layer's node block (ledger F-600 to F-609).

Synthetic: the anchors of ``opju_stat_box_settings`` built byte by byte (no Origin bytes). Realdata
(skipped without the local folders): the box specimens Origin built with ONE setting changed,
and the
corpus judged against Origin's own read-back with 0 wrong.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_box_settings import (
    BOX_NODE_HEAD,
    apply_stat_box_settings,
    box_settings,
)

TOOLS = Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"


def _region(
    wr: int = 6,
    br: int = 2,
    v: int = 0x42,
    w: int = 0,
    coeff: bytes = b"\x15\xf8",
    enable: int | None = 0x04,
) -> bytes:
    before = b"\x09\x09" + bytes([0x12, 0x02, wr, br, 0x00]) + b"\x7b\x14" * 3 + coeff
    before += b"\x20\x00\x4e" + bytes([v, w]) + b"\x00\x60\x00"
    after = b"\x29\x01\x00" * 4
    if enable is not None:
        after += bytes([enable, 0x12, 0x03, 0x11, 0x00])
    return b"\xaa" * 20 + before + BOX_NODE_HEAD + after + b"\xbb" * 20


def test_plain_box_reads_every_setting_it_proves() -> None:
    got = box_settings(_region(), 1)
    assert got is not None
    assert got["whisker"] == 6 and got["box_range"] == 2
    assert got["outliers"] is True and got["box_type"] == 0
    assert got["whisker_coeff"] == 1.5 and got["mean"] is True


@pytest.mark.parametrize("wr", [0, 4, 5, 7])
def test_whisker_range_is_the_plain_byte(wr: int) -> None:
    got = box_settings(_region(wr=wr), 1)
    assert got is not None and got["whisker"] == wr


def test_outliers_is_bit_0x40_and_the_box_type_follows_the_flag_bits() -> None:
    assert box_settings(_region(v=0x02), 1)["outliers"] is False  # type: ignore[index]
    assert box_settings(_region(v=0x06), 1)["box_type"] == 2  # type: ignore[index]
    assert box_settings(_region(v=0x26, w=0x00), 1)["box_type"] == 3  # type: ignore[index]
    assert box_settings(_region(v=0x26, w=0x10), 1)["box_type"] == 4  # type: ignore[index]
    assert box_settings(_region(v=0x02, w=0x08), 1)["box_type"] == 1  # type: ignore[index]


def test_coefficient_of_one_and_unknown_shapes() -> None:
    assert box_settings(_region(coeff=b"\x15\xf0"), 1)["whisker_coeff"] == 1.0  # type: ignore[index]
    assert "whisker_coeff" not in (box_settings(_region(coeff=b"\x15\x88"), 1) or {})


def test_ambiguous_or_unproven_enable_bytes_read_no_mean() -> None:
    for enable in (0x1F, 0x20, 0x80, None):
        assert "mean" not in (box_settings(_region(enable=enable), 1) or {})


def test_two_node_blocks_or_none_read_nothing() -> None:
    assert box_settings(_region() + _region(), 1) is None
    assert box_settings(b"\x00" * 300, 1) is None


def test_two_anchors_of_one_kind_read_nothing_of_that_kind() -> None:
    twice = b"\x12\x02\x06\x02\x00" * 2
    reg = twice + b"\x20\x00\x4e\x42\x00" + BOX_NODE_HEAD + b"\x04\x12\x03"
    got = box_settings(reg, 1)
    assert got is not None and "whisker" not in got and got["outliers"] is True


def test_apply_leaves_other_kinds_and_unnamed_figures_alone() -> None:
    figs = [
        {"name": "G", "curves": [{"plotType": "violin"}]},
        {"name": "", "curves": [{"plotType": "box"}]},
        {"name": "H", "curves": [{"plotType": "box"}]},
        {"name": "H", "curves": [{"plotType": "box"}]},
    ]
    assert apply_stat_box_settings(figs, b"") == figs


# ---- realdata -----------------------------------------------------------------------------------


def _specimens() -> Path | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    folder = root / "box_settings" / "box"
    return folder if folder.is_dir() else None


def _read(name: str) -> dict[str, object] | None:
    folder = _specimens()
    if folder is None:
        pytest.skip("box specimens are local only")
    path = folder / name / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"specimen {name} missing")
    data = path.read_bytes()
    span = page_span(data, "Graph1")
    assert span is not None
    return box_settings(data[span[0] : span[1]], 2)


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("name", "key", "want"),
    [
        ("control", "outliers", True),
        ("outliers_0", "outliers", False),
        ("whisker_range_0", "whisker", 0),
        ("whisker_range_4", "whisker", 4),
        ("whisker_range_5", "whisker", 5),
        ("whisker_range_7", "whisker", 7),
        ("box_range_3", "box_range", 3),
        ("box_type_1", "box_type", 1),
        ("box_type_2", "box_type", 2),
        ("box_type_3", "box_type", 3),
        ("box_type_4", "box_type", 4),
        ("mean_on", "mean", True),
        ("max_on", "mean", True),
        ("interpolate_0", "quantile", None),  # an explicit rule: not the default
        ("interpolate_3", "quantile", None),
        ("control", "quantile", "default"),
    ],
)
def test_specimen_with_one_setting_changed_reads_back(name: str, key: str, want: object) -> None:
    got = _read(name)
    assert got is not None
    assert got.get(key) == want


@pytest.mark.realdata
def test_specimens_with_the_setting_gone_or_ambiguous_claim_nothing() -> None:
    assert "mean" not in (_read("mean_off") or {})  # the enable byte is elided
    assert "outliers" not in (_read("box_type_5") or {})  # the shape changes: no anchor


@pytest.mark.realdata
def test_corpus_box_pages_agree_with_origins_readback() -> None:
    oracle = Path(
        os.environ.get("QZ_BOX_SETTINGS_ORACLE")
        or Path.home() / "origin_specimens_w35" / "box_settings_oracle" / "box_settings.json"
    )
    corpus = origin_corpus_dir()
    if not oracle.is_file() or not corpus.is_dir():
        pytest.skip("the box-settings oracle and the corpus are local only")
    sys.path.insert(0, str(TOOLS))
    try:
        from box_settings_judge import judge
    finally:
        sys.path.remove(str(TOOLS))
    count, covered, total = judge(json.loads(oracle.read_text(encoding="utf-8")), corpus)
    assert not [k for k in count if k.endswith("WRONG")], dict(count)
    assert covered >= 0.9 * total  # 636 of 670 plots when written
