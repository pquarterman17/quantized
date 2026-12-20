"""The Figure Page preview places the peak labels and the automatic legend where the export does.

The preview draws its figure once before the layout and at its own resolution; neither may decide
which labels are left out or which corner the legend takes."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from matplotlib.figure import Figure
from matplotlib.text import Annotation

from quantized.calc.figure import render_figure, render_figure_map
from quantized.calc.figure_peak_labels import _Leader, add_leader, mark_peak_label
from quantized.calc.figure_render import new_figure, render_scope

X = np.linspace(400.0, 3800.0, 3000)
AT = np.array([520, 700, 760, 905, 1030, 1070, 1180, 1345, 1450, 1495, 1600, 1745, 1870, 1945])
AT = np.concatenate([AT, [2330, 2640, 2850, 2925, 3025, 3065, 3630]]).astype(float)
DEPTH = 0.15 + 0.75 * np.abs(np.sin(1.7 * np.arange(AT.size)))


def _spectrum() -> np.ndarray:
    dips = DEPTH * np.exp(-(((X[:, None] - AT) / 14.0) ** 2))
    return np.asarray(0.9 - 0.95 * dips.max(axis=1) + 0.01 * np.sin(X / 23.0))


def _labels(y: np.ndarray) -> list[dict[str, Any]]:
    return [
        {
            "x": float(c),
            "y": float(np.interp(c, X, y)),
            "text": f"{c:.2f}",
            "look": {"rotate": 90, "dx": 0.4, "dy": 1.1, "auto": -float(d)},
        }
        for c, d in zip(AT, DEPTH, strict=True)
    ]


def _laid_out(call: Any, width: float, dpi: int) -> tuple[list[Any], list[float]]:
    """What is written: each label shown with its offset in points, and the legend's corner as
    shares of the page."""
    got: list[Any] = []
    real = Figure.savefig

    def grab(self: Figure, *a: Any, **k: Any) -> Any:
        out = real(self, *a, **k)
        ax = self.axes[0]
        notes = [t for t in ax.texts if isinstance(t, Annotation) and t.get_visible()]
        shown = sorted((t.get_text(), *(round(float(v), 2) for v in t.xyann)) for t in notes)
        self.canvas.draw()
        box = ax.get_legend().get_window_extent(self.canvas.get_renderer())  # type: ignore[attr-defined]
        size = self.bbox.size
        got.append((shown, [float(box.x0 / size[0]), float(box.y0 / size[1])]))
        return out

    y = _spectrum()
    with patch.object(Figure, "savefig", grab):
        call(
            X,
            [("Transmittance", y), ("fit: 21 peaks", y * 0.995)],
            width_in=width,
            dpi=dpi,
            overrides={"legend": {"show": True, "loc": "auto"}, "annotations": _labels(y)},
        )
    out: tuple[list[Any], list[float]] = got[-1]
    return out


@pytest.mark.parametrize("width", [3.4, 6.5])
def test_the_preview_shows_the_labels_and_the_legend_the_export_writes(width: float) -> None:
    export, corner = _laid_out(render_figure, width, 300)
    assert export
    for dpi in (100, 120, 192):
        shown, at = _laid_out(render_figure_map, width, dpi)
        assert shown == export, dpi
        assert at == pytest.approx(corner, abs=0.02), dpi


def test_a_label_still_to_be_laid_out_does_not_choose_the_legends_corner() -> None:
    """The preview's first draw leaves a label and its leader line at an old place (here: across
    the upper right corner). The legend, placed before the labels are laid out, ignores both."""
    with render_scope():
        fig = new_figure(figsize=(3.4, 4.0), dpi=100)
        ax = fig.subplots()
        ax.plot([0, 1], [0, 0], label="Transmittance")
        ax.set_ylim(-0.1, 1.0)
        note = ax.annotate("674.91", xy=(0.9, 0.0), xytext=(0.9, 0.9), textcoords="data")
        mark_peak_label(note, 1.0)
        add_leader(ax, note)
        legend = ax.legend(loc="best")
        fig.canvas.draw()
        frame = ax.get_window_extent(fig.canvas.get_renderer())  # type: ignore[attr-defined]
        box = legend.get_window_extent(fig.canvas.get_renderer())  # type: ignore[attr-defined]
        assert box.x1 > frame.x0 + 0.9 * frame.width and box.y1 > frame.y0 + 0.9 * frame.height


@pytest.mark.parametrize("width", [3.4, 6.5])
def test_a_leader_is_the_same_line_at_every_resolution(width: float) -> None:
    """A PDF is drawn at 72 dpi, an image at 300, the layout at 100. The line the layout kept clear
    of the other labels is the one written, whatever the width of a text at that resolution."""
    y = _spectrum()
    got: list[Figure] = []
    real = Figure.savefig

    def grab(self: Figure, *a: Any, **k: Any) -> Any:
        got.append(self)
        return real(self, *a, **k)

    with patch.object(Figure, "savefig", grab):
        render_figure(X, [("T", y)], width_in=width, dpi=100, overrides={"annotations": _labels(y)})
    fig, seen = got[-1], []
    ax = fig.axes[0]
    for dpi in (100, 72, 300, 600):
        fig.set_dpi(dpi)
        fig.canvas.draw()
        lines = []
        for line in (a for a in ax.lines if isinstance(a, _Leader) and a._note.get_visible()):
            dot = ax.transData.transform(line._note.xy)
            xy = np.asarray(line.get_xydata(), dtype=float)
            lines.append((line._note.get_text(), ((xy - dot) * 72 / dpi if len(xy) else xy)))
        seen.append(lines)
    assert any(len(xy) for _, xy in seen[0])  # some label does have a leader
    for lines in seen[1:]:
        for (text, want), (same, xy) in zip(seen[0], lines, strict=True):
            assert text == same and want.shape == xy.shape, text
            np.testing.assert_allclose(xy, want, atol=0.05, err_msg=text)
