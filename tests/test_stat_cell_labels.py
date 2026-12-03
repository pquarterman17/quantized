"""Merged label cells of an Origin page in the export: a cell's text stays inside its run
(wave 45, ``stat-page-text``; screen twin ``statRenderAxes.fitCell``)."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_category_axis import style_category_axis  # noqa: E402


def _outer_labels(pairs: list[tuple[str, str]], width_in: float) -> list[str]:
    fig, ax = plt.subplots(figsize=(width_in, 3))
    ticks = list(range(len(pairs)))
    ax.set_xlim(-0.5, len(pairs) - 0.5)
    outer = style_category_axis(
        ax, ticks, [p[1] for p in pairs], tiered=True, tiers=pairs, fit="auto"
    )
    assert outer is not None
    fig.canvas.draw()
    texts = [t.get_text() for t in outer.xaxis.get_minorticklabels()]
    plt.close(fig)
    return texts


def test_a_merged_cell_wider_than_its_run_is_cut_and_a_short_one_is_not() -> None:
    long = "A merged cell with a very long name"
    pairs = [(long, ""), (long, ""), ("Clip 2", ""), ("Clip 2", "")]
    texts = _outer_labels(pairs, 3.0)
    assert texts[1] == "Clip 2"
    assert texts[0].endswith("…") and len(texts[0]) < len(long)


def test_a_roomy_axis_keeps_every_merged_cell_whole() -> None:
    pairs = [("Clip 1", ""), ("Clip 1", ""), ("Clip 2", ""), ("Clip 2", "")]
    assert _outer_labels(pairs, 8.0) == ["Clip 1", "Clip 2"]


def test_a_real_nested_axis_keeps_its_outer_text_whole() -> None:
    long = "A nested outer level with a long name"
    pairs = [(long, "a"), (long, "b"), ("Other", "a"), ("Other", "b")]
    assert _outer_labels(pairs, 3.0)[0] == long
