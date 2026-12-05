"""The ink of the text on a page's own background colour (export) against the screen's cases."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc import figure_page as fp
from quantized.calc.figure_page_ink import page_ink, page_ink_rc

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "page_ink.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("c", F["cases"], ids=lambda c: str(c["background"]))
def test_the_ink_is_the_wire_case(c: dict[str, Any]) -> None:
    assert page_ink(c["background"]) == c["ink"]


def test_no_page_colour_changes_nothing() -> None:
    assert page_ink_rc(None) == {}
    assert page_ink_rc("#13131a")["xtick.labelcolor"] == "#ffffff"
    assert page_ink_rc("#ffffff")["axes.labelcolor"] == "#000000"


def _texts(background: str | None, labels: list[dict[str, Any]] | None = None) -> dict[str, str]:
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    from quantized.calc import figure_page_ink as ink
    from quantized.calc.figure_page_labels import draw_page_labels

    fig, ax = plt.subplots()
    draw_page_labels(fig, ax, [0.1, 0.1, 0.5, 0.5], labels or [])
    ink.ink_page_labels(fig, background)
    return {t.get_text(): t.get_color() for t in fig.texts}


def test_a_page_label_without_a_colour_takes_the_ink_and_one_with_a_colour_keeps_it() -> None:
    labels = [
        {"text": "(a)", "u": 0.0, "v": 0.0},
        {"text": "(b)", "u": 0.5, "v": 0.0, "color": "#ff0000"},
    ]
    dark_page = _texts("#13131a", labels)
    assert dark_page["(a)"] == "#ffffff"
    assert dark_page["(b)"] == "#ff0000"
    assert _texts("#ffffff", labels)["(a)"] == "#000000"
    assert _texts(None, labels)["(a)"] != "#ffffff"


def _render(background: str | None) -> np.ndarray:
    import io

    from PIL import Image

    x = np.linspace(0.0, 1.0, 9)
    panel = fp.PagePanel(
        x=x, series=[("y", x * x)], row=0, col=0, x_label="Field (T)", y_label="Moment (emu)"
    )
    png = fp.render_figure_page(
        [panel],
        rows=1,
        cols=1,
        fmt="png",
        dpi=100,
        width_in=4.0,
        height_in=3.0,
        background=background,
    )
    return np.asarray(Image.open(io.BytesIO(png)).convert("L"))


def test_the_text_outside_the_axes_reads_on_a_dark_and_on_a_light_page() -> None:
    dark = _render("#13131a")
    # a dark page: the left margin band holds light text pixels (the axes keep a light face)
    assert dark[:, :30].max() > 200
    light = _render("#f4f4f8")
    assert light[:, :30].min() < 80
