"""Pareto export polish (wave 34 stat-look34): C1 the table's cells are centred under their
category, as the canvas draws them; C2 the cumulative line's end markers (its 0 % start and 100 %
end sit on the axes corners) are not clipped. Read back from the REAL export route's SVG."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Any

from test_stat_pareto_cutoff import FIX, client

from quantized.calc.figure_pareto import draw_pareto
from quantized.calc.figure_render import new_figure, render_scope

LABELS = ["weld"] * 10 + ["gap"] * 6 + ["paint"] * 5 + ["chip"] * 4 + ["rust"] * 4 + ["dent"]


def _svg(table: bool) -> ET.Element:
    req: dict[str, Any] = {**FIX["specimen_80"]["request"]}
    req["labels"], req["data"] = LABELS, []
    req["dist3"] = {**req["dist3"], "table": table}
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    return ET.fromstring(r.text)


def _group(root: ET.Element, gid: str) -> ET.Element:
    return next(e for e in root.iter() if e.get("id") == gid)


def test_every_table_cell_is_centred_under_its_category() -> None:
    with render_scope({}):
        fig = new_figure(figsize=(6, 4))
        ax = fig.subplots()
        draw_pareto(ax, [], LABELS, {"count": True, "table": True})
    cells = ax.tables[0].get_celld()
    body = [c for (r, col), c in cells.items() if r >= 1 and col >= 0]
    assert body and {c.get_text().get_ha() for c in body} == {"center"}
    # the header (the category names) was already centred: the rows now agree with it
    head = [c for (r, col), c in cells.items() if r == 0 and col >= 0]
    assert {c.get_text().get_ha() for c in head} == {"center"}


def test_the_cumulative_line_is_not_clipped_in_the_exported_svg() -> None:
    for table in (False, True):
        line = _group(_svg(table), "pareto-line")
        assert not any(e.get("clip-path") for e in line.iter()), "the end markers must be whole"


def test_the_clipped_artists_stay_clipped_elsewhere() -> None:
    bar = _group(_svg(False), "pareto-bar-0")
    assert any(e.get("clip-path") for e in bar.iter())  # only the line was unclipped
