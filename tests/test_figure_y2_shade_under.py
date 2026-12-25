"""A region shade of a further Y axis lies under every curve of the export, as it does on screen.

matplotlib paints a twin axes after its host, so a right-axis shade (zorder 0 *on the twin*) covered
the left axis' curves."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

matplotlib = pytest.importorskip("matplotlib")
matplotlib.use("Agg")

from matplotlib import pyplot as plt  # noqa: E402

from quantized.calc.figure_interleave import interleave_curves  # noqa: E402


def _figure(shade: bool) -> tuple[Any, Any, Any]:
    fig, host = plt.subplots(figsize=(3, 2), dpi=100)
    host.plot([0, 1], [0.5, 0.5], color="#000000", linewidth=8)
    twin = host.twinx()
    twin.plot([0, 1], [0.1, 0.1], color="#0000ff")
    twin.set_ylim(0, 1)
    if shade:
        twin.axvspan(0.4, 0.6, color="#ff0000", zorder=0)
    return fig, host, twin


def _pixel(fig: Any, host: Any, x: float, y: float) -> tuple[int, ...]:
    fig.canvas.draw()
    px, py = host.transData.transform((x, y))
    rgba = np.asarray(fig.canvas.buffer_rgba())
    return tuple(int(v) for v in rgba[rgba.shape[0] - int(round(py)), int(round(px)), :3])


@pytest.mark.parametrize("axis_of", [[0, 1], [1, 0]])
def test_a_right_axis_shade_does_not_cover_a_left_axis_curve(axis_of: list[int]) -> None:
    fig, host, twin = _figure(shade=True)
    interleave_curves({0: host, 1: twin}, axis_of)
    assert _pixel(fig, host, 0.5, 0.5) == (0, 0, 0)
    assert twin.patches[:] == [] and len(host.patches) == 1
    plt.close(fig)


def test_a_figure_without_a_shade_is_left_alone() -> None:
    fig, host, twin = _figure(shade=False)
    before = (list(host.get_children()), host.get_autoscalex_on(), twin.get_autoscaley_on())
    interleave_curves({0: host, 1: twin}, [0, 1])
    assert (list(host.get_children()), host.get_autoscalex_on(), twin.get_autoscaley_on()) == before
    plt.close(fig)
