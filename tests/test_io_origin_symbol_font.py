"""F-1549: the signs and arrows of a Symbol-font run (``\\g(...)``, ``\\f:Symbol(...)``).

Every expected glyph was read off a page Origin drew from these very strings.
"""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.origin_richtext import clean_richtext


@pytest.mark.parametrize(
    ("raw", "shown"),
    [
        (r"R \g(\(xF0AD)\(xF0AF))", "R ↑↓"),
        (r"\g(\(xF0AB)\(xF0AC)\(xF0AE))", "↔←→"),
        (r"\g(\(xF0DB)\(xF0DC)\(xF0DD)\(xF0DE)\(xF0DF))", "⇔⇐⇑⇒⇓"),
        (r"\f:Symbol(a\(xF0AD)\(xF0A3))", "α↑≤"),
        (r"\g(\(173))", "↑"),  # the same code as a byte
        (r"\g(\(181)\(176)\(177))", "∝°±"),
        (r"\g(\(xF061)\(xF020)\(xF031))", "α 1"),
        (r"\g(\(xF0C0)\(xF0D1)\(xF0E5)\(xF0F2))", "ℵ∇∑∫"),
        (r"\g(JVv@^$)", "ϑςϖ≅⊥∃"),
        (r"2\g(q \(40))degrees)", "2θ (degrees)"),
    ],
)
def test_a_symbol_run_reads_as_origin_draws_it(raw: str, shown: str) -> None:
    assert clean_richtext(raw) == shown


@pytest.mark.parametrize("raw", [r"\(xF0AD)", r"\f:Arial(\(xF0AD))", r"\b(\(xF0AD))"])
def test_outside_a_symbol_run_a_private_character_stays(raw: str) -> None:
    assert clean_richtext(raw) == "\uf0ad"  # Origin draws a box for it as well


def test_a_code_the_font_has_no_glyph_for_stays() -> None:
    assert clean_richtext(r"\g(\(xF0F0))") == "\uf0f0"


@pytest.mark.realdata
def test_the_spin_state_legends_of_a_corpus_project_show_their_arrows() -> None:
    from quantized.routes.parsers import _import_with_books

    path = origin_corpus_dir() / "PNR.opj"
    if not has_project(path):
        pytest.skip("PNR.opj not in the corpus")
    payload, _ = _import_with_books(path)
    figures = {(f["name"], f["layer"]): f for f in payload["figures"]}
    assert figures["Graph34", 1]["legend_labels"][:2] == ["R↑↑", "R↓↓"]
    assert figures["CoMainFigMerged", 4]["legend_labels"][4:6] == ["R ↑↓", "R ↓↑"]
    labels = [t for f in payload["figures"] for t in f.get("legend_labels") or []]
    assert not [t for t in labels if any("\uf000" <= c <= "\uf0ff" for c in t)]
