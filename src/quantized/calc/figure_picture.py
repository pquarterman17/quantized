"""A true-colour picture (``io/image_picture``) as a publication figure.

The screen paints the same picture (``frontend/src/components/Stage/PictureStage.tsx``); the two
agree
on everything that is a rule rather than a resampling, pinned by
``tests/fixtures/wire/picture_view.json``:

* **upright**: the stored PNG's top row is the top of the frame (``origin="upper"``); the limits
  say what
  value sits at the left, right, bottom and top EDGE, so reversing a limit reverses the numbers on
  the axis
  and never turns the picture over;
* **frame**: the axes box has the picture's own pixel aspect (``shownHeight / shownWidth``),
  whatever the
  limits are, so a calibration in nm per pixel that differs in X and Y never squeezes the picture's
  pixels;
* **ticks**: ``nice_ticks`` (1, 2, 5 times a power of ten, about six across the span) with
  ``tick_text``
  labels, set explicitly rather than left to matplotlib's own locator;
* **colour**: the stored 8-bit RGB values, no colour map and no luminance.

The scale bar is the 2-D map's (``calc.figure_map_scalebar``), in X data units; the notes are the
map's
boxed labels in data coordinates.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_map3d_ext_render import figure_rc
from quantized.calc.figure_map_marks import draw_marks
from quantized.calc.figure_map_scalebar import check_scale_bar, draw_scale_bar
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_styles import figure_style
from quantized.io.image_picture import decode_picture_png

__all__ = ["nice_ticks", "render_picture_figure", "tick_text"]

_FORMATS = ("pdf", "svg", "png", "tiff")
_STEPS = (1.0, 2.0, 5.0, 10.0)
_MAX_TEXTS = 200


def _step(span: float, target: int) -> float:
    raw = span / max(target, 1)
    mag = 10.0 ** math.floor(math.log10(raw))
    return next(s * mag for s in _STEPS if s * mag >= raw * (1 - 1e-12))


def nice_ticks(lo: float, hi: float, target: int = 6) -> list[float]:
    """Round tick values inside ``[min(lo, hi), max(lo, hi)]``, ascending. ``[]`` for a span that
    is not a
    positive finite number. The canvas has the same function (``lib/pictureTicks.ts``)."""
    a, b = min(lo, hi), max(lo, hi)
    span = b - a
    if not (math.isfinite(a) and math.isfinite(b) and span > 0):
        return []
    step = _step(span, target)
    first = math.ceil(a / step - 1e-9)
    last = math.floor(b / step + 1e-9)
    return [float(f"{k * step:.12g}") + 0.0 for k in range(first, last + 1)]


def tick_text(values: Sequence[float]) -> list[str]:
    """The labels of ``values`` (``nice_ticks`` output): fixed decimals from the spacing, no
    ``-0``."""
    if len(values) < 2:
        return [f"{v:g}" for v in values]
    step = abs(values[1] - values[0])
    decimals = max(0, -math.floor(math.log10(step) + 1e-9))
    return [_plain(v, decimals) for v in values]


def _plain(v: float, decimals: int) -> str:
    text = f"{v:.{decimals}f}"
    return text[1:] if text.startswith("-") and float(text) == 0 else text


def _pair(
    name: str, v: Sequence[float] | None, default: tuple[float, float]
) -> tuple[float, float]:
    if v is None:
        return default
    if len(v) != 2 or not all(math.isfinite(float(n)) for n in v):
        raise ValueError(f"{name} must be two finite numbers")
    if float(v[0]) == float(v[1]):
        raise ValueError(f"{name}: the two limits are equal")
    return float(v[0]), float(v[1])


def render_picture_figure(
    png: str,
    *,
    x: Sequence[float] | None = None,
    y: Sequence[float] | None = None,
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    fmt: str = "pdf",
    style: str = "default",
    dpi: int | None = None,
    width_in: float | None = None,
    height_in: float | None = None,
    scale_bar: Mapping[str, Any] | None = None,
    labels: Sequence[Mapping[str, Any]] | None = None,
) -> bytes:
    """The stored picture ``png`` (base64, from untrusted text) as a figure in ``fmt``."""
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    check_scale_bar(scale_bar)
    if labels is not None and len(labels) > _MAX_TEXTS:
        raise ValueError(f"at most {_MAX_TEXTS} notes")
    arr = decode_picture_png(png)
    h, w = arr.shape[:2]
    x0, x1 = _pair("x", x, (0.0, float(w)))
    y0, y1 = _pair("y", y, (0.0, float(h)))
    st = figure_style(style)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)
    with render_scope(figure_rc(st)):
        fig = new_figure(figsize=(width_in or st.fig_width_in, height_in or st.fig_height_in))
        ax = fig.subplots()
        ax.imshow(
            arr, extent=(x0, x1, y0, y1), origin="upper", aspect="auto", interpolation="antialiased"
        )
        ax.set_xlim(x0, x1)
        ax.set_ylim(y0, y1)
        ax.set_box_aspect(h / w)
        xt, yt = nice_ticks(x0, x1), nice_ticks(y0, y1)
        ax.set_xticks(xt, labels=tick_text(xt))
        ax.set_yticks(yt, labels=tick_text(yt))
        draw_marks(ax, [], labels or [], st.font_size)
        if title:
            ax.set_title(safe_mathtext_label(title))
        if x_label:
            ax.set_xlabel(safe_mathtext_label(x_label))
        if y_label:
            ax.set_ylabel(safe_mathtext_label(y_label))
        fig.tight_layout()
        draw_scale_bar(ax, scale_bar, font_size=st.font_size * 0.7)
        return savefig_bytes(fig, fmt, dpi=resolved_dpi)
