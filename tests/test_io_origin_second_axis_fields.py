"""Every field a figure can carry has a stated treatment in the second-axis split (F-1604).

The keys are collected, not listed by hand: from the decoders' and the fidelity code's reads and
writes on a figure, from the frontend's ``OriginFigure`` / ``OriginCurve`` contract, and (realdata)
from every figure of the local corpus.

The walk over the code is a second net only. It sees a key written as ``fig["k"]`` (or read so), not
one added by a patch dict, a constructor literal, a spread helper, ``update`` or under another
variable name. The first net is the check on what the steps PRODUCE (``conftest``'s
``_origin_figures_name_their_fields``).
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest

import quantized.io.origin_project as origin_project
from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import import_manifest, read_origin_project_all
from quantized.io.origin_project.container import OriginProjectError
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_second_axis_fields import CURVE_FIELDS, FIELDS

_PACKAGE = Path(origin_project.__file__).parent
_TYPES = Path(__file__).parents[1] / "frontend" / "src" / "lib" / "originFigureTypes.ts"
_FIGURE_NAMES = {"fig", "figure", "f"}
# read by the same names from objects that are not figures (saved matplotlib templates, workspaces)
_NOT_FIGURES = {"templates.py"}
# private keys, and the members of a frame read through the same short name
_NOT_A_FIELD = re.compile(r"^_|^(left|top|right|bottom)$")


def _text(node: ast.expr | None, consts: dict[str, str]) -> str | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    return consts.get(node.id) if isinstance(node, ast.Name) else None


def _code_keys() -> set[str]:
    keys: set[str] = set()
    for path in sorted(_PACKAGE.glob("*.py")):
        if path.name in _NOT_FIGURES:
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"))
        consts = {
            t.id: n.value.value
            for n in ast.walk(tree)
            if isinstance(n, ast.Assign) and isinstance(n.value, ast.Constant)
            for t in n.targets
            if isinstance(t, ast.Name) and isinstance(n.value.value, str)
        }

        def on_figure(node: ast.expr) -> bool:
            return isinstance(node, ast.Name) and node.id in _FIGURE_NAMES

        for n in ast.walk(tree):
            found: list[ast.expr | None] = []
            if isinstance(n, ast.Subscript) and on_figure(n.value):
                found = [n.slice]
            elif isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute):
                if n.func.attr in ("get", "pop", "setdefault") and on_figure(n.func.value):
                    found = n.args[:1]
            elif isinstance(n, ast.Dict) and any(
                k is None and on_figure(v) for k, v in zip(n.keys, n.values, strict=True)
            ):
                found = [k for k in n.keys if k is not None]
            elif isinstance(n, ast.For) and isinstance(n.iter, ast.Tuple):
                # a loop over key names that reads the figure by them (the fidelity note keys)
                if any(
                    isinstance(c, ast.Call)
                    and isinstance(c.func, ast.Attribute)
                    and c.func.attr == "get"
                    and on_figure(c.func.value)
                    for c in ast.walk(n)
                ):
                    found = list(n.iter.elts)
            keys.update(filter(None, (_text(x, consts) for x in found)))
    return {k for k in keys if not _NOT_A_FIELD.match(k)}


def _declared(name: str) -> set[str]:
    """The members of one exported interface, top level only."""
    body = _TYPES.read_text(encoding="utf-8").split(f"export interface {name} {{", 1)[1]
    body = body.split("\n}", 1)[0]
    body = re.sub(r"//[^\n]*", "", re.sub(r"/\*.*?\*/", "", body, flags=re.S))
    depth, top = 0, ""
    for ch in body:
        depth += ch in "{([<"
        depth -= ch in "})]>" and depth > 0
        if depth == 0:
            top += ch
    return set(re.findall(r"(?:^|;|\n)\s*(\w+)\??:", top))


def test_every_figure_key_the_code_or_the_app_names_has_a_treatment() -> None:
    code, declared = _code_keys(), _declared("OriginFigure")
    assert len(code) > 40 and len(declared) > 80  # the collectors still see the sources
    assert sorted((code | declared) - set(FIELDS)) == []


def test_every_curve_key_the_app_declares_has_a_treatment() -> None:
    declared = _declared("OriginCurve")
    assert len(declared) > 40
    assert sorted(declared - set(CURVE_FIELDS)) == []


@pytest.mark.realdata
def test_every_key_of_every_corpus_figure_has_a_treatment() -> None:
    root = origin_corpus_dir()
    if not root.is_dir():
        pytest.skip("corpus not present")
    keys: set[str] = set()
    curve_keys: set[str] = set()
    for path in sorted(root.rglob("*.opju")):
        data = path.read_bytes()
        if data.startswith(b"version https://git-lfs"):
            continue
        try:
            primary, books = read_origin_project_all(path)
        except OriginProjectError:
            continue  # a file of the corpus that is deliberately not a project
        figures, _ = origin_figures_and_fidelity(data, ".opju", books, primary)
        keys.update(k for f in figures for k in f)
        curve_keys.update(k for f in figures for c in f.get("curves") or [] for k in c)
    assert sorted(keys - set(FIELDS)) == []
    assert sorted(curve_keys - set(CURVE_FIELDS)) == []


def test_a_produced_key_with_no_entry_fails_however_it_was_added() -> None:
    """``conftest`` checks what the split is given: a patch dict, a spread, anything."""
    patch = {"zz_new": 1}
    with pytest.raises(AssertionError, match="zz_new"):
        import_manifest.split_second_axis([{"name": "G", "curves": [], **patch}])
    with pytest.raises(AssertionError, match="zz_curve"):
        import_manifest.split_second_axis([{"name": "G", "curves": [{"zz_curve": 1}]}])
