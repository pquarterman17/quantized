"""A statistics export's footnote is wrapped to the figure's width (it was cut off at the edge)."""

from __future__ import annotations

from typing import Any

import matplotlib
import pytest

matplotlib.use("Agg")

from quantized.calc import figure_statplots as fs  # noqa: E402
from quantized.calc.figure_group_notes import wrap_footnote  # noqa: E402

LONG = (
    "Tukey HSD (all pairs, p adjusted), familywise alpha = 0.05; * p<0.05 ** p<0.01 "
    "*** p<0.001 **** p<0.0001"
)


def _render(monkeypatch: pytest.MonkeyPatch, width_in: float, caveat: str | None) -> Any:
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes

    def spy(fig: Any, *a: Any, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, *a, **k)

    monkeypatch.setattr(fs, "savefig_bytes", spy)
    data = [[1.0, 2.0, 3.0, 4.0, 9.0], [2.0, 3.0, 4.0, 5.0, 8.0]]
    fs.render_statplot_figure(
        "box", data, labels=["a", "b"], fmt="png", width_in=width_in, caveat=caveat
    )
    return seen["fig"]


def _extents(fig: Any) -> list[float]:
    r = fig.canvas.get_renderer()
    return [t.get_window_extent(r).x1 for t in fig.texts if t.get_text()]


@pytest.mark.parametrize("width_in", [3.5, 5.0, 7.2])
def test_every_footnote_line_ends_inside_the_figure(
    monkeypatch: pytest.MonkeyPatch, width_in: float
) -> None:
    fig = _render(monkeypatch, width_in, LONG)
    right = float(fig.bbox.width)
    ends = _extents(fig)
    assert ends and all(x <= right for x in ends)
    if width_in < 6:
        assert len(fig.texts) > 1  # the sentence is longer than the figure: it wrapped


def test_a_footnote_that_fits_is_left_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _render(monkeypatch, 7.2, "n small")
    assert [t.get_text() for t in fig.texts] == ["n small"]


def test_wrapping_keeps_every_word_and_breaks_only_at_spaces() -> None:
    fig = matplotlib.figure.Figure(figsize=(3.0, 2.0))
    fig.canvas = matplotlib.backends.backend_agg.FigureCanvasAgg(fig)
    out = wrap_footnote(fig, LONG + "\nsecond line")
    assert " ".join(out.split()) == " ".join((LONG + " second line").split())
    assert out.endswith("second line") or out.splitlines()[-1] in LONG + " second line"
