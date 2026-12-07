"""No-COM tests for ``tools/plot_corpus/legend_oracle.py`` (never starts Origin)."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools" / "plot_corpus"))

import legend_oracle  # noqa: E402


class _App:
    def __init__(self, objects: str) -> None:
        self.objects = objects
        self.saved = 0

    def LTStr(self, name: str) -> str:  # noqa: N802
        return {"__acc$": "Graph1|sparkline2|", "__o$": self.objects}[name]

    def Save(self, *_: Any) -> bool:  # noqa: N802
        self.saved += 1
        return True


class _Session:
    """One page, one layer: a Legend, a Text, axis furniture and a plot name."""

    def __init__(self) -> None:
        self.app = _App("XB;RLX1_2_0;Legend;Text;Book1_A;")
        self.cmds: list[str] = []

    def lt(self, cmd: str) -> bool:
        self.cmds.append(cmd)
        return True

    def ltn(self, expr: str) -> float | None:
        if expr == "page.nlayers":
            return 1.0
        if expr in ("exist(Legend, 16)", "exist(Text, 16)"):
            return 16.0
        if expr == "Text.x":
            return 0.25
        return 0.0

    def lts(self, expr: str) -> str:
        return {
            "page.longname$": "Long",
            "legend.text$": "\\l(1) %(1)",
            "Text.text$": "\\b(note)",
        }.get(expr, "")


def test_layer_records_legend_and_text_raw_and_counts_furniture() -> None:
    s = _Session()
    pages = legend_oracle.read_project(s)
    assert pages[0]["name"] == "Graph1" and pages[-1] == {"skipped_sparklines": 1}
    layer = pages[0]["layers"][0]
    assert layer["legend"]["exists"] is True and layer["legend"]["text"] == "\\l(1) %(1)"
    assert [o["name"] for o in layer["objects"]] == ["Text"]  # plot name: exist() == 0
    assert layer["objects"][0]["text"] == "\\b(note)" and layer["objects"][0]["x"] == 0.25
    assert layer["furniture_objects"] == 2
    assert 'qz_objects("Graph1", 0)' in "".join(s.cmds)
    assert not any("doc -s" in c for c in s.cmds) and s.app.saved == 0


def test_missing_legend_records_only_exists_false() -> None:
    class NoLegend(_Session):
        def ltn(self, expr: str) -> float | None:
            return 0.0 if expr.startswith("exist(Legend") else super().ltn(expr)

    assert legend_oracle.read_legend(NoLegend()) == {"exists": False}


def test_totals_count_legends_and_text_objects() -> None:
    layer = {"legend": {"exists": True}, "objects": [{}, {}]}
    data = {
        "_meta": {},
        "a.opju": {
            "status": "ok",
            "pages": [{"layers": [layer, layer]}, {"skipped_sparklines": 1}],
        },
        "b.opju": {"status": "failed"},
    }
    assert legend_oracle.totals(data) == {"legends": 2, "text_objects": 4}


def test_main_refuses_an_out_inside_the_repo() -> None:
    with pytest.raises(SystemExit):
        legend_oracle.main(["--out", str(ROOT / "oracle_out")])


def test_the_origin_c_enumerator_exists() -> None:
    src = (ROOT / "tools" / "plot_corpus" / "qz_tree.c").read_text(encoding="utf-8")
    assert "string qz_objects(" in src
