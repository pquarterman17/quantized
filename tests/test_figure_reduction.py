"""A page laid out wider and written smaller (``calc.figure_reduction``): every format states the
small page's size and shows the whole drawing, and a page at full size is written as before."""

from __future__ import annotations

import io
import re
from typing import Any

import matplotlib
import pytest

matplotlib.use("Agg")

from matplotlib.figure import Figure  # noqa: E402

from quantized.calc.figure_layout_canvas import LayoutCanvas  # noqa: E402
from quantized.calc.figure_reduction import (  # noqa: E402
    LEAST_LEGEND_PT,
    LEAST_PT,
    least_legend_pt,
    least_pt,
    least_share,
    reduced_kwargs,
)
from quantized.calc.figure_render import savefig_bytes  # noqa: E402

W, H, K = 6.0, 4.0, 0.6


def _figure(k: float | None, layout: bool = False) -> Any:
    fig = Figure(figsize=(W, H), dpi=100)
    if layout:
        LayoutCanvas(fig)
    ax = fig.add_axes((0.2, 0.2, 0.7, 0.7))
    ax.plot([0, 1, 2], [0, 1, 0.5], "k-")
    ax.bar([0.5, 1.5], [0.4, 0.4], 0.3, hatch="//", facecolor="none", edgecolor="r")
    ax.set_xlabel("Field (Oe)")
    if k is not None:
        fig.qz_reduced = k
    return fig


def test_a_png_and_a_tiff_have_the_small_pages_pixels_and_dpi() -> None:
    from PIL import Image

    for fmt in ("png", "tiff"):
        with Image.open(io.BytesIO(savefig_bytes(_figure(K), fmt, dpi=300))) as im:
            assert im.size == (round(W * K * 300), round(H * K * 300))
            assert float(im.info["dpi"][0]) == pytest.approx(300, abs=0.1)


def test_a_pdf_is_the_small_page() -> None:
    data = savefig_bytes(_figure(K), "pdf", dpi=300)
    found = re.search(rb"/MediaBox \[ 0 0 ([\d.]+) ([\d.]+) \]", data)
    assert found
    assert float(found[1]) == pytest.approx(W * K * 72, abs=0.01)
    assert float(found[2]) == pytest.approx(H * K * 72, abs=0.01)


def test_an_svg_is_the_small_page_with_the_whole_drawing() -> None:
    text = savefig_bytes(_figure(K), "svg", dpi=300).decode("utf-8")
    head = text[text.index("<svg") : text.index("<svg") + 400]
    size = {k: float(v) for k, v in re.findall(r'\b(width|height)="([\d.]+)pt"', head)}
    assert size == {"width": pytest.approx(W * K * 72), "height": pytest.approx(H * K * 72)}
    box = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', head)
    assert box and (float(box[1]), float(box[2])) == (W * 72, H * 72)


@pytest.mark.parametrize("size", [(W, H), (H, W)], ids=["wide", "tall"])
def test_an_eps_is_the_small_page(size: tuple[float, float]) -> None:
    fig = _figure(K)
    fig.set_size_inches(size)
    text = savefig_bytes(fig, "eps", dpi=300).decode("latin-1")
    found = re.search(r"%%HiResBoundingBox: ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)", text)
    assert found
    got = [float(v) for v in found.groups()]
    assert got == pytest.approx([0, 0, size[0] * K * 72, size[1] * K * 72], abs=0.01)
    assert text.count("\n0.6 0.6 scale\n") == 1


def test_a_page_at_full_size_is_written_as_before() -> None:
    for fmt in ("png", "pdf", "svg", "eps"):
        kwargs = {"dpi": 150}
        assert reduced_kwargs(_figure(1.0), fmt, kwargs) == kwargs
        assert reduced_kwargs(_figure(None), fmt, kwargs) == kwargs


@pytest.mark.parametrize("fmt", ["png", "svg", "pdf"])
def test_a_figure_measured_without_painting_is_written_the_same(fmt: str) -> None:
    def data(layout: bool) -> bytes:
        fig = _figure(None, layout)
        fig.canvas.draw()
        raw = savefig_bytes(fig, fmt, dpi=100)
        return re.sub(rb"<dc:date>.*?</dc:date>|/CreationDate \([^)]*\)", b"", raw)

    if fmt == "svg":  # its element ids are random
        matplotlib.rcParams["svg.hashsalt"] = "test"
    try:
        assert data(True) == data(False)
    finally:
        matplotlib.rcParams["svg.hashsalt"] = None


def test_the_smallest_sizes_are_those_of_the_written_page() -> None:
    full, small = _figure(None), _figure(0.5)
    assert least_pt(full) == LEAST_PT and least_pt(small) == LEAST_PT / 0.5
    assert least_legend_pt(full) == LEAST_PT
    assert least_legend_pt(small) == LEAST_LEGEND_PT / 0.5
    assert least_share(full, 10.0, 0.6) == 0.6  # as it always was
    assert least_share(small, 20.0, 0.6) == pytest.approx(0.6)
    assert least_share(small, 12.5, 0.6) == pytest.approx(0.8)  # 6.25 pt written: down to 5
    assert least_share(small, 8.0, 0.6) == 1.0  # already under: not smaller still
