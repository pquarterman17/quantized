"""Legends above the frame on grid and free pages, broken axes and polar plots, measured on the
figure as it is saved and compared with the same figure with the legend inside."""

from __future__ import annotations

from typing import Any

import pytest

pytest.importorskip("matplotlib")

from matplotlib.figure import Figure  # noqa: E402

from quantized.calc.figure import render_figure  # noqa: E402
from quantized.calc.figure_page import PagePanel, render_figure_page  # noqa: E402
from quantized.calc.figure_polar import render_polar_figure  # noqa: E402

X = [0.0, 1.0, 2.0, 3.0, 4.0]
SHORT = ["Nuclear profile", "Total SLD"]
LONG = ["Nuclear profile", "Magnetization parallel", "Magnetization perpendicular", "Total SLD"]


def _series(names: list[str], amp: float = 1.0) -> list[tuple[str, list[float]]]:
    return [(n, [amp * (k + 1 + 0.4 * v) for v in X]) for k, n in enumerate(names)]


def _ov(columns: int, above: bool, align: float = 0.0) -> dict[str, Any]:
    anchor = [align, -1] if above else [0.02, 0.02]
    return {"legend": {"show": True, "loc": "axes", "anchor": anchor},
            "text_fonts": {"legend": {"columns": columns, "by_row": True}}}


def _measure(monkeypatch: pytest.MonkeyPatch, render: Any) -> dict[str, Any]:
    """Legends, their frames (a broken axis: the row), page letters and y labels, as saved."""
    seen: dict[str, Any] = {}
    save = Figure.savefig

    def spy(fig: Any, *args: Any, **kwargs: Any) -> Any:
        fig.canvas.draw()
        legends, frames = [], []
        for ax in fig.axes:
            legend = ax.get_legend()
            if legend is None:
                continue
            row = getattr(legend, "_qz_row", None) or [ax]
            boxes = [a.get_window_extent() for a in row]
            legends.append(legend.get_window_extent())
            frames.append((min(b.x0 for b in boxes), boxes[-1].y0,
                           max(b.x1 for b in boxes), boxes[-1].y1))
        seen.update(
            page=fig.bbox.size, legends=legends, frames=frames,
            letters=[t.get_window_extent() for a in fig.axes
                     for t in (a.title, a._left_title, *a.texts) if t.get_text().startswith("(")],
            angles=[t.get_window_extent() for a in fig.axes if a.name == "polar"
                    for t in a.get_xticklabels() if t.get_text()],
            radial=[a.yaxis.label.get_window_extent() for a in fig.axes
                    if a.name == "polar" and a.get_ylabel()],
        )
        return save(fig, *args, **kwargs)

    monkeypatch.setattr(Figure, "savefig", spy)
    render()
    return dict(seen)


def _page(monkeypatch: pytest.MonkeyPatch, rows: int, cols: int, size: tuple[float, float],
          names: list[str], columns: int, above: bool, *, title: str = "", amp: float = 1.0,
          align: float = 0.0) -> dict[str, Any]:
    panels = [PagePanel(x=X, series=_series(names, amp), row=r, col=c, title=title,
                        x_label="Depth", y_label="Density", overrides=_ov(columns, above, align))
              for r in range(rows) for c in range(cols)]
    return _measure(monkeypatch, lambda: render_figure_page(
        panels, rows=rows, cols=cols, fmt="png", width_in=size[0], height_in=size[1], dpi=100))


def _assert_clean(got: dict[str, Any]) -> None:
    width, height = got["page"]
    for k, box in enumerate(got["legends"]):
        assert box.x0 >= -1 and box.y0 >= -1 and box.x1 <= width + 1 and box.y1 <= height + 1
        assert not any(box.overlaps(o) for o in got["legends"][k + 1:]), "legend on legend"
        assert not any(box.overlaps(t) for t in got["letters"]), "legend on a page letter"
    for letter in got["letters"]:
        assert letter.x0 >= -1 and letter.x1 <= width + 1 and letter.y1 <= height + 1


def _above(got: dict[str, Any]) -> list[bool]:
    return [box.y0 >= frame[3] - 1.5
            for box, frame in zip(got["legends"], got["frames"], strict=True)]


def _kept(got: dict[str, Any], ref: dict[str, Any]) -> tuple[float, float]:
    """The least share of the inside version's frame width and height."""
    pairs = list(zip(got["frames"], ref["frames"], strict=True))
    return (min((g[2] - g[0]) / (r[2] - r[0]) for g, r in pairs),
            min((g[3] - g[1]) / (r[3] - r[1]) for g, r in pairs))


@pytest.mark.parametrize("rows,cols,size", [(1, 2, (7.0, 6.0)), (2, 2, (7.0, 4.5))])
def test_a_grid_panel_keeps_its_size_under_a_legend_above(
    monkeypatch: pytest.MonkeyPatch, rows: int, cols: int, size: tuple[float, float]
) -> None:
    got = _page(monkeypatch, rows, cols, size, LONG, 2, True)
    ref = _page(monkeypatch, rows, cols, size, LONG, 2, False)
    wide, high = _kept(got, ref)
    assert wide >= 0.9 and high >= 0.6
    _assert_clean(got)


@pytest.mark.parametrize("title,amp", [("", 1e5), ("Panel title", 1.0), ("Panel title", 1e5)])
@pytest.mark.parametrize("rows,cols", [(1, 1), (2, 2)])
def test_a_title_or_a_factor_does_not_force_a_grid_legend_inside(
    monkeypatch: pytest.MonkeyPatch, rows: int, cols: int, title: str, amp: float
) -> None:
    got = _page(monkeypatch, rows, cols, (10.0, 7.0), SHORT, 2, True, title=title, amp=amp)
    assert all(_above(got))
    _assert_clean(got)


