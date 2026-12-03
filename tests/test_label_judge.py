"""The label judge's pure parts (``tools/plot_corpus/label_judge.py``): synthetic input only."""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))

import label_judge  # noqa: E402


def test_sheet_keys_follow_the_import() -> None:
    assert [label_judge.sheet_key("Book1", i) for i in range(3)] == ["Book1", "Book1@2", "Book1@3"]


def test_legend_entries_are_classed_by_what_the_app_can_do(tmp_path: Path) -> None:
    text = "\l(1) typed\r\n%(1)\r\n%(2,@LC)"
    layer = {"legend": {"text": text}}
    data = {"p.opju": {"status": "ok", "pages": [{"layers": [layer]}]}, "_meta": {}}
    path = tmp_path / "legends.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    got = label_judge.legend_tokens(path)
    assert got["typed text"] == 1
    assert got["%(n): resolved from the column label"] == 1
    assert got["%(n,@..) or %(?..): not resolved by the app"] == 1
