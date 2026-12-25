"""``qz run`` refuses a recorded step parameter it does not know
(``recipe_params._STEP_KEYS``, a hand copy of what the app writes). This reads
the app's writers, so a key added there and not here fails the build instead of
making every newly recorded recipe unrunnable headless."""

from __future__ import annotations

import re
from pathlib import Path

from quantized.recipe_params import _STEP_KEYS

SRC = Path(__file__).resolve().parents[1] / "frontend" / "src"
_KIND = r'kind: "(fit|correction|expression)",\s*params'


def _code(path: Path) -> str:
    """The source without comments and without the contents of its strings."""
    text = path.read_text(encoding="utf-8")
    text = re.sub(r"/\*.*?\*/|(?<![:\\])//[^\n]*", "", text, flags=re.DOTALL)
    return re.sub(r'`[^`]*`|"[^"\n]*"', '""', text)


def _literal(text: str, start: int) -> str:
    """The balanced ``{...}`` opening at ``start``."""
    depth = 0
    for i in range(start, len(text)):
        depth += {"{": 1, "}": -1}.get(text[i], 0)
        if depth == 0:
            return text[start : i + 1]
    raise AssertionError("unbalanced object literal")


def _keys(literal: str) -> set[str]:
    """Every key of the literal and of the objects spread into it."""
    return set(re.findall(r"(?<=[{,])\s*([A-Za-z_]\w*)\s*(?=[:,}])", literal))


def _written() -> tuple[dict[str, set[str]], set[str]]:
    keys: dict[str, set[str]] = {"fit": set(), "correction": set(), "expression": set()}
    writers: set[str] = set()
    for path in sorted(SRC.rglob("*.ts*")):
        if ".test." in path.name:
            continue
        raw = path.read_text(encoding="utf-8")
        for m in re.finditer(_KIND, raw):
            kind = m.group(1)
            writers.add(path.name)
            code = _code(path)
            for n in re.finditer(r'kind: "",\s*params(: (?=\{))?', code):
                if n.group(1):  # an inline literal; fitStepParams(...) is read below
                    found = _keys(_literal(code, n.end()))
                    # Without a name, an "expression" is a worksheet operation: qz run
                    # refuses it under its own message, whatever its keys.
                    if kind == "correction" or (kind == "expression" and "name" in found):
                        keys[kind] |= found
    encoder = (SRC / "lib" / "fitStepParams.ts").read_text(encoding="utf-8")
    listed = re.search(r"for \(const k of \[(.*?)\] as const\)", encoder, re.DOTALL)
    head = re.search(r"const params: Record<string, unknown> = (\{[^}]*\})", encoder)
    assert listed and head, "fitStepParams.ts changed shape: update this reader"
    keys["fit"] |= set(re.findall(r'"(\w+)"', listed.group(1)))
    keys["fit"] |= _keys(head.group(1)) | set(re.findall(r"params\.(\w+) =", encoder))
    templates = _code(SRC / "lib" / "fitTemplates.ts")
    saved = re.search(r"const params: Record<string, unknown> = (?=\{)", templates)
    assert saved, "fitTemplates.ts changed shape: update this reader"
    keys["fit"] |= _keys(_literal(templates, saved.end()))
    return keys, writers


def test_every_parameter_the_app_records_is_one_qz_run_accepts() -> None:
    keys, writers = _written()
    # A new writer of these steps must be looked at here.
    assert writers == {
        "computedColumnsRun.ts", "computedErrorRun.ts", "correctionsRun.ts",
        "curveFitRun.ts", "derivedColumnRun.ts", "derivedWorksheetCreate.ts", "gadgetRun.ts",
        "miscActionsRun.ts", "spectralWorksheetsRun.ts", "worksheetStatsRun.ts",
    }  # fmt: skip
    # The reader still finds what it is meant to find.
    assert {"model", "constraints", "smearing", "fitTemplate"} <= keys["fit"]
    assert {"params", "bg"} <= keys["correction"]
    assert {"name", "expr", "errorSource", "sigmaUnit"} <= keys["expression"]
    for kind, written in keys.items():
        assert written - _STEP_KEYS[kind] == set(), kind
