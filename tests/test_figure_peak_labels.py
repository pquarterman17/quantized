"""Peak labels the app placed are laid out again at the export's own size: no text on a curve, on
another label, past the frame, and no leader across a text or another leader, at three widths."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from matplotlib.text import Annotation, Text

import quantized.calc.figure as fig_mod
from quantized.calc.figure import render_figure
from quantized.calc.figure_peak_labels import _Leader, curve_ink
from quantized.calc.peak_label_place import segments_cross

X = np.linspace(100.0, 3900.0, 1900)
CENTRES = [540, 700, 760, 910, 1030, 1070, 1180, 1370, 1450, 1490, 1600, 1940]
CENTRES += [2850, 2920, 3030, 3060]
HEIGHTS = [60, 90, 88, 35, 52, 30, 24, 30, 88, 86, 66, 20, 60, 89, 88, 73]


def _curve(sign: float) -> np.ndarray:
    y = np.full(X.size, 95.0 if sign < 0 else 5.0)
    for c, h in zip(CENTRES, HEIGHTS, strict=True):
        y = y + sign * h * np.exp(-4 * np.log(2) * ((X - c) / 22.0) ** 2)
    return np.asarray(y)


def _notes(y: np.ndarray, sign: float) -> list[dict[str, Any]]:
    out = []
    for c, h in zip(CENTRES, HEIGHTS, strict=True):
        i = int(np.argmin(abs(X - c)))
        out.append(
            {"x": float(X[i]), "y": float(y[i]), "text": f"{c}.00", "look": {"auto": sign * h}}
        )
    return out


def _render(width_in: float, sign: float) -> Any:
    captured: dict[str, Any] = {}
    real = fig_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        return real(fig, *a, **k)

    y = _curve(sign)
    with patch.object(fig_mod, "savefig_bytes", grab):
        render_figure(
            X, [("T", y)], fmt="png", width_in=width_in, overrides={"annotations": _notes(y, sign)}
        )
    return captured["fig"]


def _boxes(fig: Any) -> tuple[list[Any], list[Any], Any]:
    ax = fig.axes[0]
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()
    notes = [t for t in ax.texts if isinstance(t, Annotation) and t.get_visible()]
    boxes = [Text.get_window_extent(n, rend) for n in notes]
    leaders = [a for a in ax.get_children() if isinstance(a, _Leader)]
    paths = []
    for lead in leaders:
        lead.draw(rend)
        xy = lead.get_xydata()
        if len(xy):
            paths.append([tuple(map(float, p)) for p in xy])
    return boxes, paths, ax


@pytest.mark.parametrize("sign", [1.0, -1.0], ids=["peaks", "dips"])
@pytest.mark.parametrize("width", [3.4, 6.5, 10.0])
def test_labels_clear_at_every_figure_width(width: float, sign: float) -> None:
    fig = _render(width, sign)
    boxes, paths, ax = _boxes(fig)
    if width >= 5:
        assert len(boxes) >= 0.9 * len(CENTRES)
    shown = {n.get_text() for n in ax.texts if isinstance(n, Annotation) and n.get_visible()}
    ten = sorted(range(len(CENTRES)), key=lambda i: -HEIGHTS[i])[:10]
    assert {f"{CENTRES[i]}.00" for i in ten} <= shown, "the ten strongest are placed"
    dots = [
        a
        for a in ax.get_children()
        if str(getattr(a, "get_gid", lambda: "")() or "").startswith("annotation_dot_")
    ]
    assert sum(d.get_visible() for d in dots) == len(boxes), "a label left out leaves no dot"
    axbb = ax.get_window_extent()
    ink = curve_ink(fig, ax)
    for b in boxes:
        assert b.x0 >= axbb.x0 - 0.5 and b.x1 <= axbb.x1 + 0.5
        assert b.y0 >= axbb.y0 - 0.5 and b.y1 <= axbb.y1 + 0.5
        inside = (ink[:, 0] >= b.x0) & (ink[:, 0] <= b.x1)
        inside &= (ink[:, 1] >= b.y0) & (ink[:, 1] <= b.y1)
        assert not inside.any(), "text on a curve"
    for i, a in enumerate(boxes):
        for b in boxes[i + 1 :]:
            assert not a.overlaps(b), "text on text"
    for i, p in enumerate(paths):
        for q in paths[i + 1 :]:
            for a, b in zip(p[:-1], p[1:], strict=True):
                for c, d in zip(q[:-1], q[1:], strict=True):
                    assert not segments_cross(a, b, c, d), "crossing leaders"


def test_labels_left_out_are_reported_not_swallowed() -> None:
    from quantized.calc.figure_warnings import collect_figure_warnings

    y = _curve(1.0)
    with collect_figure_warnings() as notes:
        render_figure(
            X, [("T", y)], fmt="png", width_in=3.4, overrides={"annotations": _notes(y, 1.0)}
        )
    assert any("peak labels left out: no clear place at this size" in n for n in notes)
    with collect_figure_warnings() as wide:
        render_figure(
            X, [("T", y)], fmt="png", width_in=10.0, overrides={"annotations": _notes(y, 1.0)}
        )
    assert not any("peak labels left out" in n for n in wide)


def _render_with(width_in: float, layers: list[dict[str, Any]], notes: list[dict[str, Any]]) -> Any:
    captured: dict[str, Any] = {}
    real = fig_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        return real(fig, *a, **k)

    y = _curve(1.0)
    with patch.object(fig_mod, "savefig_bytes", grab):
        render_figure(
            X,
            [("T", y)],
            fmt="png",
            width_in=width_in,
            overrides={"annotations": _notes(y, 1.0) + notes, "layers": layers},
        )
    fig = captured["fig"]
    fig.canvas.draw()
    return fig


_TABLE = {
    "kind": "table",
    "at": [0.62, 0.3, 0.35, 0.3],
    "rows": [["Parameter", "Value"], ["A", "3.014 ± 0.010"], ["tau", "1.988 ± 0.018"]],
    "header": True,
}
_USER_NOTE = {"x": 1500.0, "y": 60.0, "text": "sample 7, 300 K, measured twice", "dot": False}


@pytest.mark.parametrize("width", [3.4, 6.5])
def test_no_label_or_leader_lands_on_a_table_or_a_note_the_user_wrote(width: float) -> None:
    from matplotlib.table import Table

    fig = _render_with(width, [_TABLE], [_USER_NOTE])
    ax = fig.axes[0]
    rend = fig.canvas.get_renderer()
    table = next(c for c in ax.get_children() if isinstance(c, Table)).get_window_extent(rend)
    user = next(
        Text.get_window_extent(t, rend) for t in ax.texts if t.get_text().startswith("sample 7")
    )
    labels = [
        t
        for t in ax.texts
        if isinstance(t, Annotation) and t.get_visible() and t.get_text()[0].isdigit()
    ]
    assert len(labels) >= 8, "labels were still placed"
    for t in labels:
        box = Text.get_window_extent(t, rend)
        assert not box.overlaps(table), f"{t.get_text()} on the table"
        assert not box.overlaps(user), f"{t.get_text()} on the user's note"
    for lead in [a for a in ax.get_children() if isinstance(a, _Leader)]:
        lead.draw(rend)
        xy = lead.get_xydata()
        for a, b in zip(xy[:-1], xy[1:], strict=False):
            for box in (table, user):
                assert not _hits(a, b, box), "a leader crosses the table or the note"


def _hits(a: Any, b: Any, box: Any) -> bool:
    from quantized.calc.peak_label_place import _segment_hits_rect

    return _segment_hits_rect(
        (float(a[0]), float(a[1])),
        (float(b[0]), float(b[1])),
        (float(box.x0), float(box.y0), float(box.x1), float(box.y1)),
    )
