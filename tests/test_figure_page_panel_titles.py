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
from quantized.calc.figure_warnings import collect_figure_warnings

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


def _with_legend(title: str, names: list[str], top: float, **more: Any) -> fp.PagePanel:
    x = np.linspace(0.0, 10.0, 20)
    return fp.PagePanel(
        x=x, series=[(n, x * (k + 1)) for k, n in enumerate(names)], row=0, col=0,
        page_rect=(0.12, top, 0.8, 0.9 - top),
        overrides={"legend": {"show": True, "loc": "axes", "anchor": [0.0, -1.0]}},
        panel_title={"text": title, "pt": 7.0, "tick": 6.0, **more},
    )


@pytest.mark.parametrize("width", [3.5, 7.0, 10.0])
@pytest.mark.parametrize("top", [0.03, 0.12, 0.25])
@pytest.mark.parametrize("names", [["CDL-B", "CDL-D", "CDL-C"], ["A long name of a curve " * 2]])
def test_a_title_and_a_legend_above_the_same_frame(
    monkeypatch: pytest.MonkeyPatch, width: float, top: float, names: list[str]
) -> None:
    """Both are printed, neither on the other; the title stands beside the legend, as Origin prints
    it, or over it."""
    fig, texts = _drawn(monkeypatch, [_with_legend("Limited to 1 Layer", names, top)], width)
    ax = fig.axes[0]
    box, frame = ax.get_legend().get_window_extent(), ax.get_window_extent()
    mine = [b for _, title, b in texts if title]
    assert mine and " ".join(t for t, title, _ in texts if title) == "Limited to 1 Layer"
    assert all(b.y0 >= frame.y1 and not _meets(b, box) for b in mine)
    assert box.y0 >= frame.y1 - 1 or box.y1 <= frame.y1 + 1  # above the frame or in it, not across


def test_a_legend_goes_inside_when_a_placed_panel_has_no_room_for_both(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    name = "A long name of a curve that is just as wide as its own plot is"
    panel = _with_legend("A caption", [name], 0.09, held=True)
    fig, texts = _drawn(monkeypatch, [panel], 5.0)
    ax = fig.axes[0]
    assert [t for t, title, _ in texts if title] == ["A caption"]
    assert ax.get_legend().get_window_extent().y1 <= ax.get_window_extent().y1 + 1


def test_a_note_that_moves_above_the_frame_does_not_cost_the_title_its_place(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A long note that reaches the next panel's Y title is moved up to its top once the page is
    finished: after the room was measured. The frames are then lowered further, at one more look."""
    x = np.linspace(0.0, 120.0, 30)
    panels = [
        fp.PagePanel(
            x=x, series=[("s", x)], row=0, col=0,
            x_label="True SOP (W)", y_label="Estimated SOP (W)",
            overrides={"x_lim": [-5, 120], "y_lim": [-5, 120], "legend": {"show": False}},
            page_rect=(0.0515 + 0.3413 * k, 0.0585, 0.2513, 0.7794),
            origin_text={"tick": 6, "x_title": 6, "y_title": 6, "plot_title": 7},
            panel_title={"text": f"Random state = 1{k}", "pt": 7, "tick": 6},
            page_labels=[{"text": "Test RMSE  = 7.78±1.82 W\nTrain RMSE = 2.08±0.20 W",
                          "u": 0.33, "v": 0.817, "pt": 6}],
        )
        for k in range(3)
    ]
    held: list[Any] = []
    monkeypatch.setattr(fp, "savefig_bytes", lambda fig, *_a, **_k: held.append(fig) or b"")
    fp.render_figure_page(panels, rows=1, cols=3, width_in=6.89, height_in=2.2217,
                          origin_page={"ref_width_in": 6.89, "ref_frac": 1})
    assert [t and " ".join(t.lines) for t in held[0].qz_panel_titles] == [
        f"Random state = 1{k}" for k in range(3)
    ]


def test_a_title_left_off_is_said_once_for_the_page() -> None:
    def notes(titles: list[str | None]) -> list[str]:
        panels = _grid(titles, 1, 3)
        for p in panels:
            if p.panel_title:
                object.__setattr__(p, "panel_title", {**p.panel_title, "held": True})
        with collect_figure_warnings() as got:
            fp.render_figure_page(panels, rows=1, cols=1, width_in=7.0, height_in=5.0)
        return [n for n in got if "panel title" in n]

    assert notes([LONG, None, None]) == [
        "Panel (a): the panel title was left off, there was no room."
    ]
    assert notes([LONG, None, LONG]) == [
        "Panels (a), (c): the panel titles were left off, there was no room."
    ]
    assert notes([None] * 3) == []


def test_a_shortened_title_is_said_too_in_the_same_line(monkeypatch: pytest.MonkeyPatch) -> None:
    long = "Magnetization as a function of temperature under a field along the easy axis"
    figs: list[Any] = []
    real = fp.fpt.page_text_notes

    def see(fig: Any, *a: Any, **k: Any) -> list[str]:
        figs.append(fig)
        return real(fig, *a, **k)

    monkeypatch.setattr(fp.fpt, "page_text_notes", see)
    panels = _grid([None, long, long], 1, 3)
    with collect_figure_warnings() as got:
        fp.render_figure_page(panels, rows=1, cols=1, width_in=3.5, height_in=2.5)
    said = "Panels (b), (c): the panel titles were shortened, there was no room."
    assert [n for n in got if "panel title" in n] == [said]
    _, b, c = figs[0].qz_panel_titles
    assert b.cut and all("…" not in t for t in b.lines[:-1])

    figs[0].qz_panel_titles = [None, b, c]  # and one of the page left off
    first = _grid([LONG, long, long], 1, 3)
    line = f"Panel (a): the panel title was left off, there was no room. {said}"
    assert line in real(figs[0], first, "(a)")
