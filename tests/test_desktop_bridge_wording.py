"""What the desktop bridge and the .dwk readers say calls the document a project."""

from __future__ import annotations

import ast
import re
from pathlib import Path

import quantized

_BANNED = re.compile(r"\bworkspaces?\b", re.IGNORECASE)


def _prose(path: Path) -> list[str]:
    """String constants of one module, docstrings and identifiers left out."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    docstrings = {
        id(node.value)
        for node in ast.walk(tree)
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant)
    }
    return [
        node.value
        for node in ast.walk(tree)
        if isinstance(node, ast.Constant)
        and isinstance(node.value, str)
        and id(node) not in docstrings
        and " " in node.value.strip()
    ]


def test_desktop_and_project_file_messages_say_project() -> None:
    root = Path(quantized.__file__).parent
    bad = [
        f"{path.name}: {text}"
        for path in sorted([*root.glob("desktop*.py"), *root.glob("io/workspace_*.py")])
        for text in _prose(path)
        if _BANNED.search(text)
    ]
    assert bad == []
