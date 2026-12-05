"""Origin's asterisk symbol (the app's ``star``) exports as the canvas draws it: four open
segments, never matplotlib's filled five-point star (that one is Origin's ``fivestar`` kind).
Every export path that turns a glyph name into a matplotlib marker reads ``MARKER_CODES``."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from quantized.calc.figure import _plot_kwargs  # noqa: E402
from quantized.calc.figure_colorscatter import MARKER_CODES, draw_color_scatter  # noqa: E402
from quantized.calc.figure_styles import figure_style  # noqa: E402
from quantized.calc.figure_symbol_kinds import asterisk_path  # noqa: E402

X = np.array([1.0, 2.0, 3.0])


def test_every_glyph_lookup_of_star_is_the_one_asterisk_path() -> None:
    assert MARKER_CODES["star"] is asterisk_path()
    assert MARKER_CODES.get("star") is asterisk_path()
    assert "star" in MARKER_CODES and MARKER_CODES.get("nope", "o") == "o"
    assert MARKER_CODES["square"] == "s"
    kw = _plot_kwargs(1.0, 5.0, {"marker": True, "marker_shape": "star"})
    assert kw["marker"] is asterisk_path()


def test_a_colour_scatter_of_stars_draws_open_segments() -> None:
    fig, ax = plt.subplots()
    spec = {"color_by": [0.0, 5.0, 10.0], "marker": True, "marker_shape": "star"}
    sc = draw_color_scatter(fig, ax, X, X, "s", spec, figure_style("default"))
    fig.canvas.draw()
    (path,) = sc.get_paths()
    assert len(path.vertices) == 8 and 79 not in path.codes.tolist()  # 4 segments, no CLOSEPOLY
    plt.close(fig)
