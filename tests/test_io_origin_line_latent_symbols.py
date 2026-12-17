"""A LINE plot's latent symbol is not drawn (F-1420).

Origin plot 200 (record style byte ``0xC8``) is a line: its symbol shape and size are saved but
latent, and its saved pictures draw plain lines. Only 2 projects of the corpus carry such a record
(the Linfeng ``sm_*`` pages, 308 curves, and the uuina ``_e2e_*`` specimens, 9 curves); every other
plain line has shape 0. The decode keeps the latent shape (the curve dialog shows it); what draws it
is the curve-to-style step, which is now closed for a line: frontend ``originCurveSeriesStyle`` and
the template twin ``templates._series_style``.
"""

from __future__ import annotations

import struct
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_color import style_fields
from quantized.io.origin_project.templates import _series_style

LINE, SCATTER, LINE_SYMBOL = 0xC8, 0xC9, 0xCA
TRANSITION = (
    "public/Linfeng12321_evidence-sufficiency-storage-decision-support/figures/sm/"
    "sm_prediction_transition_changed.opju"
)


def record(style: int, kind: int = 1, size500: int = 2500) -> bytes:
    buf = bytearray(519)
    struct.pack_into("<H", buf, 21, 100)
    buf[23] = kind
    struct.pack_into("<H", buf, 25, size500)
    buf[76] = style
    buf[17] = 0 if style == SCATTER else 1
    struct.pack_into("<I", buf, 302, 0xFFFFFFF7)
    buf[310] = 0xFF
    return bytes(buf)


def test_the_decode_keeps_a_lines_latent_shape_and_the_style_step_draws_none() -> None:
    fields = style_fields(record(LINE))
    assert fields["style"] == "line" and fields["symbol"] == "square"
    assert fields["symbolSize"] == 5.0
    assert "marker" not in (_series_style(fields) or {})


@pytest.mark.parametrize("style", [SCATTER, LINE_SYMBOL])
def test_a_plot_with_symbols_keeps_its_marker(style: int) -> None:
    fields = style_fields(record(style))
    assert (_series_style(fields) or {}).get("marker") is True


def test_realdata_the_transition_page_is_plain_lines_with_a_latent_circle() -> None:
    path: Path = origin_corpus_dir() / TRANSITION
    if not path.is_file():
        pytest.skip("Linfeng sm_ corpus file absent")
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(path)
    curves = [c for f in payload["figures"] for c in f["curves"]]
    assert len(curves) == 32
    assert all(c["style"] == "line" and c["symbol"] == "circle" for c in curves)
    assert all("marker" not in (_series_style(c) or {}) for c in curves)
