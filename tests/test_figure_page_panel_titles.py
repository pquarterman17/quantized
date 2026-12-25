"""A panel's own title on the exported page (F-1614, ``calc.figure_page_panel_titles``): printed
over its panel, clear of every other drawn text, every panel and the page edge, whatever the page
width; the page makes the room. The text boxes are measured on the drawn page."""

from __future__ import annotations

import itertools
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.text import Text

from quantized.app import create_app
from quantized.calc import figure_page as fp
from quantized.calc.figure_page_panel_titles import TITLE_GID

LONG = "Test #3-10 seconds (Samsung 30T)"


def _grid(titles: list[str | None], rows: int, cols: int, **more: Any) -> list[fp.PagePanel]:
    """A tight page: the rows' gaps hold the numbers and the axis titles, and nothing more."""
    x = np.linspace(0.0, 100.0, 30)
    w, h = 0.86 / cols, 0.96 / rows
    return [
        fp.PagePanel(
            x=x,
            series=[("s", x * (k + 1))],
            row=0,
            col=0,
            x_label="State of Charge (%)",
            y_label="State of Power (W)",
            page_rect=(0.08 + (k % cols) * w * 1.05, 0.02 + (k // cols) * h, w * 0.72, h * 0.72),
            panel_title={"text": t, "pt": 7.0, "tick": 6.0} if t else None,
            **more,
        )
        for k, t in enumerate(titles)
    ]


def _drawn(
    monkeypatch: pytest.MonkeyPatch, panels: list[fp.PagePanel], width: float
) -> tuple[Any, list[tuple[str, bool, Any]]]:
    held: list[Any] = []
    monkeypatch.setattr(fp, "savefig_bytes", lambda fig, *_a, **_k: held.append(fig) or b"")
    fp.render_figure_page(panels, rows=1, cols=1, width_in=width, height_in=width * 0.75)
    fig = held[0]
    texts: dict[int, tuple[str, bool, Any]] = {}
    real = Text.draw

    def draw(self: Text, renderer: Any, *a: Any, **k: Any) -> Any:
        if self.get_visible() and self.get_text().strip():
            box = self.get_window_extent(renderer)
            texts[id(self)] = (self.get_text(), self.get_gid() == TITLE_GID, box)
        return real(self, renderer, *a, **k)

    monkeypatch.setattr(Text, "draw", draw)
    fig.canvas.draw()
    return fig, list(texts.values())


def _meets(a: Any, b: Any) -> bool:
    return bool(min(a.x1, b.x1) - max(a.x0, b.x0) > 1.0 and min(a.y1, b.y1) - max(a.y0, b.y0) > 1.0)


@pytest.mark.parametrize("width", [3.5, 7.0, 10.0])
@pytest.mark.parametrize(("rows", "cols"), [(1, 3), (2, 2), (3, 3)])
def test_a_title_meets_no_text_no_panel_and_no_page_edge(
    monkeypatch: pytest.MonkeyPatch, width: float, rows: int, cols: int
) -> None:
    titles: list[str | None] = [LONG if k % 2 == 0 else f"MB {k}" for k in range(rows * cols)]
    fig, texts = _drawn(monkeypatch, _grid(titles, rows, cols), width)
    mine = [t for t in texts if t[1]]
    if width >= 7:
        assert " ".join(t[0] for t in mine).count("Samsung") == (rows * cols + 1) // 2
    assert mine
    for a, b in itertools.product(mine, [t for t in texts if not t[1]]):
        assert not _meets(a[2], b[2]), (a[0], b[0])
    for a, b in itertools.combinations(mine, 2):
        assert not _meets(a[2], b[2]), (a[0], b[0])
    for text, _, box in mine:
        assert all(not _meets(box, ax.get_window_extent()) for ax in fig.axes), text
        assert box.x0 >= -1 and box.y0 >= -1
        assert box.x1 <= fig.bbox.width + 1 and box.y1 <= fig.bbox.height + 1


def test_the_row_stays_level_and_a_page_without_titles_keeps_its_frames(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    plain, _ = _drawn(monkeypatch, _grid([None] * 4, 2, 2), 7.0)
    was = [ax.get_position().bounds for ax in plain.axes]
    monkeypatch.undo()
    fig, _ = _drawn(monkeypatch, _grid([LONG, None, None, None], 2, 2), 7.0)
    now = [ax.get_position().bounds for ax in fig.axes]
    assert now[0][3] < was[0][3] and now[1] == pytest.approx((*was[1][:3], now[0][3]))
    assert now[2:] == [pytest.approx(b) for b in was[2:]]


def test_a_panel_the_user_placed_is_not_moved(monkeypatch: pytest.MonkeyPatch) -> None:
    panels = _grid([LONG] * 3, 1, 3)
    for p in panels:
        object.__setattr__(p, "panel_title", {**(p.panel_title or {}), "held": True})
    fig, texts = _drawn(monkeypatch, panels, 7.0)
    for ax, p in zip(fig.axes, panels, strict=True):
        x, y, w, h = p.page_rect  # type: ignore[misc]
        assert ax.get_position().bounds == pytest.approx((x, 1 - y - h, w, h))
    assert not any(t[1] for t in texts)  # no room over the frame, so no title on top of it


def test_the_route_takes_a_panel_title() -> None:
    data = {"time": [0.0, 1.0], "values": [[0.0], [1.0]], "labels": ["a"], "units": [""]}
    panel: dict[str, Any] = {
        "figure": {"dataset": data},
        "row": 0,
        "col": 0,
        "page_rect": [0.2, 0.2, 0.6, 0.6],
        "panel_title": {"text": "MB 1", "pt": 7, "tick": 6},
    }
    body = {"panels": [panel], "rows": 1, "cols": 1, "fmt": "svg"}
    client = TestClient(create_app())
    r = client.post("/api/export/figure-page", json=body)
    assert r.status_code == 200, r.text
    assert f'id="{TITLE_GID}' in r.text
    panel["panel_title"] = {"text": "MB 1", "pt": 0}
    assert client.post("/api/export/figure-page", json=body).status_code == 422
