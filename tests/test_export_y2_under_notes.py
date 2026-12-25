"""A double-Y figure whose right-axis curve is moved under a note: the move keeps what the curve
looks like, and no shade of its axis ends up over it."""

from __future__ import annotations

import io
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from PIL import Image

from quantized.routes.export_figures import FigureRequest, export_figure

_X = np.linspace(0.0, 10.0, 60)
_ORANGE = (255, 127, 14)


def _render(
    monkeypatch: pytest.MonkeyPatch,
    notes: list[dict[str, Any]],
    style: dict[str, Any] | None = None,
    shade: dict[str, Any] | None = None,
) -> tuple[Any, Any]:
    """The drawn figure and its pixels."""
    seen: list[Any] = []
    savefig = matplotlib.figure.Figure.savefig

    def keep(fig: Any, *args: Any, **kwargs: Any) -> Any:
        out = savefig(fig, *args, **kwargs)
        seen.append(fig)
        return out

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", keep)
    values = np.column_stack([0 * _X + 0.6, 2 + np.sin(_X) * 0.9, np.linspace(0.1, 1, 60)])
    overrides: dict[str, Any] = {
        "legend": {"show": False},
        "annotations": notes,
        "x_lim": [0.0, 10.0],
        "y_lim": [0.0, 4.0],
        "y2_lim": [0.0, 4.0],
    }
    if shade is not None:
        band = {"x1": 3.0, "x2": 7.0, "y1": 0.0, "y2": 4.0, "fill": "#99ccff"}
        overrides["region_shades"] = [{**band, "full_height": True, "axis": 1, **shade}]
    body = export_figure(
        FigureRequest(
            width_in=4.0,
            height_in=2.6,
            dpi=130,
            fmt="png",
            dataset={
                "time": _X.tolist(),
                "values": values.tolist(),
                "labels": ["a", "b", "c"],
                "units": ["", "", ""],
                "metadata": {},
            },
            y_keys=[0, 1],
            y2_keys=[1],
            series_styles=[
                {"color": "#1f77b4"},
                {"color": "#ff7f0e", "line_width": 3, **(style or {})},
            ],
            overrides=overrides,
        )
    ).body
    return seen[-1], np.asarray(Image.open(io.BytesIO(body)).convert("RGB")).astype(int)


def _orange(pixels: Any) -> Any:
    return np.abs(pixels - _ORANGE).sum(2) < 25


def _note(x: float, y: float, text: str) -> dict[str, Any]:
    return {"x": x, "y": y, "text": text, "corner": True, "dot": False}


_CROSSED = _note(3.2, 2.3, "MMMMMMM")


@pytest.mark.parametrize("opacity", [0.25, 1.0])
def test_a_shade_of_the_right_axis_stays_under_its_curve_with_a_note_on_it(
    monkeypatch: pytest.MonkeyPatch, opacity: float
) -> None:
    shade = {"opacity": opacity}
    _, without = _render(monkeypatch, [], shade=shade)
    _, away = _render(monkeypatch, [_note(4.0, 3.7, "Note")], shade=shade)
    assert _orange(away).sum() >= _orange(without).sum() - 5
    _, crossed = _render(monkeypatch, [_CROSSED], shade=shade)
    assert _orange(crossed).sum() >= _orange(without).sum() - 40  # what the letters cover


@pytest.mark.parametrize("mapped", ["color_by", "size_by"])
def test_mapped_symbols_of_a_right_axis_stand_under_a_note(
    monkeypatch: pytest.MonkeyPatch, mapped: str
) -> None:
    fig, _ = _render(monkeypatch, [_CROSSED], {mapped: 2, "marker": "o", "marker_size": 9})
    (note,) = [t for t in fig.axes[0].texts if t.get_text() == "MMMMMMM"]
    assert not fig.axes[1].collections, "the symbols stayed over the host axes"
    symbols = [c for c in fig.axes[0].collections if len(c.get_offsets())]
    assert symbols and all(c.get_zorder() < note.get_zorder() for c in symbols)


def test_the_moved_symbols_on_the_frame_stay_whole(monkeypatch: pytest.MonkeyPatch) -> None:
    style = {"marker": "o", "marker_size": 7}
    _, without = _render(monkeypatch, [], style)
    _, crossed = _render(monkeypatch, [_CROSSED], style)
    a, b = (np.where(_orange(p).any(0))[0] for p in (without, crossed))
    assert (b.min(), b.max()) == (a.min(), a.max())


@pytest.mark.parametrize("sided", [{}, {"full_height": False}])
def test_a_right_axis_shade_lies_under_the_left_axis_curve(
    monkeypatch: pytest.MonkeyPatch, sided: dict[str, Any]
) -> None:
    def blue(pixels: Any) -> int:
        return int((np.abs(pixels - (31, 119, 180)).sum(2) < 25).sum())

    plain = blue(_render(monkeypatch, [])[1])
    fig, shaded = _render(monkeypatch, [], shade={"opacity": 0.9, **sided})
    assert plain > 100
    assert blue(shaded) > 0.95 * plain  # the left axis' flat curve keeps its colour
    assert int((np.abs(shaded - _ORANGE).sum(2) < 25).sum()) > 100
