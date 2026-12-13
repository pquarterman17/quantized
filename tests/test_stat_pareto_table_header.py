"""The Pareto table's header names each category whole (#1414); twin of ``statParetoTable.test.ts``.

The header row used to be matplotlib's plain column labels at a fixed 8 pt, so a name wider than its
column printed over its neighbours. Measured here on the real artists: the header texts' pixel boxes
never overlap each other, never reach the table's rows, and every name (or each of its words) is
still there. The shared fit rule is ``calc.figure_label_fit``; the layout is
``calc.figure_pareto_table``.
"""

from __future__ import annotations

from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure_pareto import draw_pareto  # noqa: E402
from quantized.calc.figure_pareto_table import plan_table_header  # noqa: E402

NAMES = ["Solder bridge", "Insufficient flux", "Cold joint", "Component misaligned",
         "Missing component", "Tombstoning defect", "Lifted pad"]


def _draw(names: list[str], width: float = 7.0) -> tuple[Any, Any, Any]:
    labels = [n for i, n in enumerate(names) for _ in range(len(names) + 3 - i)]
    fig, ax = plt.subplots(figsize=(width, 4.2), dpi=100)
    draw_pareto(ax, [], labels, {"count": True, "table": True})
    fig.subplots_adjust(left=0.14, right=0.9, bottom=0.3)
    fig.canvas.draw()
    table = next(c for c in ax.get_children() if c.get_gid() == "pareto-table")
    return fig, ax, table


def _boxes(table: Any, row: int, fig: Any) -> list[tuple[str, Any]]:
    r = fig.canvas.get_renderer()
    return [(c.get_text().get_text(), c.get_text().get_window_extent(r))
            for (rw, col), c in sorted(table.get_celld().items()) if rw == row and col >= 0]


@pytest.mark.parametrize("names", [NAMES, [f"Electromigration{i}" for i in range(9)]])
def test_header_names_never_overlap_each_other_or_the_rows(names: list[str]) -> None:
    fig, _ax, table = _draw(names)
    head = _boxes(table, 0, fig)
    turned = any(c.get_text().get_rotation() for (rw, _), c in table.get_celld().items() if rw == 0)
    for (_, a), (_, b) in zip(head, head[1:], strict=False):
        if not turned:  # turned names' boxes overlap by construction; their lines do not
            assert a.x1 <= b.x0 + 0.5  # no two names share pixels
    rows_top = max(b.y1 for _, b in _boxes(table, 1, fig))
    assert min(b.y0 for _, b in head) >= rows_top - 0.5  # the header is above the first row
    flat = " ".join(t for t, _ in head).replace("\n", " ")
    for n in names:
        assert n in flat or all(w in flat for w in n.split())  # none dropped


def test_names_are_wrapped_at_their_words_not_cut() -> None:
    fig, _ax, table = _draw(NAMES)
    texts = [t for t, _ in _boxes(table, 0, fig)]
    assert "…" not in "".join(texts)
    assert "Component\nmisaligned" in texts


def test_names_no_word_break_can_fit_are_turned() -> None:
    names = [f"Electromigration{i}" for i in range(9)]
    fig, _ax, table = _draw(names)
    cells = [c for (rw, col), c in table.get_celld().items() if rw == 0 and col >= 0]
    assert {c.get_text().get_rotation() for c in cells} <= {45.0, 90.0}
    assert all(c.get_text().get_rotation() for c in cells)
    for _, b in _boxes(table, 0, fig):
        assert b.y0 >= 0  # the turned names stay on the figure


def test_plan_is_a_plain_row_when_names_fit() -> None:
    head = plan_table_header(["a", "b"], lambda s: 5.0 * len(s), 60.0)
    assert (head.rotation, head.scale, head.rows, head.texts) == (0, 1.0, 1.0, ["a", "b"])
