"""A non-plot block on a figure page: a labelled picture snapshot or a values table.

A page panel is normally an XY figure (``draw_series_axes``) or a statistics plot. The mixed-content
publication page (``docs/mixed_content_page.md``) adds two blocks whose CONTENT arrives in the
request, never looked up server-side, because they are SNAPSHOTS and say so:

``picture``
    ``{"kind": "picture", "png": <base64 PNG>, "caption": str}``: a map window's own 300-DPI render
    (``/api/export/map-figure``) drawn upright in the panel's cell, aspect kept, anchored at the
    cell's top so its edge lines up with the plots beside it. The caption (the snapshot label with
    its time and revision) is the axes' X label, so the page's layout reserves room for it and it
    can never overlap the picture or the next row.
``table``
    ``{"kind": "table", "rows": [[str, ...], ...], "header": bool, "caption": str}``: the cells as
    TEXT (the table layer's own model, ``frontend/src/lib/graphLayers.ts``), so the screen and the
    export print the same strings. It is drawn as vector text with rules (header and bottom), left
    aligned, and fitted at DRAW time to the axes it actually got: the font shrinks (never below
    ``_MIN_PT``) until the widest row fits the width and all rows fit the height, so the table is
    never cut off at the panel edge or run over its caption.

Both are bounded here (``check_block``), before anything is decoded or drawn. Pure layer: no fastapi
or pydantic imports.
"""

from __future__ import annotations

import base64
import binascii
import functools
import io
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_styles import FigureStyle
from quantized.heavy_import import heavy_imports

__all__ = ["BLOCK_KINDS", "check_block", "draw_block"]

BLOCK_KINDS = ("picture", "table")
_MAX_PNG_BYTES = 12 * 1024 * 1024
_MAX_PIXELS = 50_000_000
_MAX_ROWS = 60
_MAX_COLS = 12
_MAX_CELL = 120
_MAX_CAPTION = 300
_MIN_PT = 4.5  # a table is never drawn smaller than this
_PAD_PT = 3.0  # horizontal room either side of a cell's text
_ROW_EM = 1.55  # row height as a multiple of the font size


def check_block(block: Mapping[str, Any]) -> None:
    """Raise ``ValueError`` on a malformed block (the request's whole contract for one)."""
    kind = block.get("kind")
    if kind not in BLOCK_KINDS:
        raise ValueError(f"a page block is one of {BLOCK_KINDS}")
    if len(str(block.get("caption", ""))) > _MAX_CAPTION:
        raise ValueError(f"a block caption is at most {_MAX_CAPTION} characters")
    if kind == "picture":
        text = block.get("png")
        if not isinstance(text, str) or not text:
            raise ValueError("a picture block needs its PNG")
        if len(text) > _MAX_PNG_BYTES * 4 // 3 + 8:
            raise ValueError(f"a picture block is larger than {_MAX_PNG_BYTES // (1024 * 1024)} MB")
        return
    rows = block.get("rows")
    if not isinstance(rows, Sequence) or isinstance(rows, str) or not rows or len(rows) > _MAX_ROWS:
        raise ValueError(f"a table block has 1 to {_MAX_ROWS} rows")
    for row in rows:
        if not isinstance(row, Sequence) or isinstance(row, str) or not 1 <= len(row) <= _MAX_COLS:
            raise ValueError(f"a table row has 1 to {_MAX_COLS} cells")
        if any(not isinstance(c, str) or len(c) > _MAX_CELL for c in row):
            raise ValueError(f"a table cell is text of at most {_MAX_CELL} characters")


def _picture(text: str) -> Any:
    """The picture as an RGB array: size checked from the PNG header before any pixel is decoded,
    transparency flattened onto white (a map's own background is opaque white already)."""
    try:
        raw = base64.b64decode(text, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("the picture block is not valid base64") from exc
    if len(raw) > _MAX_PNG_BYTES or not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("the picture block is not a PNG of at most 12 MB")
    with heavy_imports("PIL", "PIL.Image"):
        from PIL import Image, UnidentifiedImageError
    try:
        im: Any = Image.open(io.BytesIO(raw))
        w, h = im.size
        if w * h > _MAX_PIXELS:
            im.close()
            raise ValueError(
                f"a picture block is at most {_MAX_PIXELS:,} pixels; this one is {w} x {h}"
            )
        if im.mode in ("RGBA", "LA", "P"):
            rgba = im.convert("RGBA")
            ground = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
            im = Image.alpha_composite(ground, rgba)
        arr = np.asarray(im.convert("RGB"), dtype=np.uint8)
        im.close()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError) as exc:
        raise ValueError(f"the picture block is not a readable PNG ({type(exc).__name__})") from exc
    return arr


def _frameless(ax: Any, caption: str, st: FigureStyle) -> None:
    """No ticks, no frame; the caption under the cell as its X label (the layout keeps its room)."""
    ax.set_xticks([])
    ax.set_yticks([])
    for side in ax.spines.values():
        side.set_visible(False)
    if caption:
        ax.set_xlabel(
            safe_mathtext_label(caption),
            fontsize=max(st.font_size * 0.8, _MIN_PT),
            color="#444444",
            labelpad=3,
        )


