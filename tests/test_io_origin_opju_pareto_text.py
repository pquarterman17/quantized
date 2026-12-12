"""The text sizes of an Origin Pareto page (F-995): the reader on synthetic records and streams,
the figure field, and the ``pareto_text`` specimens against Origin's own COM read-back (skipped
when the specimens are absent)."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

import pytest

from quantized.io.origin_project import opju_pareto_text as mod
from quantized.io.origin_project.opju_pareto_text import apply_pareto_text, pareto_text_pt
from quantized.io.origin_project.opju_text_records import TextRecord


def _axis(size: int, ident: bytes = b"\xf7\xff") -> bytes:
    """One packed 519-byte axis record (``80 <clen> <tokens>``): ``11``, 5 zeros, ``0b``, 8 zeros,
    the side id at 15, 4 zeros, the u16 size at 21, then zeros to the end."""
    tokens = bytes(
        [0x01, 0x11, 0x82, 0x01, 0x0B, 0x85, 0x02, *ident, 0x81, 0x02, size & 0xFF, size >> 8]
    )
    left = 519 - 23
    while left > 0:
        n = min(66, left)
        tokens += bytes([0x80 | (n - 3)])
        left -= n
    return b"\x80" + bytes([len(tokens)]) + tokens


def _layer(sizes: list[int], ident: bytes = b"\xf7\xff") -> bytes:
    return b"".join(_axis(s, ident) for s in sizes)


def test_a_twelve_record_layer_reads_each_side_by_position() -> None:
    sizes = [150, 250, 22, 244, 14, 244, 150, 250, 20, 244, 19, 244]
    for ident in (b"\xf7\xff", b"\x00\x00"):  # layer 1's side id and layer 2's
        got = mod._sides(_layer(sizes, ident), 0, 99999)
        assert got is not None and (got[2], got[8], got[10]) == (22, 20, 19)


def test_another_record_count_reads_nothing() -> None:
    assert mod._sides(_layer([14] * 11), 0, 99999) is None
    assert mod._sides(_layer([14] * 13), 0, 99999) is None
    assert mod._sides(b"\x00" * 100, 0, 100) is None


def _title_block(size: int, tail: bytes = b"") -> bytes:
    """``_PTITLE`` then a run-length block of 111 bytes whose u16 at 4 is ``size``."""
    return (
        b"_PTITLE"
        + bytes([0x93, 0x01, 0x01])
        + b"\x80\x06"
        + bytes([0x81, 0x02, size, 0x00, 0xBF, 0xA4])
        + tail
    )


def test_the_plot_title_size_is_byte_four_of_the_block_after_the_name() -> None:
    assert mod._plot_title(b"\x00" * 9 + _title_block(30), 0, 200) == 30
    assert mod._plot_title(b"\x00" * 9 + _title_block(6), 0, 200) == 6
    assert mod._plot_title(b"\x00" * 9 + _title_block(72), 0, 200) == 72


def test_a_plot_title_that_is_not_one_object_reads_nothing() -> None:
    assert mod._plot_title(b"\x00" * 9, 0, 200) is None  # no title object
    assert mod._plot_title(_title_block(30) + _title_block(31), 0, 400) is None  # two
    assert mod._plot_title(_title_block(3), 0, 200) is None  # not a size
    assert mod._plot_title(_title_block(201), 0, 200) is None  # not a size


def _rec(name: str, font: int, hidden: bool) -> TextRecord:
    return TextRecord(name, 2, hidden, (0, 0, 0, 0), 0.0, 0.0, 0, 0, font, 0, 0, None, 0, 0)


def test_only_one_visible_object_of_the_name_gives_a_size(monkeypatch: pytest.MonkeyPatch) -> None:
    def make(records: list[TextRecord]) -> int | None:
        monkeypatch.setattr(mod, "text_records", lambda _b, _lo, _hi: records)
        return mod._visible_font(b"", 0, 1, "YL")

    assert make([_rec("YL", 24, False), _rec("XB", 99, False)]) == 24
    assert make([_rec("YL", 30, True)]) is None  # hidden: nothing draws it
    assert make([_rec("YL", 24, False), _rec("YL", 25, False)]) is None
    assert make([_rec("YL", 0, False)]) is None  # "not stated"
    assert make([]) is None


@pytest.fixture
def page(monkeypatch: pytest.MonkeyPatch) -> Any:
    def make(*, anchors: int = 2, one: Any = None, two: Any = None, title: Any = 20) -> bytes:
        monkeypatch.setattr(mod, "page_span", lambda _b, _n: (0, 900))
        monkeypatch.setattr(mod, "_anchors", lambda _b: [10, 100, 1000][:anchors])
        sides = {10: one, 100: two}
        monkeypatch.setattr(mod, "_sides", lambda _b, lo, _hi: sides.get(lo))
        fonts = {"YL": 16, "YR": 18}
        monkeypatch.setattr(mod, "_visible_font", lambda _b, _lo, _hi, name: fonts.get(name))
        monkeypatch.setattr(mod, "_plot_title", lambda _b, _lo, _hi: title)
        return b"\x00" * 1200

    return make


def _twelve(bottom: int, left: int, right: int) -> list[int]:
    out = [14] * 12
    out[2], out[8], out[10] = bottom, left, right
    return out


def test_the_page_reads_each_size_from_its_own_layer(page: Any) -> None:
    b = page(one=_twelve(22, 20, 7), two=_twelve(9, 8, 24), title=30)
    assert pareto_text_pt(b, "G") == {
        "tick_x": 22,
        "tick": 20,
        "tick_y2": 24,
        "axis_title": 16,
        "right_title": 18,
        "plot_title": 30,
    }


def test_anything_unproven_is_left_out(page: Any) -> None:
    assert pareto_text_pt(page(anchors=1, one=_twelve(22, 20, 7)), "G") == {}  # not two layers
    got = pareto_text_pt(page(one=None, two=_twelve(9, 8, 24), title=None), "G")
    assert got == {"tick_y2": 24, "axis_title": 16, "right_title": 18}  # layer 1's sides unread
    assert pareto_text_pt(page(one=_twelve(3, 201, 14)), "G").get("tick_x") is None  # not a size


def test_only_pareto_tagged_figures_get_the_field(page: Any) -> None:
    b = page(one=_twelve(22, 20, 7), two=_twelve(9, 8, 24))
    figs = [
        {"name": "G", "curves": [{"plotType": "pareto"}]},
        {"name": "G", "curves": [{"plotType": "column"}]},
        {"name": "", "curves": [{"plotType": "pareto"}]},
    ]
    out = apply_pareto_text(figs, b)
    assert out[0]["pareto_text_pt"]["tick"] == 20
    assert "pareto_text_pt" not in out[1] and "pareto_text_pt" not in out[2]


# ---- the specimens: Origin 2026b, one size moved per variant, COM read-back as the oracle ----


def _root() -> Path:
    return Path(os.environ.get("QZ_ORIGIN_SPECIMENS") or Path.home() / "origin_specimens_w35")


# the read-back key of each size the reader returns, per layer (family `pareto_text`)
_BACK = {
    "tick_x": "l1_x_tick",
    "tick": "l1_y_tick",
    "tick_y2": "l2_y2_tick",
    "axis_title": "l1_yl_title",
    "right_title": "l2_yr_title",
    "plot_title": "l1_page_title",
}


@pytest.mark.realdata
def test_realdata_every_variant_reads_what_origin_reads_back() -> None:
    root = _root() / "pareto_text"
    variants = (
        sorted(d for d in root.iterdir() if (d / "oracle.json").is_file()) if root.is_dir() else []
    )
    if not variants:
        pytest.skip("pareto_text specimens not present")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    from score_import import import_specimen

    wrong: list[str] = []
    for d in variants:
        back = json.loads((d / "oracle.json").read_text(encoding="utf-8"))["readback"]
        _books, figs, _fid = import_specimen(d / "specimen.opju")
        (fig,) = [f for f in figs if any(c.get("plotType") == "pareto" for c in f["curves"])]
        got = fig.get("pareto_text_pt") or {}
        for key, name in _BACK.items():
            want = back[name]["number"] if isinstance(back[name], dict) else back[name]
            if got.get(key) != want:
                wrong.append(f"{d.name}.{key}: read {got.get(key)}, Origin {want}")
    assert wrong == []
