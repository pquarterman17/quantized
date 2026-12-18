"""A box plot's BoxWidth, Gap and Overlap from its curve record (F-1500 to F-1503).

Synthetic: the fixed places and the fail-closed paths. ``realdata``: the Degree-of-impact project's
box pages whose spacing is not the template's (COM read-back), and the judge's totals over the owner
corpus (``box_settings.json``, local only).
"""

from __future__ import annotations

import json
import os
import struct
from pathlib import Path

import pytest

from quantized.io.origin_project.opju_box_spacing import (
    box_fraction,
    box_spacing,
    size_of_record,
    spacing_of_record,
    subgroup_size,
    width_type,
)
from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_style_record import opju_style_record


def _rec(
    width: int = 50, gap: int = 20, overlap: int = 20, ptype: int = 206, size: int = 0
) -> bytes:
    r = bytearray(519)
    r[76] = ptype
    r[503] = size
    r[20] = width
    struct.pack_into("<i", r, 278, -500 * overlap)
    struct.pack_into("<H", r, 282, 50 * (100 - gap))
    struct.pack_into("<H", r, 284, 50)
    return bytes(r)


@pytest.mark.parametrize(
    ("width", "gap", "overlap"),
    [(50, 20, 20), (75, 0, 0), (50, 13, 25), (100, 60, 50), (7, 100, 100)],
)
def test_the_three_values_sit_at_their_places(width: int, gap: int, overlap: int) -> None:
    assert spacing_of_record(_rec(width, gap, overlap)) == {
        "box_width": width,
        "gap": gap,
        "overlap": overlap,
    }


def test_anything_unproven_reads_nothing() -> None:
    assert spacing_of_record(_rec(ptype=1)) is None  # not a box plot
    assert spacing_of_record(_rec(width=0)) is None
    assert spacing_of_record(_rec(width=101)) is None
    bad = bytearray(_rec())
    struct.pack_into("<H", bad, 282, 6000)  # a gap below zero
    assert spacing_of_record(bytes(bad)) is None
    struct.pack_into("<H", bad, 282, 4001)  # not a whole percent
    assert spacing_of_record(bytes(bad)) is None
    bad = bytearray(_rec())
    struct.pack_into("<i", bad, 278, 500)  # a positive overlap
    assert spacing_of_record(bytes(bad)) is None
    assert spacing_of_record(b"\x00" * 100) is None
    assert box_spacing(b"") == []


def _chunks(n: int, col: int = 0, size: int = 625) -> list[bytes]:
    c = bytearray(size)
    c[122] = col
    return [bytes(c)] * n


def _block(kind: int = 0) -> bytes:
    b = bytearray(546)
    b[329] = kind
    return bytes(b)




def test_the_type_is_byte_329_of_the_block(monkeypatch: pytest.MonkeyPatch) -> None:
    assert width_type(_block(10)) == 10
    assert width_type(_block(0)) == 0
    assert width_type(b"\x00" * 100) is None
    assert width_type(None) is None


