"""Fill under the curves of a waterfall, the export half (``calc.figure_waterfall_fill``)."""

from __future__ import annotations

from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)


def _body(**extra: Any) -> dict[str, Any]:
    return {
        "dataset": {
            "time": [1, 2, 3], "values": [[1, 4], [2, 5], [3, 6]], "labels": ["A", "B"],
            "units": ["", ""], "metadata": {},
        },
        "y_keys": [0, 1], "fmt": "png", "dpi": 80, "waterfall_offsets": [0, 5],
        "overrides": {"waterfall_fill": True}, **extra,
    }


def _rendered(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def test_the_first_curve_is_in_front_and_each_is_filled_in_the_axes_background(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ax = _rendered(monkeypatch, _body()).axes[0]
    lines = ax.get_lines()
    fills = [c for c in ax.collections if hasattr(c, "get_facecolor")]
    assert len(lines) == len(fills) == 2
    z = [a.get_zorder() for a in (lines[0], fills[0], lines[1], fills[1])]
    assert z == sorted(z, reverse=True)
    assert all(1.5 < v <= 1.9 for v in z)  # below the reference lines (2), spines and ticks (2.5)
    for f in fills:
        assert tuple(f.get_facecolor()[0]) == pytest.approx(tuple(ax.get_facecolor()))


def test_without_the_override_nothing_changes(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _body()
    body["overrides"] = {}
    ax = _rendered(monkeypatch, body).axes[0]
    assert not [c for c in ax.collections if hasattr(c, "get_facecolor")]
    assert len({ln.get_zorder() for ln in ax.get_lines()}) == 1


def test_hundreds_of_curves_keep_distinct_zorders_below_the_spines(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    n = 500
    body = _body()
    rows = [[float(r + c) for c in range(n)] for r in range(3)]
    body["dataset"] = {
        "time": [1, 2, 3], "values": rows,
        "labels": [f"c{i}" for i in range(n)], "units": [""] * n, "metadata": {},
    }
    body["y_keys"] = list(range(n))
    body["waterfall_offsets"] = [0.1 * i for i in range(n)]
    ax = _rendered(monkeypatch, body).axes[0]
    zs = [ln.get_zorder() for ln in ax.get_lines()]
    fz = [c.get_zorder() for c in ax.collections if hasattr(c, "get_facecolor")]
    both = [v for pair in zip(zs, fz, strict=True) for v in pair]
    assert len(set(both)) == 2 * n and both == sorted(both, reverse=True)
    assert max(both) <= 1.9 < min(sp.get_zorder() for sp in ax.spines.values())


def test_the_bottom_and_right_spines_stay_dark_with_the_fill() -> None:
    from io import BytesIO

    from PIL import Image

    r = client.post("/api/export/figure", json=_body())
    assert r.status_code == 200
    img = Image.open(BytesIO(r.content)).convert("L")
    w, h = img.size
    # The axes' bottom and right edge: the darkest row and column near the lower right.
    px = img.load()
    bottom = min(sum(px[x, y] for x in range(w // 4, w // 2)) / (w // 4) for y in range(h // 2, h))
    col = [sum(px[x, y] for y in range(h // 4, h // 2)) / (h // 4) for x in range(w // 2, w)]
    right = min(col)
    assert bottom < 120 and right < 120  # a dark spine, not a line painted over by a fill


def test_a_fit_overlay_is_drawn_above_every_fill() -> None:
    import matplotlib.pyplot as plt

    from quantized.calc.figure_overlay_scale import OVERLAY_STYLE_KEY, tag_overlay
    from quantized.calc.figure_waterfall_fill import apply_waterfall_fill

    fig, ax = plt.subplots()
    ln = [ax.plot([0, 1, 2], [i, i + 1, i], label=f"c{i}")[0] for i in range(3)]
    fit = ax.plot([0, 1, 2], [0.1, 0.9, 0.1])[0]
    for k, a in enumerate((*ln, fit)):
        a._qz_legend_slot = k  # type: ignore[attr-defined]
    tag_overlay(fit, {OVERLAY_STYLE_KEY: True})
    apply_waterfall_fill(ax, {"waterfall_fill": True})
    assert fit.get_zorder() > max(a.get_zorder() for a in ln)
    assert fit.get_zorder() < 2.0  # reference lines stay above it
    plt.close(fig)


def test_curves_of_one_measurement_are_filled_behind_both(monkeypatch: pytest.MonkeyPatch) -> None:
    """++ and -- of one measurement share an offset (a request that carries the series' offsets,
    so the legend order has them): neither's fill may lie over the other's line."""
    body = _body(waterfall_offsets=[0, 0, 5, 5])
    body["dataset"] = {
        "time": [1, 2, 3], "values": [[1, 1, 4, 4], [2, 2, 5, 5], [3, 3, 6, 6]],
        "labels": ["A", "B", "C", "D"], "units": ["", "", "", ""], "metadata": {},
    }
    body["y_keys"] = [0, 1, 2, 3]
    ax = _rendered(monkeypatch, body).axes[0]
    lines = ax.get_lines()
    fills = [c for c in ax.collections if hasattr(c, "get_facecolor")]
    assert len(lines) == len(fills) == 4
    first = [a.get_zorder() for a in (lines[0], lines[1], fills[0], fills[1])]
    second = [a.get_zorder() for a in (lines[2], lines[3], fills[2], fills[3])]
    assert first == sorted(first, reverse=True) and min(first) > max(second)
    assert max(f.get_zorder() for f in fills[:2]) < min(ln.get_zorder() for ln in lines[:2])
