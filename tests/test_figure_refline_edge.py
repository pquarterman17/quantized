"""An Origin axis begin / end line in the export: on the edge of the axes whatever the limits are
(never at the number stored at import), labelled with that limit, and no off-scale warning."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import pytest

from quantized.calc.figure_decor import _apply_ref_lines, _validate_ref_lines
from quantized.calc.figure_warnings import collect_figure_warnings


def _line(axis: str, edge: str, **more: object) -> dict[str, object]:
    return {"axis": axis, "value": 100.0, "edge": edge, **more}


@pytest.mark.parametrize("limits", [(300.0, 1000.0), (200.0, 1200.0), (400.0, 500.0), (9.0, 1.0)])
def test_a_frame_line_is_drawn_on_the_edge_at_any_range(limits: tuple[float, float]) -> None:
    fig, ax = plt.subplots()
    ax.set_xlim(*limits)
    ax.set_ylim(*limits)
    lines = [_line(a, e) for a in ("x", "y") for e in ("from", "to")]
    with collect_figure_warnings() as warned:
        _apply_ref_lines(ax, lines)
    at = ax.transAxes.inverted()
    drawn = [at.transform(ln.get_transform().transform(ln.get_xydata())) for ln in ax.lines]
    assert [d.round(6).tolist() for d in drawn] == [
        [[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0], [1, 0]], [[0, 1], [1, 1]],
    ]  # fmt: skip
    assert not any(ln.get_clip_on() for ln in ax.lines) and ax.get_xlim() == limits
    assert not list(warned)
    plt.close(fig)


def test_shown_as_its_value_it_is_labelled_with_the_limit() -> None:
    fig, ax = plt.subplots()
    ax.set_ylim(0.0, 150.0)
    _apply_ref_lines(ax, [_line("y", "to", show_value=True)])
    assert [t.get_text() for t in ax.texts] == ["150"]
    plt.close(fig)


def test_an_unknown_edge_is_refused() -> None:
    with pytest.raises(ValueError, match="edge"):
        _validate_ref_lines([_line("x", "left")])