def draw_block(fig: Any, ax: Any, block: Mapping[str, Any], title: str, st: FigureStyle) -> None:
    """Draw ``block`` into ``ax`` (see the module doc). ``title`` is the panel's own title."""
    check_block(block)
    caption = str(block.get("caption", ""))
    if block["kind"] == "picture":
        arr = _picture(block["png"])
        ax.imshow(arr, origin="upper", aspect="equal", interpolation="antialiased")
        ax.set_anchor("N")  # its top edge lines up with the plots beside it
        _frameless(ax, caption, st)
    else:
        _frameless(ax, "", st)  # the table prints its own caption, under its last rule
        ax.add_artist(
            _fitted_table_cls()(ax, block["rows"], bool(block.get("header", True)), st, caption)
        )
    if title:
        ax.set_title(safe_mathtext_label(title), fontsize=st.title_font_size)


@functools.cache
def _fitted_table_cls() -> Any:
    """The table artist's class, built on first use: it subclasses matplotlib's ``Artist``, a
    heavy import that must go through ``heavy_imports`` (BUG-032), never at module import."""
    with heavy_imports("matplotlib.artist"):
        from matplotlib.artist import Artist

    class _FittedTable(Artist):
        """A values table drawn as text and rules, sized to the axes at draw time. Deliberately
        not a ``matplotlib.table.Table``: that one fills a box whatever its text needs, so a
        narrow cell lets its text run over the neighbour. This artist measures first and shrinks
        the font to fit."""

        def __init__(
            self,
            ax: Any,
            rows: Sequence[Sequence[str]],
            header: bool,
            st: FigureStyle,
            caption: str = "",
        ) -> None:
            super().__init__()
            self._caption = [safe_mathtext_label(t) for t in caption.split("\n") if t]
            self._rows = [[safe_mathtext_label(str(c)) for c in r] for r in rows]
            self._header = header and len(rows) > 1
            self._pt = float(st.font_size)
            self.axes = ax
            self._ax = ax
            self.set_figure(ax.figure)
            self.set_zorder(3)

        def get_window_extent(self, renderer: Any = None) -> Any:
            return self._ax.get_window_extent(renderer)

        def draw(self, renderer: Any) -> None:
            with heavy_imports(
                "matplotlib.font_manager",
                "matplotlib.path",
                "matplotlib.text",
                "matplotlib.transforms",
            ):
                from matplotlib.font_manager import FontProperties
                from matplotlib.path import Path
                from matplotlib.text import Text
                from matplotlib.transforms import IdentityTransform

            bb = self._ax.get_window_extent(renderer)
            ppp = renderer.points_to_pixels(1.0)
            ncol = max(len(r) for r in self._rows)
            pt = self._pt
            while True:
                fp, fb = FontProperties(size=pt), FontProperties(size=pt, weight="bold")
                cols = [
                    max(
                        renderer.get_text_width_height_descent(
                            r[c], fb if self._header and i == 0 else fp, False
                        )[0]
                        if c < len(r) and r[c]
                        else 0.0
                        for i, r in enumerate(self._rows)
                    )
                    + 2 * _PAD_PT * ppp
                    for c in range(ncol)
                ]
                row_h = pt * _ROW_EM * ppp
                cap_pt = max(pt * 0.8, _MIN_PT)
                cap_fp = FontProperties(size=cap_pt)
                cap_w = max(
                    (
                        renderer.get_text_width_height_descent(t, cap_fp, False)[0]
                        for t in self._caption
                    ),
                    default=0.0,
                )
                cap_h = (len(self._caption) * 1.25 + 0.6) * cap_pt * ppp if self._caption else 0.0
                need_h = row_h * len(self._rows) + cap_h
                if (
                    sum(cols) <= bb.width and cap_w <= bb.width and need_h <= bb.height
                ) or pt <= _MIN_PT:
                    break
                fit = min(bb.width / max(sum(cols), cap_w), bb.height / need_h)
                pt = max(_MIN_PT, min(pt - 0.25, pt * fit))
            x0, top = bb.x0, bb.y1
            width = sum(cols)

            def rule(y: float, lw: float) -> None:
                gc = renderer.new_gc()
                gc.set_foreground("#111111")
                gc.set_linewidth(lw)  # points: the renderer scales by its own dpi
                gc.set_capstyle("butt")
                renderer.draw_path(gc, Path([(x0, y), (x0 + width, y)]), IdentityTransform())
                gc.restore()

            rule(top, 0.9)
            y = top
            for i, r in enumerate(self._rows):
                bold = self._header and i == 0
                x = x0
                for c in range(ncol):
                    if c < len(r) and r[c]:
                        t = Text(
                            x + _PAD_PT * ppp,
                            y - row_h / 2,
                            r[c],
                            color="#111111",
                            va="center_baseline",
                            ha="left",
                            fontproperties=FontProperties(
                                size=pt, weight="bold" if bold else "normal"
                            ),
                        )
                        t.set_figure(self.figure)
                        t.set_transform(IdentityTransform())
                        t.draw(renderer)
                    x += cols[c]
                y -= row_h
                if bold:
                    rule(y, 0.6)
            rule(y, 0.9)
            y -= 0.6 * cap_pt * ppp
            for text in self._caption:
                y -= 1.25 * cap_pt * ppp
                t = Text(
                    x0,
                    y + 0.3 * cap_pt * ppp,
                    text,
                    color="#444444",
                    va="baseline",
                    ha="left",
                    fontproperties=cap_fp,
                )
                t.set_figure(self.figure)
                t.set_transform(IdentityTransform())
                t.draw(renderer)

    return _FittedTable
