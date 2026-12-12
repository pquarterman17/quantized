"""Fill BETWEEN two curves (heatbudget): the gap is booked, not guessed (ledger F-945).

Origin draws ``heatbudget`` ``Graph1`` with a red band where the first curve lies above another
and a green band where it lies below. The curve record holds bytes that no other plot of the
corpus has, but nothing proves WHICH curve it fills against, which byte is which colour, or the
fill's mode. Until a controlled specimen does, the importer must draw no fill for it: these tests
pin that (a wrong band is a newly visible wrong value) and the census the booking rests on.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_figure_curves import CURVE_TOKEN
from quantized.io.origin_project.opju_style_record import opju_style_record

_HEAT = origin_corpus_dir() / "public/Yuhan-xue_re_heatbudget/nocode/heatbudget.opju"
real = pytest.mark.realdata
_LINE_KINDS = (200, 202)  # byte 76: line, line + symbol
_FILL_WORDS = ("fill", "band", "between")


def _fingerprint(rec: bytes) -> bool:
    """The record bytes only heatbudget's first curve carries (F-945): not a decode."""
    return rec[76] in _LINE_KINDS and rec[173] == 2 and rec[229] == 0x80 and rec[324] == 0x10


@real
def test_heatbudget_draws_no_fill_until_the_decode_is_proven() -> None:
    if not has_project(_HEAT):
        pytest.skip("heatbudget not in the local corpus")
    raw = _HEAT.read_bytes()
    prim, books = read_origin_project_all(_HEAT, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    assert [f["name"] for f in figs] == ["Graph1"]
    curves = figs[0]["curves"]
    assert len(curves) == 5
    for c in curves:
        assert not [k for k in c if any(w in k.lower() for w in _FILL_WORDS)], c


@real
def test_the_fill_between_fingerprint_is_one_plot_of_the_corpus() -> None:
    """The census behind F-945: ONE record in the public and owner ``.opju`` (generated specimens
    are not read here), the FIRST of heatbudget's five."""
    if not has_project(_HEAT):
        pytest.skip("heatbudget not in the local corpus")
    hits: list[tuple[str, int]] = []
    for p in sorted(origin_corpus_dir().rglob("*.opju")):
        if {"generated", "_baselines"} & set(p.parts):
            continue
        b = p.read_bytes()
        for i, m in enumerate(CURVE_TOKEN.finditer(b)):
            rec = opju_style_record(b, m.start() + 3)
            if rec is not None and _fingerprint(rec):
                hits.append((Path(p).name, i))
    assert hits == [("heatbudget.opju", 0)]
