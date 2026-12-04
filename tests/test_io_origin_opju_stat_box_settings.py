"""A box layer's own settings read from its ``_BCO2`` block (ledger F-600 to F-609).

Synthetic: a ``_BCO2`` object built byte by byte (an LZ4 block of 546 bytes, no Origin bytes).
Realdata (skipped without the local folders): the box specimens Origin built with ONE setting
changed, and every box plot of the corpus judged against Origin's own read-back.
"""

from __future__ import annotations

import json
import os
import struct
import sys
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import opju_stat_box_settings as mod
from quantized.io.origin_project.opju_box_options import bco2_blocks, box_options
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_box_settings import (
    apply_stat_box_settings,
    page_box_layers,
)

TOOLS = Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"


def _block(
    wr: int = 6,
    br: int = 2,
    coeff: float = 1.5,
    b64: int = 0x42,
    b65: int = 0,
    b67: int = 0,
    style: int = 1,
    enable: int = 0x04,
    size: int = 2500,
    length: int = 546,
) -> bytes:
    raw = bytearray(length)
    raw[13], raw[14] = wr, br
    struct.pack_into("<d", raw, 48, coeff)
    raw[64], raw[65], raw[67] = b64, b65, b67
    raw[330], raw[352] = style, enable
    struct.pack_into("<H", raw, 108, size)
    return bytes(raw)


def _varint(n: int) -> bytes:
    out = bytearray()
    while True:
        low = n & 0x7F
        n >>= 7
        out.append(low | (0x80 if n else 0))
        if not n:
            return bytes(out)


def _lz4(raw: bytes) -> bytes:
    """A valid LZ4 block: the first 354 bytes as literals, then one offset-1 match for the rest
    (the layout puts every setting before byte 354 and zeros after it)."""
    assert not any(raw[354:]) and len(raw) > 354 + 4
    head = bytearray([0xF0])
    extra = 354 - 15
    while extra >= 255:
        head.append(255)
        extra -= 255
    head.append(extra)
    match = len(raw) - 354 - 4
    tail = bytearray([1, 0])  # offset 1
    head[0] |= 0x0F
    match -= 15
    ext = bytearray()
    while match >= 255:
        ext.append(255)
        match -= 255
    ext.append(match)
    return bytes(head) + raw[:354] + bytes(tail) + bytes(ext)


def _object(block: bytes) -> bytes:
    packed = _lz4(block)
    return b"\x11\x22_BCO2" + b"\x07" * 12 + _varint(len(block)) + _varint(len(packed)) + packed


def test_a_plain_box_block_reads_every_setting() -> None:
    got = box_options(_block())
    assert got is not None
    assert (got["whisker"], got["box_range"], got["whisker_coeff"]) == (6, 2, 1.5)
    assert got["outliers"] is True and got["box_type"] == 0 and got["box_style"] == 1
    assert got["mean"] is True


@pytest.mark.parametrize("wr", [0, 4, 5, 7])
def test_whisker_range_is_byte_13(wr: int) -> None:
    got = box_options(_block(wr=wr))
    assert got is not None and got["whisker"] == wr


def test_coefficient_is_the_float_at_48() -> None:
    for coeff in (1.0, 1.5, 3.0):
        got = box_options(_block(coeff=coeff))
        assert got is not None and got["whisker_coeff"] == coeff


@pytest.mark.parametrize(
    ("b64", "b65", "b67", "kind"),
    [
        (0x42, 0x00, 0x00, 0),
        (0x42, 0x08, 0x00, 1),
        (0x46, 0x00, 0x00, 2),
        (0x66, 0x00, 0x00, 3),
        (0x66, 0x10, 0x00, 4),
        (0x46, 0x08, 0x02, 5),
        (0x46, 0x20, 0x00, 2),  # byte 65 bit 0x20 is another setting
    ],
)
def test_box_type_bits(b64: int, b65: int, b67: int, kind: int) -> None:
    got = box_options(_block(b64=b64, b65=b65, b67=b67))
    assert got is not None and got["box_type"] == kind


def test_outliers_is_bit_0x40_of_byte_64() -> None:
    assert box_options(_block(b64=0x02))["outliers"] is False  # type: ignore[index]


def test_a_dots_or_bar_layer_reads_every_symbol_off() -> None:
    assert box_options(_block(b65=0x08, enable=0x1F))["enable"] == 0  # type: ignore[index]
    assert box_options(_block(enable=0x44))["enable"] == 0x44  # type: ignore[index]


@pytest.mark.parametrize(
    "bad",
    [
        {"wr": 12},
        {"br": 9},
        {"coeff": 0.0},
        {"style": 7},
        {"enable": 0x20},
        {"b64": 0x62},  # an unknown box type combination
        {"length": 560},  # another build: not proven
    ],
)
def test_a_value_outside_origins_enums_reads_nothing(bad: dict[str, float]) -> None:
    assert box_options(_block(**bad)) is None  # type: ignore[arg-type]
    assert box_options(None) is None


