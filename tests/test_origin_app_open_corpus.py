"""What the APP draws for every page of the local Origin corpus (realdata).

Each project's import (figures and books, every finite cell replaced by a number of its own, so a
drawn series names its column) goes through the real store in
``frontend/src/store/originCorpusOpen.test.ts``, which opens every layer and holds the rule: layers
Origin stacks on one frame show the same curves whichever of them is opened, and every curve of a
layer split over two Y scales is drawn whichever half is opened.
"""

from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.container import OriginProjectError
from quantized.routes._originimport import origin_import_payload

_FRONTEND = Path(__file__).parents[1] / "frontend"
_ROWS = 60  # enough to tell series apart; more where a page's plot range needs them


def _stamped(book: dict[str, Any], index: int, rows: int) -> dict[str, Any]:
    """``book`` cut to ``rows``, its finite cells numbered by book, column and row."""

    def cell(value: Any, column: int, row: int) -> Any:
        number = isinstance(value, (int, float)) and math.isfinite(value)
        return index * 1_000_000 + column * 1_000 + row if number else None

    time = [cell(v, 0, r) for r, v in enumerate(book["time"][:rows])]
    values = [
        [cell(v, c + 1, r) for c, v in enumerate(row)]
        for r, row in enumerate(book["values"][:rows])
    ]
    keep = {k: book[k] for k in ("labels", "units", "metadata")}
    return {"time": time, "values": values, **keep}


def _dump(path: Path, several_graphs: bool) -> dict[str, Any] | None:
    """The project's import, when a page of it has more than one layer (``several_graphs``: when it
    holds more than one graph)."""
    payload = origin_import_payload(path, full_books=True)
    figures = payload.get("figures") or []
    graphs = len({f.get("name") for f in figures})
    if graphs < 2 if several_graphs else graphs == len(figures):
        return None
    ends = [int(f["row_range"]["to"]) + 2 for f in figures if f.get("row_range")]
    rows = min(max([_ROWS, *ends]), 900)
    books = payload.get("books") or [payload]
    return {"figures": figures, "books": [_stamped(b, i, rows) for i, b in enumerate(books)]}


def write_dumps(target: Path, *, several_graphs: bool = False, every: int = 1) -> int:
    count = 0
    for i, path in enumerate(sorted(Path(origin_corpus_dir()).rglob("*.op*"))):
        if path.suffix.lower() not in (".opj", ".opju") or i % every:
            continue
        try:
            dump = _dump(path, several_graphs)
        except OriginProjectError:  # a corpus file the reader refuses has no page to open
            continue
        if dump:
            name = f"{i:04d}-{path.stem[:40]}.json"
            text = json.dumps(dump, default=str)
            (target / name).write_text(text, encoding="utf-8")
            count += 1
    return count


@pytest.mark.realdata
def test_every_layer_of_a_stacked_page_opens_the_same_curves(tmp_path: Path) -> None:
    npx = shutil.which("npx")
    if not Path(origin_corpus_dir()).is_dir() or not npx:
        pytest.skip("needs the Origin corpus and node")
    assert write_dumps(tmp_path) > 0
    run = subprocess.run(
        [npx, "vitest", "run", "src/store/originCorpusOpen.test.ts"],
        cwd=_FRONTEND,
        env={**os.environ, "QZ_ORIGIN_DUMP": str(tmp_path)},
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    assert run.returncode == 0, run.stdout[-6000:] + run.stderr[-3000:]
    # a skipped vitest run also exits 0: the counts file says the rules really ran
    counts = json.loads((tmp_path / "counts.json").read_text(encoding="utf-8"))
    assert min(counts[k] for k in ("pages", "splitHalves", "curves", "curvesOnOwnX")) > 0, counts
