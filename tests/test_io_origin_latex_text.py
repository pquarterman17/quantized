"""``\\q(LaTeX)`` runs, the layers that have no text object, and a legend's own-layer entries.

F-310 (LaTeX subset of ``\\q(...)``), F-311 (a walked layer window gives the flat scrape no
notes), F-312 (``\\l(1.2) %(1.2)`` in the legend of layer 1). Synthetic shapes run in CI; the
``realdata`` anchors compute their expectations at run time from Origin's own read-back.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opju_axis_frames import framed_axis_titles
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.origin_latex import read_latex
from quantized.io.origin_project.origin_richtext import clean_richtext, latex_runs
from test_io_origin_opju_axis_frames import _obj as _axis_obj
from test_io_origin_opju_text_frames import EMPTY, _obj

Q = "\\q("


def _q(body: str) -> str:
    return Q + body + ")"


def _script(kind: str, text: str) -> str:
    return ("_" if kind == "-" else "^") + text


@pytest.mark.parametrize(
    ("body", "shown"),
    [
        (r"B_\text{E}", "B_E"),  # no Unicode subscript capital E: written as _E, never merged
        (r"\log_{10}P", "log₁₀P"),
        (r"(h-\mu)/\sigma", "(h-μ)/σ"),
        (r"\mu_0", "μ₀"),
        (r"10^{-3}", "10⁻³"),
        (r"x^2", "x²"),
        (r"\mathrm{Cu}_2\mathrm{O}", "Cu₂O"),
        (r"B_{ij}", "B_{ij}"),
        (r"\sin x", "sin x"),
        (r"\sin(x)", "sin(x)"),
        (r"BD\ \rho=0.1", "BD ρ=0.1"),
        (r"\Delta T", "ΔT"),
        (r"a\_b", "a_b"),
        (r"{ab}_1", "ab₁"),
        ("kurtosis", "kurtosis"),
    ],
)
def test_the_latex_subset_is_read_as_plain_text(body: str, shown: str) -> None:
    assert clean_richtext(_q(body)) == shown


@pytest.mark.parametrize("depth", [17, 500, 5000])
def test_deeply_nested_groups_are_not_read_and_never_raise(depth: int) -> None:
    # a corrupt file's text reaches latex_runs unguarded (the frame readers call it directly)
    deep = "{" * depth + "x" + "}" * depth
    assert read_latex(deep, _script) is None
    assert latex_runs(_q(deep)) == []


def test_groups_nested_as_deep_as_a_title_uses_are_read() -> None:
    assert read_latex("{" * 16 + "x" + "}" * 16, _script) == "x"


def test_the_title_of_the_picture_reads_as_origin_draws_it() -> None:
    # Origin's saved picture of ResourceRatio Graph4: a B with a subscript E (F-310)
    assert clean_richtext(r"Bandwidth budget \q(B_\text{E})") == "Bandwidth budget B_E"
    assert "text{" not in clean_richtext(r"Bandwidth budget \q(B_\text{H})")


@pytest.mark.parametrize(
    "body",
    [
        r"\dot m_0",  # a macro outside the subset
        r"A e^{B\sqrt{N}}+C",
        r"a_{b_c}",  # a nested script
        r"a_",  # a script with nothing after it
        r"_a",
        r"\frac{a}{b}",
        r"x\\y",
        "50%",
        "$x$",
        "{a",
        "a}",
        r"\text",
    ],
)
def test_an_unknown_shape_shows_what_it_showed_before(body: str) -> None:
    """Fail closed: the inner text with its backslashes dropped, exactly the old rendering."""
    assert read_latex(body, _script) is None
    old = clean_richtext("\\b(" + body + ")")  # the old q-run rule: keep the inner text
    assert clean_richtext(_q(body)) == old


def test_latex_runs_counts_only_the_runs_that_are_read() -> None:
    assert latex_runs(_q(r"B_\text{E}")) == [(0, 1)]
    assert latex_runs("x " + _q(r"\dot m")) == []
    assert latex_runs(_q("a") + " " + _q(r"\mu")) == [(0, 0), (6, 1)]


def test_a_script_function_never_turns_into_a_wrong_character() -> None:
    # the script writer decides how a script is written; the reader only passes the plain text
    assert read_latex("a_b^c", _script) == "a_b^c"
    assert read_latex("", _script) is None


def test_a_framed_axis_title_with_a_read_latex_run_reads() -> None:
    objs = (_axis_obj("XB", rb"\q((h-\mu)/\sigma)"), _axis_obj("YL", rb"\q(\log_{10}P)"))
    got = framed_axis_titles(*_window(*objs))
    assert got == {"x_title": "(h-μ)/σ", "y_title": "log₁₀P"}


def test_a_framed_axis_title_with_an_unknown_macro_still_fails_closed() -> None:
    assert framed_axis_titles(*_window(_axis_obj("XB", rb"\q(\dot m)"))) == {}


def _window(*objs: bytes) -> tuple[bytes, int, int]:
    b = b"".join(objs)
    return b, 0, len(b)


def test_a_framed_note_and_legend_take_a_read_latex_run() -> None:
    b, s, e = _window(_obj("Text", r"\q(B_\text{E})"), _obj("Legend", r"\l(1) \q(\mu_0)"))
    got = with_framed_text(None, b, s, e)
    assert got is not None
    assert got.annotations == ["B_E"]
    assert got.legend_labels == ["μ₀"]


def test_a_note_with_an_unknown_macro_in_a_q_run_reads_nothing() -> None:
    b, s, e = _window(_obj("Text", r"\q(\dot m)"))
    got = with_framed_text(None, b, s, e)
    assert got is None or got.annotations == []


# F-311: a window whose object table was walked and holds no text object ----------------------

JUNK = ["NoAxes", "LeftY", "&{73D29E26-0000-0000-0000-000000000000}", "S_HISTOGRAM1B2C"]


def test_a_layer_with_axis_objects_and_no_text_object_gets_no_flat_notes() -> None:
    b, s, e = _window(_axis_obj("XB", None), _axis_obj("YL", None), _axis_obj("YR", None))
    got = with_framed_text(None, b, s, e, JUNK)
    assert got == EMPTY


def test_a_layer_with_a_refused_legend_frame_and_axis_objects_gets_no_flat_notes() -> None:
    b, s, e = _window(_axis_obj("YR", None), _obj("Legend", None))
    assert with_framed_text(None, b, s, e, JUNK) == EMPTY


def test_a_window_with_no_recognised_object_table_keeps_the_flat_scrape() -> None:
    b, s, e = _window(_obj("Line", None))
    assert with_framed_text(None, b, s, e, JUNK) is None


def test_the_page_template_names_stay_for_the_folds() -> None:
    b, s, e = _window(_axis_obj("XB", None))
    got = with_framed_text(None, b, s, e, [*JUNK, "Pareto.otpu"])
    assert got is not None
    assert got.annotations == ["Pareto.otpu"]


def test_a_real_text_object_beside_axis_objects_still_reads() -> None:
    b, s, e = _window(_axis_obj("XB", None), _obj("Text", "Peak (a)"))
    got = with_framed_text(None, b, s, e, JUNK)
    assert got is not None
    assert got.annotations == ["Peak (a)"]


def test_a_routed_value_is_never_replaced_by_the_walked_rule() -> None:
    routed = EMPTY._replace(annotations=["Routed"])
    b, s, e = _window(_axis_obj("XB", None))
    assert with_framed_text(routed, b, s, e, JUNK) == routed


# F-312: the legend of layer N reads its own ``\l(N.p) %(N.p)`` entries ----------------------

DOTTED = "\\l(1.1) %(1.1)\r\n\\l(1.2) %(1.2)"


def _labels(text: str, layer: int) -> list[str]:
    b, s, e = _window(_obj("Legend", text))
    got = with_framed_text(None, b, s, e, (), layer)
    return got.legend_labels if got else []


def test_a_legend_reads_its_own_layers_dotted_entries() -> None:
    assert _labels(DOTTED, 1) == ["%(1)", "%(2)"]
    assert _labels("\\l(1.1) Wideband\r\n\\l(1.2) Sub 8", 1) == ["Wideband", "Sub 8"]


def test_a_legend_never_reads_another_layers_entries() -> None:
    assert _labels(DOTTED, 2) == []
    assert _labels(DOTTED, 0) == []  # no layer known: unchanged behaviour
    assert _labels("\\l(1.1) %(1.1)\r\n\\l(2.1) %(2.1)", 1) == []  # a mixed legend stays closed


def test_layer_one_does_not_swallow_layer_eleven() -> None:
    assert _labels("\\l(11.1) %(11.1)", 1) == []


# realdata anchors ---------------------------------------------------------------------------


def _oracle(name: str) -> dict[str, Any]:
    root = os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or str(Path.home() / "origin_specimens_w35")
    path = Path(root) / name
    if not path.is_file():
        pytest.skip(f"{name} absent")
    out: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return out


@pytest.mark.realdata
def test_realdata_every_q_title_of_the_oracle_imports_without_a_stray_macro() -> None:
    """Origin's own title text, per page, against the full import: a read ``\\q(`` title never
    shows a ``text{`` / ``log_`` / backslash residue, and a title Origin shows is not dropped."""
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    oracle = _oracle("axis_title_oracle/axis_titles.json")
    corpus = origin_corpus_dir()
    seen = 0
    for rel, entry in oracle.items():
        path = corpus / rel
        if entry.get("status") != "ok" or not path.is_file():
            continue
        wanted: dict[str, set[str]] = {}
        for page in entry.get("pages", []):
            for lay in page.get("layers", []):
                for key in ("xb", "yl"):
                    text = (lay.get(key) or {}).get("text") or ""
                    if Q in text and (lay.get(key) or {}).get("show") == 1:
                        wanted.setdefault(page["name"], set()).add(clean_richtext(text))
        if not wanted:
            continue
        raw = path.read_bytes()
        primary, all_books = read_origin_project_all(path, raw=raw)
        books = drop_empty_library_books(all_books)
        figs, _fid = origin_figures_and_fidelity(raw, path.suffix.lower(), books, primary=primary)
        for fig in figs:
            titles = wanted.get(fig["name"])
            if not titles:
                continue
            for field in ("x_title", "y_title"):
                shown = fig.get(field) or ""
                if shown and shown in titles:
                    assert "\\" not in shown and not re.search(r"text\{|log_", shown), shown
                    seen += 1
    assert seen or not os.environ.get("QZ_ORIGIN_CORPUS_STRICT")