def test_blocks_come_in_file_order_and_a_hidden_one_is_a_hole() -> None:
    a, b = _block(wr=4), _block(wr=5)
    region = b"\x00" * 9 + _object(a) + b"\x00" * 30 + _object(b)
    assert [x[13] if x else None for x in bco2_blocks(region)] == [4, 5]
    assert bco2_blocks(b"_BCO2" + b"\x01" * 80) == [None]


def _page(*blocks: bytes) -> bytes:
    return b"".join(b"\x03\x00\x00\x1f" + b"\xaa" * 9 + _object(blk) for blk in blocks)


def test_layers_are_tied_to_blocks_by_count(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(mod, "opju_anchor_has_length_prefix", lambda _b, _o: True)
    page = _page(_block(wr=4), _block(wr=6))
    layers = page_box_layers(page, (0, len(page)))
    assert layers is not None and [x["whisker"] for x in layers if x] == [4, 6]
    # a layer whose block is hidden in a larger one: one block short, nothing is read
    short = _page(_block()) + b"\x03\x00\x00\x1f" + b"\xaa" * 9
    assert page_box_layers(short, (0, len(short))) is None


def test_apply_seeds_the_figure_of_its_layer(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(mod, "opju_anchor_has_length_prefix", lambda _b, _o: True)
    page = _page(_block(wr=6), _block(wr=4, b64=0x02))
    monkeypatch.setattr(mod, "page_span", lambda _b, _name: (0, len(page)))
    figs = [
        {"name": "G", "layer": 1, "curves": [{"plotType": "box"}]},
        {"name": "G", "layer": 2, "curves": [], "stat_layer": {"kind": "violin"}},
        {"name": "G", "layer": 2, "curves": [{"plotType": "histogram"}]},
        {"name": "G", "layer": 3, "curves": [{"plotType": "box"}]},
    ]
    out = apply_stat_box_settings(figs, page)
    assert out[0]["stat_box"]["whisker"] == 6 and "box_whisker_rule_differs" not in out[0]
    assert out[1]["stat_box"]["whisker"] == 4 and out[1]["stat_box"]["outliers"] is False
    # the whisker rule rides with the stage's box rule now; only a box range / style it lacks is "differs"
    assert "box_whisker_rule_differs" not in out[1]
    assert out[0]["box_quantile_not_read"] is True and "box_quantile_not_read" not in out[1]
    assert "stat_box" not in out[2] and "stat_box" not in out[3]  # another kind, a missing layer


@pytest.mark.parametrize(
    ("block", "differs"),
    [
        ({"wr": 6}, False),
        ({"wr": 7}, False),
        ({"wr": 1}, False),
        ({"br": 1}, True),  # a box range other than 25 to 75 percent
        ({"style": 2}, True),  # an I-shaped box
        ({"style": 0}, True),  # no box
    ],
)
def test_only_a_box_range_or_style_the_stage_lacks_is_a_difference(
    monkeypatch: pytest.MonkeyPatch, block: dict[str, int], differs: bool
) -> None:
    monkeypatch.setattr(mod, "opju_anchor_has_length_prefix", lambda _b, _o: True)
    page = _page(_block(**block))  # type: ignore[arg-type]
    monkeypatch.setattr(mod, "page_span", lambda _b, _name: (0, len(page)))
    figs = [{"name": "G", "layer": 1, "curves": [{"plotType": "box"}]}]
    out = apply_stat_box_settings(figs, page)
    assert out[0].get("box_whisker_rule_differs", False) is differs


def test_apply_leaves_unnamed_and_mixed_figures_alone() -> None:
    figs = [
        {"name": "", "layer": 1, "curves": [{"plotType": "box"}]},
        {"name": "H", "layer": 1, "curves": [{"plotType": "box"}, {"plotType": "violin"}]},
        {"name": "H", "layer": 0, "curves": [{"plotType": "box"}]},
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
    layers = page_box_layers(data, span)
    return layers[0] if layers else None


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
        ("whisker_coeff_1", "whisker_coeff", 1.0),
        ("whisker_coeff_3", "whisker_coeff", 3.0),
        ("box_range_3", "box_range", 3),
        ("box_type_1", "box_type", 1),
        ("box_type_2", "box_type", 2),
        ("box_type_3", "box_type", 3),
        ("box_type_4", "box_type", 4),
        ("box_type_5", "box_type", 5),
        ("box_style_3", "box_style", 3),
        ("mean_on", "mean", True),
        ("mean_off", "mean", False),
        ("max_on", "mean", True),
        ("median_on", "symbols", ["median"]),
        ("min_on", "symbols", ["min"]),
        ("symbol_size_12", "symbol_size", 12.0),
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
def test_corpus_box_plots_agree_with_origins_readback() -> None:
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
    count, notes, total = judge(json.loads(oracle.read_text(encoding="utf-8")), corpus)
    assert not [k for k in count if "DIFFERENT" in k or "not read" in k], (dict(count), notes)
    assert total >= 600  # 670 when written
