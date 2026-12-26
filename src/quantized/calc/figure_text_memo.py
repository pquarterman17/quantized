"""Lay a text out once per wording, face and size, not at every measurement.

matplotlib works out the box of a text (``Text._get_layout``) each time the text is drawn or
measured: it looks the font up, reads three of its tables and shapes the letters. A page that is
fitted is measured many times, and most of its texts have not changed in between: a third of the
time of a crowded page went there (2026-12-26: 45,000 layouts for 16 panels, some 1,000 of them
different).

:func:`memoize_text_layouts` keeps the answers while a figure is rendered, keyed by EVERYTHING the
layout reads: the text, its font, dpi, alignment, angle and line spacing, and the font settings of
the render. The renderer is part of it too, as it is for matplotlib's own memory of text widths:
that memory outlives the render, so whoever measures the finished figure still gets the widths it
was drawn with. Where the text stands is no part of a layout, so a text that has only moved is not
laid out again. The result is exactly matplotlib's; only an identical repeat is skipped. A text
that wraps to its figure, or one written by TeX or for a vector file, is laid out as always.

Pure layer: no fastapi/pydantic.
"""

from __future__ import annotations

import functools
import weakref
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import matplotlib
from matplotlib.backends.backend_agg import RendererAgg
from matplotlib.text import Text

__all__ = ["memoize_text_layouts"]

# a private name of matplotlib 3.11, read by string: a release that renames it ends the memo, not
# the render
_METHOD = "_get_layout"
_MARK = "_qz_layout_memo"
_MOST = 20_000  # layouts held; then the memory starts again
_SETTINGS = ("font.", "mathtext.", "text.")  # the rc families a layout depends on

_held: dict[tuple[Any, ...], Any] = {}


def _settings() -> int:
    rc = matplotlib.rcParams
    return hash(tuple(repr(rc[k]) for k in sorted(rc) if k.startswith(_SETTINGS)))


class _Scope:
    settings = 0


def _memoized(original: Callable[[Text, Any], Any]) -> Callable[[Text, Any], Any]:
    @functools.wraps(original)
    def get_layout(self: Any, renderer: Any) -> Any:
        if not isinstance(renderer, RendererAgg) or self.get_wrap() or self.get_usetex():
            return original(self, renderer)
        key = (
            self.get_text(),
            hash(self.get_fontproperties()),
            self.get_figure(root=True).dpi,
            weakref.ref(renderer),
            self._horizontalalignment,
            self._verticalalignment,
            self._multialignment,
            self._linespacing,
            self.get_rotation(),
            self.get_rotation_mode(),
            self.get_parse_math(),
            _Scope.settings,
        )
        found = _held.get(key)
        if found is None:
            if len(_held) >= _MOST:
                _held.clear()
            found = _held[key] = original(self, renderer)
        return found

    setattr(get_layout, _MARK, True)
    return get_layout


@contextmanager
def memoize_text_layouts() -> Iterator[None]:
    """Install the memo on ``Text`` for the duration of the block.

    Called from ``figure_render.render_scope`` with ``RENDER_LOCK`` held and the settings of the
    render applied. A nested scope finds the memo installed; it only marks its own settings."""
    current = getattr(Text, _METHOD, None)
    if current is None:
        yield
        return
    before, _Scope.settings = _Scope.settings, _settings()
    installed = getattr(current, _MARK, False)
    if not installed:
        setattr(Text, _METHOD, _memoized(current))
    try:
        yield
    finally:
        _Scope.settings = before
        if not installed:
            setattr(Text, _METHOD, current)
            _held.clear()  # its renderers are done
