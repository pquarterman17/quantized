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

from quantized.io.origin_project.opju_box_spacing import box_spacing, spacing_of_record


def _rec(width: int = 50, gap: int = 20, overlap: int = 20, ptype: int = 206) -> bytes:
    r = bytearray(519)
    r[76] = ptype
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
