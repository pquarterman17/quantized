"""Typed title breaks, third review: a page title never covers a panel letter, a title without a
typed break is fitted as before, and a narrow frame does not reduce a title to single letters."""

from __future__ import annotations

from typing import Any

import matplotlib.figure as mpl_figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.figure_title_typed import fewer_lines

DATA = {
    "time": list(range(10, 210, 10)),
    "values": [[i / 5, i / 30] for i in range(1, 21)],
    "labels": ["Resistance", "Voltage"],
    "units": ["ohm", "V"],
    "metadata": {},
}


def _saved(monkeypatch: pytest.MonkeyPatch, path: str, body: dict[str, Any]) -> list[Any]:
    """(title text, title box, letter box, letter size) of every axes of the figure as saved."""
    out: list[Any] = []
    save = mpl_figure.Figure.savefig

    def keep(self: Any, *a: Any, **k: Any) -> None:
        save(self, *a, **k)
        r = self.canvas.get_renderer()
        out[:] = [
            (
                ax.title.get_text(),
                ax.title.get_window_extent(r),
                ax._left_title.get_window_extent(r) if ax.name == "rectilinear" else None,
                float(ax._left_title.get_fontsize()) if ax.name == "rectilinear" else 0.0,
            )
            for ax in self.axes
        ]

    with monkeypatch.context() as patch:
        patch.setattr(mpl_figure.Figure, "savefig", keep)
        reply = TestClient(create_app()).post(path, json={"fmt": "png", "dpi": 100, **body})
    assert reply.status_code == 200
    return out


def _page(
    monkeypatch: pytest.MonkeyPatch,
    title: str,
    pt: int,
    grid: tuple[int, int],
    size: Any,
    letters: str = "outside",
) -> list[Any]:
    rows, cols = grid
    figure = {"dataset": DATA, "text_fonts": {"title": {"size": pt}}}
    panels = [
        {"figure": figure, "row": r, "col": c, "title": title}
        for r in range(rows)
        for c in range(cols)
    ]
    body = {"rows": rows, "cols": cols, "width_in": size[0], "height_in": size[1]}
    return _saved(
        monkeypatch, "/api/export/figure-page", {**body, "label_pos": letters, "panels": panels}
    )


WIDE = (
    "At mgo measured annealing field nb sample at\n"
    "K of after 300 upwards mgo sample nb at upwards measured nb\n"
    "Swept 300 field sample upwards nb field mgo"
)


