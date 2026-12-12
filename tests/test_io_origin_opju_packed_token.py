"""A curve token inside an LZ4 ``_SEPD`` attachment is judged on its unpacked record (ledger F-811).

The raw search for a token's stored X reads compressed bytes and the host's bytes after the block
(the token's record runs to the next token it finds, past the block): the 9 ``FitLine`` pages of
F-803 read ``x_token_differs`` on other columns' ids that were never the record's. Synthetic
blocks are written with the small LZ4 writer of ``test_io_origin_opju_lz4_objects`` (a literal run);
the realdata tests compute their expectations at run time.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_lz4_objects import object_blocks
from quantized.io.origin_project.opju_packed_token import token_at, unpacked_views
from quantized.io.origin_project.opju_sheet_signals import newly_proven_reason
from test_io_origin_opju_lz4_objects import attachment, lz4_encode

_IDS = {2: ("WBook", "A"), 3: ("WBook", "B"), 4: ("WBook", "C")}
_TOKEN = b"\x01\x01\x01\x80\x01\x04"  # a curve token of column 4 (``C``)


def _stored(ref: int) -> bytes:
    return ref.to_bytes(2, "little") + b"\x21\x61"


def _file(stored_in_block: int, stored_after_block: int) -> tuple[bytes, tuple[int, int]]:
    """A host file holding a ``_SEPD`` block whose token stores column ``stored_in_block`` as its
    X, followed by host bytes that store ``stored_after_block``; and the span the raw search takes
    for the token's record (to the end of the file: it finds no next token)."""
    decoded = bytes(7) + _TOKEN + bytes(30) + _stored(stored_in_block) + bytes(40)
    packed = lz4_encode([("lit", decoded)])
    b = bytes(9) + attachment(decoded, packed) + bytes(5) + _stored(stored_after_block) + bytes(8)
    (blk,) = object_blocks(b)
    assert blk[2] == decoded
    raw_token = CURVE_TOKEN.search(b)
    assert raw_token is not None and blk[0] <= raw_token.start() < blk[1]
    return b, (raw_token.end(), len(b))


def test_a_packed_token_is_judged_on_the_x_its_unpacked_record_stores() -> None:
    """The record names B (id 3), the X the decoder settled on; the host bytes after the block name
    A: drawn, where the raw search withheld it."""
    b, span = _file(stored_in_block=3, stored_after_block=2)
    assert newly_proven_reason(b, 4, "B", span, (0, len(b)), _IDS, ()) == ""


def test_a_packed_token_whose_unpacked_record_stores_another_x_stays_omitted() -> None:
    """Negative control: the record itself names A while the importer binds B."""
    b, span = _file(stored_in_block=2, stored_after_block=3)
    assert newly_proven_reason(b, 4, "B", span, (0, len(b)), _IDS, ()) == "x_token_differs"


def test_views_name_only_tokens_of_the_column_and_none_outside_a_block() -> None:
    b, span = _file(3, 2)
    ((raw, rec, layer),) = unpacked_views(b, 4, span, (0, len(b))) or []
    assert raw.find(_stored(3)) > rec[0] and layer == (0, len(raw))
    assert unpacked_views(b, 9, span, (0, len(b))) == []  # no token of column 9 in the block
    assert unpacked_views(b, 4, (0, 5), (0, 5)) is None  # a span that starts outside every block
    m = CURVE_TOKEN.search(b)
    assert m is not None
    unpacked, at = token_at(b, m, 4)
    assert unpacked[at : at + len(_TOKEN)] == _TOKEN and unpacked is not b
    assert token_at(b, m, 9) == (b, m.start())  # not exactly one token of the column: raw stands


_PUBLIC = "public"
# project, FitLine pages that read x_token_differs before F-811 (F-803), figures counted per name
_NINE = (
    ("MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju", ("FitLine64",)),
    ("everton-grs_IEEE-Dosimetry-Strategies-for-Non-Autonomous-UV-C-Robots/ManuscriptImages/"
     "figure5.opju", ("FitLine", "FitLine1")),
    ("otyliab_acedemic-projects/Analiza-Spektroskopowa/Analiza-Spektroskopowa-Bialek.opju",
     ("FitLine",)),
    ("otyliab_acedemic-projects/Analiza-Spektroskopowa/Protein_FTIR_Spectroscopy_Analysis.opju",
     ("FitLine",)),
)  # fmt: skip


def _figures(path: Path) -> dict[str, dict]:
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(path)
    return {f["name"]: f for f in payload["figures"]}


@pytest.mark.realdata
@pytest.mark.parametrize(("rel", "names"), _NINE)
def test_realdata_the_fitline_pages_open_on_their_recorded_x(
    rel: str, names: tuple[str, ...]
) -> None:
    path = origin_corpus_dir() / _PUBLIC / rel
    if not has_project(path):
        pytest.skip("public corpus project not present")
    figs = _figures(path)
    for name in names:
        curves = figs[name]["curves"]
        assert curves, name
        assert all(c.get("xRecorded") for c in curves), (name, curves)  # recorded X == bound X
        reasons = [o.get("reason") for o in figs[name].get("curve_sheet_omitted") or []]
        assert "x_token_differs" not in reasons, (name, reasons)


@pytest.mark.realdata
def test_realdata_a_fitline_page_whose_record_names_another_x_opens_on_it() -> None:
    """Owner corpus, ``Hc2 data``: the unpacked record of FitLine5 names column F of ``Book3``,
    the importer binds ``A``, so the stored run withholds it as ``x_token_differs``. Origin 2026b
    plots it as Y ``C`` against X ``F`` (F-994), and the splice (``opju_packed_fit_pages``)
    opens the page on that X; its siblings 47 / 48, whose records name ``A``, open as before."""
    path = origin_corpus_dir() / "Hc2 data.opju"
    if not has_project(path):
        pytest.skip("owner corpus not present")
    figs = _figures(path)
    assert [(c["book"], c["x"], c["y"]) for c in figs["FitLine5"]["curves"]][0] == (
        "Book3",
        "F",
        "C",
    )
    assert all(figs[n]["curves"] for n in ("FitLine47", "FitLine48"))
