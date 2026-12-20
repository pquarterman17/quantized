"""No module-level random generator in tests/.

A generator created at module level and drawn from by several tests hands each
test whatever the previous tests left in the stream, so its data depends on test
order and on how xdist splits the file (it failed a release gate in
``test_map_wavelet.py``). Create the generator inside the test or helper that
uses it, or take a ``_per_test_rng.per_test_rng(seed)`` (one stream per running
test). A module-level draw from numpy's or Python's global random state is the
same defect, and is refused too.
"""

from __future__ import annotations

import ast
from pathlib import Path

TESTS = Path(__file__).parent
_FACTORIES = {"default_rng", "RandomState", "Generator", "Random", "SeedSequence", "seed"}
_ALLOWED_FILES = {"_per_test_rng.py"}  # the helper's own module defines the safe wrapper


def _dotted(node: ast.AST) -> str:
    parts: list[str] = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
    return ".".join(reversed(parts))


def _is_random_call(call: ast.Call) -> bool:
    name = _dotted(call.func)
    global_state = name.startswith(("np.random.", "numpy.random.", "random."))
    return name.split(".")[-1] in _FACTORIES or global_state


def _shared_statements(body: list[ast.stmt]) -> list[ast.stmt]:
    """Statements that run at import time: the module's own, plus those of class bodies
    and module-level if/try/with blocks. Function bodies run per call and are skipped."""
    out: list[ast.stmt] = []
    for stmt in body:
        if isinstance(stmt, ast.FunctionDef | ast.AsyncFunctionDef):
            continue
        if isinstance(stmt, ast.ClassDef | ast.If | ast.Try | ast.With | ast.For | ast.While):
            for attr in ("body", "orelse", "finalbody"):
                out += _shared_statements(getattr(stmt, attr, []))
            for handler in getattr(stmt, "handlers", []):
                out += _shared_statements(handler.body)
            continue
        out.append(stmt)
    return out


def _offenders(source: str) -> list[int]:
    lines: list[int] = []
    for stmt in _shared_statements(ast.parse(source).body):
        nodes = list(ast.walk(stmt))
        # `default_rng(0).normal(...)` draws once from a generator nobody else holds
        oneshot = {
            id(n.func.value)
            for n in nodes
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and isinstance(n.func.value, ast.Call)
        }
        # a lambda body runs per call
        deferred = {id(c) for n in nodes if isinstance(n, ast.Lambda) for c in ast.walk(n)}
        for node in nodes:
            skipped = oneshot | deferred
            if isinstance(node, ast.Call) and id(node) not in skipped and _is_random_call(node):
                lines.append(node.lineno)
    return sorted(set(lines))


def test_no_test_module_creates_a_random_generator_at_import_time() -> None:
    found = {
        f"{path.name}:{n}"
        for path in TESTS.rglob("*.py")
        if path.name not in _ALLOWED_FILES and "fixtures" not in path.parts
        for n in _offenders(path.read_text("utf-8"))
    }
    assert not found, (
        "module-level random generator(s) shared by tests; make one per test "
        "(see tests/_per_test_rng.py): " + ", ".join(sorted(found))
    )


def test_the_guard_sees_the_shapes_it_exists_for() -> None:
    def check(source: str, lines: list[int]) -> None:
        assert _offenders(source) == lines

    check("import numpy as np\nRNG = np.random.default_rng(7)\n", [2])
    check("import numpy as np\nnp.random.seed(1)\n", [2])
    check("import numpy as np\nX = np.random.normal(size=3)\n", [2])
    check("import numpy as np\nclass T:\n    rng = np.random.default_rng(1)\n", [3])
    check("import numpy as np\nif True:\n    r = np.random.RandomState(1)\n", [3])
    check("import random\nR = random.Random(3)\n", [2])
    check("import numpy as np\nX = np.random.default_rng(0).normal(size=3)\n", [])
    # inside a function or a lambda: per call, so fine
    check("import numpy as np\ndef f():\n    return np.random.default_rng(1)\n", [])
    check("import numpy as np\nG = lambda: np.random.default_rng(1)\n", [])
    check("from _per_test_rng import per_test_rng\nRNG = per_test_rng(7)\n", [])
