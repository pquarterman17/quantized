"""Complex worksheet columns of an ``.opju`` (ledger F-998), against Origin's own read-back.

Always on: the specimen table holds what it exists for (all four quadrants, a pure imaginary, zero,
blanks, huge and tiny magnitudes, its toggle pair and its negative controls) and the tool will not
write into the repo or the private corpus. ``realdata`` (skip without the files): every cell of
every specimen, both components and the phase, equals the value Origin's own ``vector<complex>``
returned (``tools/plot_corpus/complex_columns.py``, Origin 2026b 10.35), and the two third-party
projects that exist in both containers give the same imaginary parts in ``.opj`` and ``.opju``.

Tolerance: none. Both sides are float64 read from the same stored doubles, so the comparison is
bit-exact (NaN for a blank part); the phase is ``atan2`` of those doubles and is equal too.
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import read_origin_books

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools" / "plot_corpus"))

import complex_columns as cc  # noqa: E402

DEFAULT_DIR = Path.home() / "origin_specimens_complex"
SPECIMEN_DIR = Path(os.environ.get("QZ_COMPLEX_SPECIMENS", DEFAULT_DIR))
BY_NAME = {s.name: s for s in cc.SPECIMENS}


def test_quadrant_table_covers_every_case_it_exists_for() -> None:
    q = cc.QUADRANTS
    full = [(a, b) for a, b in q if a == a and b == b and a and b]
    signs = {(math.copysign(1, a), math.copysign(1, b)) for a, b in full}
    assert signs == {(1.0, 1.0), (-1.0, 1.0), (-1.0, -1.0), (1.0, -1.0)}
    assert any(a == 0 and b not in (0, None) and b == b and b != 0 for a, b in q)  # pure imaginary
    assert any(b == 0 and a == a and a != 0 for a, b in q)  # pure real
    assert (0.0, 0.0) in q
    assert any(a != a and b != b for a, b in q)  # a blank cell
    assert any((a != a) != (b != b) for a, b in q)  # one blank part, both ways
    assert sum(1 for a, b in q if a != a and b == b) and sum(1 for a, b in q if b != b and a == a)
    assert max(abs(v) for p in q for v in p if v == v) >= 1e150
    assert min(abs(v) for p in q for v in p if v == v and v) <= 1e-200


def test_the_toggle_pair_differs_only_in_the_kind_of_column_b() -> None:
    a, b = BY_NAME["toggle_complex"], BY_NAME["toggle_double"]
    assert [c.name for c in a.cols] == [c.name for c in b.cols]
    assert [c.kind for c in a.cols] == ["double", "complex", "double"]
    assert [c.kind for c in b.cols] == ["double", "double", "double"]
    assert a.cols[0] == b.cols[0] and a.cols[2] == b.cols[2]
    assert b.cols[1].values == [p[0] for p in a.cols[1].values]


def test_double_control_holds_the_interleaved_values_in_a_double_column() -> None:
    spec = BY_NAME["double_control"]
    assert all(c.kind == "double" for c in spec.cols)
    assert spec.cols[1].values == [v for p in cc.QUADRANTS for v in p]


def test_tool_refuses_to_write_into_the_repo_or_the_corpus() -> None:
    with pytest.raises(SystemExit):
        cc.refuse_out(ROOT / "specimens")
    cc.refuse_out(Path.home() / "origin_specimens_complex")


def _specimen(name: str) -> tuple[Path, dict]:  # type: ignore[type-arg]
    d = SPECIMEN_DIR / name
    if not (d / "specimen.opju").is_file() or not (d / "readback.json").is_file():
        pytest.skip(f"no Origin-built specimen {name} (set QZ_COMPLEX_SPECIMENS)")
    return d / "specimen.opju", json.loads((d / "readback.json").read_text(encoding="utf-8"))


def _nan(v: list[float | None]) -> np.ndarray:
    return np.array([np.nan if x is None else x for x in v], dtype=float)


@pytest.mark.realdata
@pytest.mark.parametrize("name", [s.name for s in cc.SPECIMENS])
def test_both_components_and_phase_equal_origins_own_read_back(name: str) -> None:
    path, ref = _specimen(name)
    (book,) = [b for b in read_origin_books(path) if b.metadata.get("origin_book") == "CxSpec"]
    names = book.metadata["origin_column_names"]
    got = book.metadata.get("origin_complex_imaginary") or {}
    short = [chr(ord("A") + i) for i in range(len(ref["columns"]))]  # Origin's column letters
    expected = {s for s, c in zip(short, ref["columns"], strict=True) if c["kind"] == "complex"}
    assert set(got) == expected  # the worksheet's first column (A) is a double X in every specimen
    for letter, col in zip(short, ref["columns"], strict=True):
        if col["kind"] != "complex":
            assert letter not in got  # negative controls never gain an imaginary part
            continue
        j = names.index(letter)
        re = book.values[: len(col["re"]), j]
        im = _nan(got[letter])[: len(col["im"])]
        np.testing.assert_array_equal(re, _nan(col["re"]))
        np.testing.assert_array_equal(im, _nan(col["im"]))
        both = np.isfinite(re) & np.isfinite(im)
        np.testing.assert_array_equal(
            np.arctan2(im[both], re[both]),
            np.arctan2(_nan(col["im"])[both], _nan(col["re"])[both]),
        )
    losses = book.metadata["origin_worksheet_losses"]
    assert "complex_imaginary" not in losses


@pytest.mark.realdata
def test_the_two_complex_projects_of_both_containers_agree() -> None:
    root = origin_corpus_dir() / "public" / "Altaxo_LibOriginCSharp" / "LibOriginCSharpTests"
    root = root / "Serialization" / "Origin" / "TestFiles"
    for stem in ("WksDifferentNumericColumns", "RepresentationOfNaN"):
        opj, opju = root / f"{stem}.opj", root / f"{stem}.opju"
        if not (has_project(opj) and has_project(opju)):
            pytest.skip("Altaxo test projects not in the local corpus")
        a = read_origin_books(opj)[0].metadata["origin_complex_imaginary"]
        b = read_origin_books(opju)[0].metadata["origin_complex_imaginary"]
        assert a == b and a