def test_the_drawn_fraction_follows_the_proven_cases_only(monkeypatch: pytest.MonkeyPatch) -> None:
    from quantized.io.origin_project import opju_box_spacing as mod

    one = {"box_width": 80, "gap": 20, "overlap": 20}
    monkeypatch.setattr(mod, "box_spacing", lambda page: [one, one, one])
    monkeypatch.setattr(mod, "subgroup_size", lambda page: 0)
    assert box_fraction(b"", _chunks(3), _block()) == pytest.approx(0.64)  # one box per category
    assert box_fraction(b"", _chunks(3, col=3), _block()) == pytest.approx(0.512)  # x (1 - overlap)
    assert box_fraction(b"", _chunks(3, col=3, size=273), _block()) == pytest.approx(0.512)
    got = box_fraction(b"", _chunks(3, col=0, size=273), _block())
    assert got == pytest.approx(0.64)  # a 273-byte chunk: the size is read, 0
    monkeypatch.setattr(mod, "subgroup_size", lambda page: 3)
    got = box_fraction(b"", _chunks(3, size=273), _block())
    assert got == pytest.approx(0.512)  # x (1 - overlap)
    assert box_fraction(b"", _chunks(3, col=3), _block()) is None  # a size AND a column label
    monkeypatch.setattr(mod, "subgroup_size", lambda page: None)
    assert box_fraction(b"", _chunks(3), _block()) is None  # a size that is not proven
    monkeypatch.setattr(mod, "subgroup_size", lambda page: 0)
    assert box_fraction(b"", _chunks(3), _block(10)) is None  # n-scaled boxes
    assert box_fraction(b"", _chunks(3), None) is None
    assert box_fraction(b"", _chunks(3, col=10), _block()) is None
    assert box_fraction(b"", _chunks(2), _block()) is None  # plots and records disagree
    assert box_fraction(b"", [], _block()) is None
    monkeypatch.setattr(mod, "box_spacing", lambda page: [None, one, one])
    assert box_fraction(b"", _chunks(3), _block()) is None
    tiny = {"box_width": 10, "gap": 60, "overlap": 0}
    monkeypatch.setattr(mod, "box_spacing", lambda page: [tiny])
    assert box_fraction(b"", _chunks(1), _block()) is None  # 4 percent: below the app's floor


def test_the_subgroup_size_is_byte_503_of_a_box_record() -> None:
    cases = {0: 0, 2: 2, 3: 3, 5: 5, 4: None, 1: None, 9: None}
    for raw, want in cases.items():
        assert size_of_record(_rec(size=raw)) == want, raw
    assert size_of_record(_rec(ptype=1, size=2)) is None  # not a box record
    assert size_of_record(b"\x00" * 100) is None
    assert subgroup_size(b"") is None


_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
def test_realdata_degree_pages_with_their_own_spacing(corpus_dir: Path) -> None:
    from quantized.io.origin_project.opju_page_titles import page_span

    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    b = path.read_bytes()
    want = {  # COM read-back: (BoxWidth, Gap, Overlap) of the group's first plot
        "Graph124": (100, 20, 20),
        "Graph7": (40, 40, 0),
        "Graph3": (50, 10, 0),
        "Graph10": (100, 5, 50),
    }
    for name, (w, g, o) in want.items():
        span = page_span(b, name)
        assert span is not None, name
        first = box_spacing(b[span[0] : span[1]])[0]
        assert first == {"box_width": w, "gap": g, "overlap": o}, name


@pytest.mark.realdata
def test_realdata_judge_over_the_owner_corpus(corpus_dir: Path) -> None:
    from quantized.io.origin_project.opju_page_titles import page_span

    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    oracle = root / "box_settings_oracle" / "box_settings.json"
    if not oracle.is_file():
        pytest.skip("box_settings.json is local only")
    data = json.loads(oracle.read_text(encoding="utf-8"))
    wrong = ok = 0
    for rel, row in data.items():
        path = corpus_dir / "origin" / rel
        if rel == "_meta" or row.get("status") != "ok" or not path.is_file():
            continue
        raw = path.read_bytes()
        for page in row["pages"]:
            span = page_span(raw, page["name"])
            plots = [pl for lay in page["layers"] for pl in lay["plots"]]
            got = box_spacing(raw[span[0] : span[1]]) if span else []
            if len(got) != len(plots):
                continue
            for rec, pl in zip(got, plots, strict=True):
                if rec is None:
                    continue
                tree = pl["tree"]
                want = tuple(
                    int(float(next(v for k, v in tree.items() if k.endswith(t))))
                    for t in ("BoxWidth", "Spacing/Gap", "Spacing/Overlap")
                )
                have = (rec["box_width"], rec["gap"], rec["overlap"])
                ok += have == want
                wrong += have != want
    assert wrong == 0
    assert ok >= 600  # 670 of 670 plots read at the time of writing


