"""What the named LZ4 objects ``ZCOLORS`` and ``SPECTRUM1`` of a map layer are, and where a map
plot names its palette (ledger F-630 to F-633).

These are census facts, not a reader: nothing here changes what the import returns. The corpus
expectations are computed at run time and every test skips without the corpus or the oracle.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_blocks import lz4_block
from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_plot_gates import PLOT_TYPE_OFF
from quantized.io.origin_project.opju_style_record import opju_style_record

_HEAT = (
    "public/GuoBaolin0724_DyResEL_Ratio-i/DyResEL/2_origin_example_draw.opju",
    "public/jiahehu2000-lgtm_origin-scientific-plotting/docs/research-gallery/01_ten_actions_light.opju",
    "public/stunnerx_CTDHNN-data-code/code/fig3/plot/Fig3_c_模式连接矩阵.opju",
)
_CONTOUR = "public/TJCSGAO_origin-publication-figures/assets/opju/fig05_heatmap_flights.opju"
_MAP_KINDS = (105, 226, 220, 243)
_PAL = re.compile(rb"[A-Za-z][A-Za-z0-9 ]{2,20}\.(?:pal|PAL)")


def _varint(b: bytes, p: int) -> tuple[int | None, int]:
    v = s = 0
    for _ in range(4):
        if p >= len(b):
            return None, p
        c = b[p]
        p += 1
        v |= (c & 0x7F) << s
        s += 7
        if not c & 0x80:
            return v, p
    return None, p


def _blocks(b: bytes, name: bytes) -> list[bytes]:
    """The unpacked bytes of every ``<name> <props> <size> <packed size> <LZ4>`` object."""
    out: list[bytes] = []
    for m in re.finditer(re.escape(name), b):
        for q in range(m.end(), min(m.end() + 60, len(b) - 8)):
            u, r = _varint(b, q)
            if u is None or not 60 <= u <= 4000:
                continue
            c, t = _varint(b, r)
            if c is None or not 24 <= c < u or t + c > len(b):
                continue
            x = lz4_block(b[t : t + c], u)
            if x is not None and len(x) == u:
                out.append(x)
                break
    return out


def _read(rel: str) -> bytes:
    path = origin_corpus_dir() / rel
    if not has_project(path):
        pytest.skip(f"corpus project missing: {rel}")
    return path.read_bytes()


@pytest.mark.realdata
def test_zcolors_is_one_constant_object_that_holds_no_scale() -> None:
    """NEG: the blocks of maps with different palettes, ranges and level tables are byte-equal,
    so ``ZCOLORS`` cannot hold the colours a map is drawn with (a Thermometer map of -8..8, a
    custom white-to-navy table of 0..1 and a Thermometer 3-colour map are all the same bytes)."""
    seen: set[bytes] = set()
    n = 0
    for rel in _HEAT:
        for blk in _blocks(_read(rel), b"ZCOLORS"):
            assert len(blk) == 432
            seen.add(blk)
            n += 1
    assert n >= 8
    assert len(seen) == 1


@pytest.mark.realdata
def test_zcolors_differs_by_plot_kind_only() -> None:
    heat = {x for rel in _HEAT[:1] for x in _blocks(_read(rel), b"ZCOLORS")}
    contour = {x for x in _blocks(_read(_CONTOUR), b"ZCOLORS")}
    assert len(heat) == len(contour) == 1
    assert heat != contour  # a contour's default object is another one, not a scale


@pytest.mark.realdata
def test_spectrum1_is_the_colour_scale_object_with_its_titles() -> None:
    """``SPECTRUM1`` opens with the ``obz4`` object head and carries the scale's own text: the
    automatic title ``%(?R,@LM)`` (Fig3_c) in a block of a page whose scale shows it."""
    blocks = _blocks(_read(_HEAT[2]), b"SPECTRUM1")
    assert blocks
    assert all(x.startswith(b"obz4") for x in blocks)
    assert any(b"%(?R,@LM)" in x for x in blocks)


@pytest.mark.realdata
def test_a_map_plot_names_its_palette_in_the_first_name_after_its_token() -> None:
    """DIST against Origin's read-back (``ColorMap/Palette`` of every map plot, 59 of them): the
    first ``*.pal`` name between the plot's curve token and the next token is its palette, and no
    name there means the read-back's palette is empty (a custom colour table)."""
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35", Path.home() / "origin_specimens_w35"))
    oracle = root / "curve_style_oracle" / "curve_style.json"
    if not oracle.is_file():
        pytest.skip("no curve-style oracle")
    data = json.loads(oracle.read_text(encoding="utf-8"))
    checked = 0
    for rel, row in data.items():
        if rel == "_meta" or not isinstance(row, dict):
            continue
        want = [
            next(
                (str(v) for k, v in pl.get("tree", {}).items() if k.endswith("ColorMap/Palette")),
                "",
            )
            for p in row.get("pages", [])
            for lay in p["layers"]
            for pl in lay["plots"]
            if pl["plot_type"] in (*_MAP_KINDS, 103)
        ]
        if not want:
            continue
        path = origin_corpus_dir() / rel
        if not has_project(path):
            continue
        b = path.read_bytes()
        toks = [m.start() for m in CURVE_TOKEN.finditer(b)]
        got: list[str] = []
        for p, nxt in zip(toks, [*toks[1:], len(b)], strict=True):
            rec = opju_style_record(b, p + 3)
            if (
                rec is not None
                and len(rec) > PLOT_TYPE_OFF
                and rec[PLOT_TYPE_OFF] in (*_MAP_KINDS, 103)
            ):
                m = _PAL.search(b[p : min(nxt, p + 30000)])
                got.append(m.group().decode() if m else "")
        assert got == want, rel
        checked += len(want)
    if not checked:
        pytest.skip("no map project of the oracle is in this corpus")
    assert checked >= 30