@pytest.mark.parametrize("rows,size,align", [(2, (3.4, 4.0), 0.5), (2, (10.0, 7.0), 0.0)])
def test_grid_page_letters_stay_on_the_page_and_off_legends(
    monkeypatch: pytest.MonkeyPatch, rows: int, size: tuple[float, float], align: float
) -> None:
    names = [f"A rather long sample name {k} at 300 K" for k in range(2 if size[0] > 5 else 4)]
    got = _page(monkeypatch, rows, 1 if size[0] < 5 else 2, size, names, 2, True,
                title="Panel title", amp=1e5, align=align)
    assert len(got["letters"]) >= rows
    _assert_clean(got)


def test_side_by_side_free_panels_keep_their_legends_apart(monkeypatch: pytest.MonkeyPatch) -> None:
    names = [f"Co/Pt multilayer {k} K" for k in (1, 2, 3)]
    panels = [PagePanel(x=X, series=_series(names), row=0, col=c, overrides=_ov(3, True),
                        page_rect=(0.08 + 0.48 * c, 0.2, 0.42, 0.65)) for c in (0, 1)]
    got = _measure(monkeypatch, lambda: render_figure_page(
        panels, rows=1, cols=2, fmt="png", width_in=7, height_in=4, dpi=100))
    _assert_clean(got)


@pytest.mark.parametrize("title,columns", [("Panel title", 2), ("", 1), ("Panel title", 1)])
def test_a_broken_axis_legend_stands_over_the_whole_row(
    monkeypatch: pytest.MonkeyPatch, title: str, columns: int
) -> None:
    def draw(above: bool) -> dict[str, Any]:
        over = {**_ov(columns, above), "x_breaks": [[1.4, 2.6]]}
        return _measure(monkeypatch, lambda: render_figure(
            X, _series(LONG), fmt="png", dpi=100, width_in=7, height_in=4.5, title=title,
            overrides=over))

    got, ref = draw(True), draw(False)
    box, frame = got["legends"][0], got["frames"][0]
    assert _above(got) == [True]
    assert abs(box.x0 - frame[0]) < 0.03 * (frame[2] - frame[0])  # the row's left, not a segment's
    assert box.x1 <= frame[2] + 1
    assert _kept(got, ref)[1] >= 0.6
    _assert_clean(got)


@pytest.mark.parametrize("names,columns,height", [
    (LONG, 1, 2.6), ([*LONG, "Absorption"], 2, 3.0), (LONG[:3], 1, 2.6)])
def test_a_small_plot_keeps_sixty_percent_of_its_height(
    monkeypatch: pytest.MonkeyPatch, names: list[str], columns: int, height: float
) -> None:
    def draw(above: bool) -> dict[str, Any]:
        return _measure(monkeypatch, lambda: render_figure(
            X, _series(names, 1e5), fmt="png", dpi=100, width_in=3.4, height_in=height, style="aps",
            title="Panel title", x_label="Depth", y_label="Density",
            overrides=_ov(columns, above)))

    got, ref = draw(True), draw(False)
    assert _kept(got, ref)[1] >= 0.6
    _assert_clean(got)


@pytest.mark.parametrize("size", [(6.0, 4.0), (7.0, 4.5), (3.4, 3.0)])
def test_a_polar_radial_title_is_clear_of_the_angle_labels(
    monkeypatch: pytest.MonkeyPatch, size: tuple[float, float]
) -> None:
    got = _measure(monkeypatch, lambda: render_polar_figure(
        [0.0, 90.0, 180.0, 270.0, 360.0], [("a", [1.0, 2.0, 3.0, 2.0, 1.0])],
        r_label="mRNA expression", fmt="png", width_in=size[0], height_in=size[1], dpi=100))
    title = got["radial"][0]
    assert title.x0 >= 0 and not any(title.overlaps(a) for a in got["angles"])


def _polar(monkeypatch: pytest.MonkeyPatch, names: list[str], size: tuple[float, float],
           above: bool) -> dict[str, Any]:
    series = [(n, [1.0 + k, 2.0 + k, 3.0 + k, 2.0 + k, 1.0 + k]) for k, n in enumerate(names)]
    ov = _ov(1, above)
    return _measure(monkeypatch, lambda: render_polar_figure(
        [0.0, 90.0, 180.0, 270.0, 360.0], series, fmt="png", width_in=size[0], height_in=size[1],
        dpi=100, legend=ov["legend"], text_fonts=ov["text_fonts"]))


@pytest.mark.parametrize("names,size", [(SHORT, (7.0, 4.5)), (LONG, (7.0, 6.0))])
def test_a_polar_legend_stands_above_a_circle_that_keeps_its_size(
    monkeypatch: pytest.MonkeyPatch, names: list[str], size: tuple[float, float]
) -> None:
    got, ref = _polar(monkeypatch, names, size, True), _polar(monkeypatch, names, size, False)
    assert _above(got) == [True]
    assert _kept(got, ref)[1] >= 0.6


@pytest.mark.parametrize("size", [(7.0, 4.5), (6.0, 4.0)])
def test_a_polar_legend_with_no_room_above_is_off_the_angle_labels(
    monkeypatch: pytest.MonkeyPatch, size: tuple[float, float]
) -> None:
    names = [f"A long curve name number {k}" for k in range(9)]
    got = _polar(monkeypatch, names, size, True)
    assert _above(got) == [False]
    assert not any(got["legends"][0].overlaps(a) for a in got["angles"])