@pytest.mark.realdata
def test_realdata_width_type_judge_over_the_owner_corpus(corpus_dir: Path) -> None:
    from quantized.io.origin_project.opju_box_options import bco2_blocks
    from quantized.io.origin_project.opju_page_titles import page_span

    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    oracle = root / "box_settings_oracle" / "box_settings.json"
    if not oracle.is_file():
        pytest.skip("box_settings.json is local only")
    data = json.loads(oracle.read_text(encoding="utf-8"))
    wrong = ok = nonzero = 0
    for rel, row in data.items():
        path = corpus_dir / "origin" / rel
        if rel == "_meta" or row.get("status") != "ok" or not path.is_file():
            continue
        raw = path.read_bytes()
        for page in row["pages"]:
            span = page_span(raw, page["name"])
            blocks = bco2_blocks(raw[span[0] : span[1]]) if span else []
            if len(blocks) != len(page["layers"]):
                continue
            for block, layer in zip(blocks, page["layers"], strict=True):
                for pl in layer["plots"]:
                    leaf = next(v for k, v in pl["tree"].items() if k.endswith("ParameterType"))
                    want = int(float(leaf))
                    got = width_type(block)
                    if got is None:
                        continue
                    ok += got == want
                    wrong += got != want
                    nonzero += want != 0
    assert wrong == 0
    assert ok >= 600 and nonzero >= 6  # Graph7 of the Degree project reads 10


@pytest.mark.realdata
def test_realdata_the_pipeline_draws_the_box_share_where_proven(corpus_dir: Path) -> None:
    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    primary, books = read_origin_project_all(path)
    figs, _ = origin_figures_and_fidelity(path.read_bytes(), ".opju", books, primary)
    looks = {str(f["name"]): f.get("box_look") or {} for f in figs}
    assert "box_frac" not in looks.get("Graph7", {})  # type 10: the boxes scale by their n
    assert "box_frac" not in looks["Graph124"]  # a layer with no box drawn
    # SubgroupSize 3, BoxWidth 80, Gap 20, Overlap 20: 0.8 x 0.8 x 0.8 (F-1510)
    assert looks["Graph82"].get("box_frac") == pytest.approx(0.512)
    sigs = sorted((corpus_dir / "origin" / "public").glob("*/Fig2/Significance_boxplot.opju"))
    for sig in sigs[:1]:
        primary, books = read_origin_project_all(sig)
        figs, _ = origin_figures_and_fidelity(sig.read_bytes(), ".opju", books, primary)
        fracs = {(f.get("box_look") or {}).get("box_frac") for f in figs} - {None}
        assert fracs == {0.512}  # BoxWidth 80, Gap 20, Overlap 20, SubgroupColLabel 3


@pytest.mark.realdata
def test_realdata_subgroup_size_judge_over_the_owner_corpus(corpus_dir: Path) -> None:
    """Byte 503 of each layer's first box record against COM's ``Subgrouping/SubgroupSize``."""
    from quantized.io.origin_project.opju_page_titles import page_span

    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    oracle = root / "box_settings_oracle" / "box_settings.json"
    if not oracle.is_file():
        pytest.skip("box_settings.json is local only")
    data = json.loads(oracle.read_text(encoding="utf-8"))
    seen: dict[int, int] = {}
    wrong = 0
    for rel, row in data.items():
        path = corpus_dir / "origin" / rel
        if rel == "_meta" or row.get("status") != "ok" or not path.is_file():
            continue
        raw = path.read_bytes()
        for page in row["pages"]:
            span = page_span(raw, page["name"])
            sizes = [
                size_of_record(r)
                for m in CURVE_TOKEN.finditer(raw[span[0] : span[1]] if span else b"")
                if (r := opju_style_record(raw[span[0] : span[1]], m.start() + 3)) is not None
                and r[76] == 206
            ]
            plots = [pl for lay in page["layers"] for pl in lay["plots"]]
            if len(sizes) != len(plots):
                continue
            i = 0
            for layer in page["layers"]:
                first, i = sizes[i], i + len(layer["plots"])
                tree = layer["plots"][0]["tree"]
                leaf = [v for k, v in tree.items() if k.endswith("SubgroupSize")]
                if not leaf or first is None:
                    continue
                want = int(float(leaf[0]))
                wrong += first != want
                seen[want] = seen.get(want, 0) + 1
    assert wrong == 0
    assert seen.get(2, 0) >= 2 and seen.get(3, 0) >= 1  # Graph10, Graph10A, Graph82
