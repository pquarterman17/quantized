"""The text of a ``.opju`` page's title objects written by Origin 2026b (F-141, F-149).

The objects of a file written by Origin 2026b keep their text in a frame the routed
text scan (``opju_figure_text``) does not know, so such a page imported with no
``x_title`` / ``y_title`` / ``plot_title``. This module reads those frames for the
page kinds whose callers have proof (``opju_cdf_titles``, ``opju_stat_titles``).

**The frame.** After an object's name header (``XB`` bottom axis title, ``YL``
left axis title, ``_PTITLE`` plot title) the text is ``86 01 80 85 <tlen>
<text> 00`` (axis titles) or ``86 01 06 82 03 80 <2 bytes> <tlen> <text> 00``
(the plot title; its flag byte is ``06`` on the Pareto and ``26`` on the normal Q-Q
page, F-200), ``tlen`` counting the text and its NUL exactly. Both are read
strictly (exact length, NUL, printable ASCII), within a short window after the
header and before the next one; anything else is no title.

The FIRST object of each name in a page is read: on a multi-layer page that is
layer 1's (specimen ``marginal``: layer 1's ``XB`` precedes the strips').

Pure library: bytes in, strings out.
"""

from __future__ import annotations

import re

from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_figure_text import _object_headers

__all__ = ["page_span", "page_title_texts"]

_BUCKET = {"XB": "x_title", "YL": "y_title", "_PTITLE": "plot_title"}
_WINDOW = 400  # bytes after a header searched for its text
# axis title frame, plot title frame (module docstring); group 1 = tlen
_FRAMES = re.compile(rb"\x86\x01(?:\x80\x85|[\x06\x26]\x82\x03\x80..)([\x02-\x7f])", re.DOTALL)


def _text_after(b: bytes, start: int, stop: int) -> str:
    """The strict framed text between ``start`` and ``stop``, ``""`` if none."""
    for m in _FRAMES.finditer(b, start, min(stop, start + _WINDOW)):
        tlen = m.group(1)[0]
        raw = b[m.end() : m.end() + tlen - 1]
        if len(raw) == tlen - 1 and b[m.end() + tlen - 1 : m.end() + tlen] == b"\x00":
            if raw and all(0x20 <= c < 0x7F for c in raw):
                return raw.decode("ascii").strip()
    return ""


def page_span(b: bytes, name: str) -> tuple[int, int] | None:
    """``(start, end)`` of page ``name`` in ``b``, or ``None``."""
    pages = opju_pages(b)
    return next(
        (
            (off, pages[i + 1][0] if i + 1 < len(pages) else len(b))
            for i, (off, page) in enumerate(pages)
            if page == name
        ),
        None,
    )


def page_title_texts(b: bytes, span: tuple[int, int]) -> dict[str, str]:
    """``x_title`` / ``y_title`` / ``plot_title`` raw texts of the page (module docstring)."""
    headers = _object_headers(b, *span)
    found: dict[str, str] = {}
    for i, (pos, hname) in enumerate(headers):
        bucket = _BUCKET.get(hname)
        if bucket is None or bucket in found:
            continue
        stop = headers[i + 1][0] if i + 1 < len(headers) else span[1]
        text = _text_after(b, pos, stop)
        if text:
            found[bucket] = text
    return found