def test_the_largest_size_that_fits_is_drawn_with_its_own_lift(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # every size of panel (a) touches the neighbour's title, so the fit falls back to one
    for text, box, letter, _size in _page(monkeypatch, WIDE, 14, (2, 2), (7, 5.25)):
        assert "Swept" in text
        assert not box.overlaps(letter)


def test_a_title_the_fit_breaks_itself_still_makes_its_letter_smaller(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    title = (
        "Film measured while on the after while film on on sample 300 of at at at swept mgo k "
        "resistance measured mgo mgo k mgo at the sample resistance nb"
    )
    got = _page(monkeypatch, title, 14, (2, 2), (3.5, 2.625), "ne")
    assert any("\n" in text for text, *_ in got)
    plain = _page(monkeypatch, "Short", 14, (2, 2), (3.5, 2.625), "ne")
    assert max(g[3] for g in got) < 0.8 * plain[0][3], [g[3] for g in got]


@pytest.mark.parametrize(
    "extra",
    [
        {"polar": {}, "text_fonts": {"title": {"size": 30}}},
        {
            "overrides": {"legend": {"show": True, "loc": "outside right"}},
            "text_fonts": {"title": {"size": 12}},
        },
    ],
)
def test_a_narrow_frame_keeps_the_words_of_the_title(
    monkeypatch: pytest.MonkeyPatch, extra: dict[str, Any]
) -> None:
    title = "Angular resistance\nsample B, Nb on MgO\nmeasured at 300 K"
    labels = ["Resistance of the patterned bridge", "Voltage across the reference"]
    body = {"dataset": {**DATA, "labels": labels}, "title": title, "width_in": 3.5}
    (text, box, *_), *_rest = _saved(
        monkeypatch, "/api/export/figure", {**body, "height_in": 2.625, **extra}
    )
    assert text.split() == title.split()
    assert box.x0 >= 0 and box.x1 <= 350


def test_a_letter_stays_clear_after_a_later_title_moved_the_frames(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    title = "Annealing\nAfter nb measured sample resistance of at sample annealing the 300 k"
    for _text, box, letter, _size in _page(monkeypatch, title, 18, (1, 2), (7, 3), "ne"):
        assert not box.overlaps(letter)


def test_axis_titles_of_a_page_are_fitted_after_its_tall_titles(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A long right-hand axis title beside a tall plot title stays on the page: it is fitted to
    the frame that title leaves, not to the one it found."""
    figure = {
        "dataset": DATA,
        "text_fonts": {"title": {"size": 14}},
        "y2_keys": [1],
        "y2_label": "A rather long secondary axis title of the voltage (V)",
    }
    title = "After the\nResistance 300 upwards mgo of\nwhile cooled while the annealing\n"
    title += "Field mgo nb\nThe nb film cooled on field\nmeasured resistance k k"
    tops: list[float] = []
    save = mpl_figure.Figure.savefig

    def keep(self: Any, *a: Any, **k: Any) -> None:
        save(self, *a, **k)
        r = self.canvas.get_renderer()
        tops[:] = [
            float(ax.yaxis.label.get_window_extent(r).y1 / self.bbox.height)
            for ax in self.axes
            if ax.yaxis.label.get_text().replace("\n", " ") == figure["y2_label"]
        ]

    panels = [
        {"figure": figure, "row": r, "col": 0, "title": t} for r, t in enumerate((title, "Second"))
    ]
    body = {"rows": 2, "cols": 1, "width_in": 3.5, "height_in": 5, "label_pos": "nw"}
    with monkeypatch.context() as patch:
        patch.setattr(mpl_figure.Figure, "savefig", keep)
        reply = TestClient(create_app()).post(
            "/api/export/figure-page", json={"fmt": "png", "dpi": 100, **body, "panels": panels}
        )
    assert reply.status_code == 200
    assert tops and max(tops) < 0.995


def test_a_title_that_touches_at_every_size_loses_its_last_lines() -> None:
    fig = mpl_figure.Figure()
    lab = fig.add_subplot().set_title("one\ntwo\nthree\nfour", fontsize=12)
    seen: list[tuple[str, float]] = []

    def clean(text: str, size: float) -> bool:
        seen.append((text, size))
        return text.count("\n") < 2

    fewer_lines(fig, lab, clean)
    assert seen[0] == ("one\ntwo\nthree\nfour", 6.0)
    assert seen[-1] == ("one\ntwo…", 6.0)


def test_axis_titles_still_fit_where_the_tall_titles_took_most_of_the_plot(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """On a small page 40 pt titles leave flat frames; the Y titles are still made to fit them."""
    boxes: list[Any] = []
    save = mpl_figure.Figure.savefig

    def keep(self: Any, *a: Any, **k: Any) -> None:
        save(self, *a, **k)
        r = self.canvas.get_renderer()
        boxes[:] = [ax.yaxis.label.get_window_extent(r) for ax in self.axes]

    figure = {"dataset": DATA, "text_fonts": {"title": {"size": 40}}}
    titles = ["Cooled at slowly\nFilm\nNb while", "Sample field cooled\nSample\nFilm film upwards"]
    panels = [
        {"figure": figure, "row": i // 2, "col": i % 2, "title": titles[i % 2]} for i in range(4)
    ]
    body = {"rows": 2, "cols": 2, "width_in": 3.5, "height_in": 2.625, "label_pos": "outside"}
    with monkeypatch.context() as patch:
        patch.setattr(mpl_figure.Figure, "savefig", keep)
        reply = TestClient(create_app()).post(
            "/api/export/figure-page", json={"fmt": "png", "dpi": 100, **body, "panels": panels}
        )
    assert reply.status_code == 200
    upper, lower = boxes[0], boxes[2]
    assert upper.y1 <= 263 and lower.y0 >= 0
    assert not upper.overlaps(lower)
