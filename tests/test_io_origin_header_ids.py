"""The column ids of a project whose books were all deleted (F-1660, ``opju_header_ids``).

Synthetic shape: fake dataset headers and curve tokens drive ``header_ids``. The ``realdata``
part reads its expectations from the file: a curve's own record names its Y and its X id, and
both must land on one book. (Origin 2026b COM lists the same 42 datasets on the 9 pages of the
three projects, ``tools/plot_corpus/curve_census.py``.)
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import opju_header_ids as hi
from quantized.io.origin_project.opju_blocks import find_headers
from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN, token_id
from quantized.io.origin_project.opju_curve_token_x import token_x_id
from quantized.routes.parsers import _import_with_books

_NAMES = ["Low_E", "Low_F", "Low_G", "High_A", "High_B"]
_PAGES = [(0, "Graph1")]


def _file(
    monkeypatch: pytest.MonkeyPatch, plots: list[tuple[int, int | None]], names: list[str]
) -> bytes:
    """A stream of one curve token per ``(y id, x id)``; ``None`` = the record names no X."""
    stream = b"".join(
        b"\x00\x01\x01\x01\x80\x03" + y.to_bytes(2, "little") + b"\x00" + b"\x00" * 40
        for y, _x in plots
    )
    at = {m.start() + 3: x for m, (_y, x) in zip(CURVE_TOKEN.finditer(stream), plots, strict=True)}
    monkeypatch.setattr(
        hi, "find_headers", lambda _b: [SimpleNamespace(name=n, is_column=True) for n in names]
    )
    monkeypatch.setattr(hi, "token_x_id", lambda _b, off: at[off])
    return stream


def test_an_id_is_the_place_of_its_header(monkeypatch: pytest.MonkeyPatch) -> None:
    b = _file(monkeypatch, [(2, 1), (5, 4), (3, None)], _NAMES)
    ids = hi.header_ids(b, _PAGES)
    assert ids[2] == ("Low", "F")
    assert ids[5] == ("High", "B")
    assert len(ids) == len(_NAMES)


@pytest.mark.parametrize(
    ("plots", "why"),
    [
        ([(2, 1)], "one curve proves nothing"),
        ([(2, 1), (3, None)], "a plot with no X of its own is no proof"),
        ([(2, 1), (5, 1)], "Y and X stand in two books"),
        ([(2, 1), (5, 4), (9, 4)], "an id past the last header"),
        ([(2, 1), (5, 4), (5, 9)], "an X id past the last header"),
        ([(2, 2), (5, 4)], "a column against itself"),
    ],
)
def test_a_file_whose_plots_do_not_prove_it_is_refused(
    monkeypatch: pytest.MonkeyPatch, plots: list[tuple[int, int | None]], why: str
) -> None:
    assert hi.header_ids(_file(monkeypatch, plots, _NAMES), _PAGES) == {}, why


def test_a_header_of_a_later_sheet_refuses_the_file(monkeypatch: pytest.MonkeyPatch) -> None:
    b = _file(monkeypatch, [(2, 1), (5, 4)], [*_NAMES, "Low_B@2"])
    assert hi.header_ids(b, _PAGES) == {}


_DIR = (
    "public/Surfacegrowthgroup_Long-range-correlations-in-discrete-kinetic-roughening/"
    "figure_data_origin"
)


@pytest.mark.realdata
@pytest.mark.parametrize("stem", ["BD_SC_all", "BD_TC_all", "RSOS_SC_all"])
def test_realdata_every_curve_is_the_column_its_record_names(stem: str) -> None:
    path: Path = origin_corpus_dir() / _DIR / f"{stem}.opju"
    if not has_project(path):
        pytest.skip(f"{stem} not present")
    b = path.read_bytes()
    names = [h.name for h in find_headers(b) if h.is_column]
    named = {
        (names[y - 1], names[x - 1])
        for m in CURVE_TOKEN.finditer(b)
        if (y := token_id(b, m)) and (x := token_x_id(b, m.start() + 3))
    }
    payload, _books = _import_with_books(path)
    drawn = [c for f in payload["figures"] for c in f["curves"]]
    assert {f["name"].rpartition("_")[2] for f in payload["figures"]} == {"K", "S", "dis"}
    assert {(f"{c['book']}_{c['y']}", f"{c['book']}_{c['x']}") for c in drawn} <= named
    left = {n["y"] for f in payload["figures"] for n in f.get("curve_sheet_omitted") or []}
    # every column a record names is drawn, or named among the plots left out (one Origin hides)
    assert all(
        y.rpartition("_")[2] in left
        for y, _x in named - {(f"{c['book']}_{c['y']}", f"{c['book']}_{c['x']}") for c in drawn}
    )
