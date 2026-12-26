"""The matplotlib backend that writes a page laid out wider as the small page it stands for, in a
vector format (``figure_reduction.reduced_kwargs`` names it): the drawing is kept and scaled as a
whole.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Mapping
from io import StringIO
from typing import Any

from matplotlib.backend_bases import FigureCanvasBase
from matplotlib.backends.backend_mixed import MixedModeRenderer
from matplotlib.backends.backend_pdf import Op, PdfFile, PdfPages, RendererPdf
from matplotlib.backends.backend_ps import FigureCanvasPS
from matplotlib.backends.backend_svg import FigureCanvasSVG

from quantized.calc.figure_reduction import reduction

__all__ = ["FigureCanvas"]


def _once(text: str, old: str, new: str) -> str:
    if text.count(old) != 1:
        raise RuntimeError(f"unexpected vector file: {old!r} found {text.count(old)} times")
    return text.replace(old, new)


def _pt(value: float) -> str:
    return f"{value:.6f}".rstrip("0").rstrip(".")


class _ReducedPdf(PdfFile):  # type: ignore[misc, unused-ignore]
    """A PDF whose hatch tiles shrink with the page: a tile is placed on the page itself, outside
    the scaling of the drawing."""

    qz_scale = 1.0

    def beginStream(self, id: Any, len: Any, extra: Any = None, png: Any = None) -> None:  # noqa: A002, N802
        if isinstance(extra, dict) and extra.get("PatternType") == 1:
            k = self.qz_scale
            extra = {**extra, "Matrix": [k, 0, 0, k, 0, self.height * 72 * k]}
        super().beginStream(id, len, extra, png)  # type: ignore[no-untyped-call]


class FigureCanvas(FigureCanvasBase):
    """The vector canvases of matplotlib, writing the page at the figure's reduction."""

    fixed_dpi = 72
    filetypes = {"pdf": "PDF", "svg": "SVG", "eps": "EPS"}

    def draw(self) -> None:
        self.figure.draw_without_rendering()
        super().draw()

    def print_pdf(
        self,
        filename: Any,
        *,
        bbox_inches_restore: Any = None,
        metadata: Any = None,
        **_: Any,
    ) -> None:
        fig = self.figure
        k, dpi = reduction(fig), fig.dpi
        fig.dpi = 72
        w, h = (float(v) for v in fig.get_size_inches())
        sink = isinstance(filename, PdfPages)
        new: Any = _ReducedPdf
        file: Any = filename._ensure_file() if sink else new(filename, metadata=metadata)
        file.qz_scale = k
        try:
            file.newPage(w * k, h * k)
            file.output(k, 0, 0, k, 0, 0, Op.concat_matrix)
            file.width, file.height = w, h  # the drawing's own space, for its clip tests
            renderer: Any = MixedModeRenderer(  # type: ignore[no-untyped-call]
                fig,
                w,
                h,
                dpi,
                RendererPdf(file, dpi, h, w),  # type: ignore[no-untyped-call]
                bbox_inches_restore=bbox_inches_restore,
            )
            fig.draw(renderer)
            renderer.finalize()
            if not sink:
                file.finalize()
        finally:
            if sink:
                file.endStream()
            else:
                file.close()

    def _text(self, canvas: Any, method: str, kwargs: Mapping[str, Any]) -> str:
        buf = StringIO()
        getattr(canvas(self.figure), method)(buf, **kwargs)
        self.figure.set_canvas(self)
        return buf.getvalue()

    def print_svg(
        self, filename: Any, *, bbox_inches_restore: Any = None, metadata: Any = None, **_: Any
    ) -> None:
        k = reduction(self.figure)
        text = self._text(
            FigureCanvasSVG,
            "print_svg",
            {"bbox_inches_restore": bbox_inches_restore, "metadata": metadata},
        )
        head, sep, rest = text.partition("viewBox=")
        for side in ("width", "height"):
            at = head.rindex(f'{side}="') + len(side) + 2
            end = head.index('pt"', at)
            head = f"{head[:at]}{_pt(float(head[at:end]) * k)}{head[end:]}"
        filename.write((head + sep + rest).encode("utf-8"))

    def print_eps(self, filename: Any, **kwargs: Any) -> None:
        k = reduction(self.figure)
        kwargs = {key: v for key, v in kwargs.items() if key not in ("facecolor", "edgecolor")}
        text = self._text(FigureCanvasPS, "print_eps", kwargs)
        lines = text.split("\n")
        for i, line in enumerate(lines):
            if line.startswith(("%%BoundingBox:", "%%HiResBoundingBox:")):
                name, *nums = line.split()
                small = [float(v) * k for v in nums]
                whole = name == "%%BoundingBox:"
                said = [str(int(-(-v // 1))) if whole else f"{v:.6f}" for v in small]
                lines[i] = " ".join([name, *said])
            elif line == "%%EndComments":
                break
        text = _once("\n".join(lines), "\n0 0 translate\n", f"\n{_pt(k)} {_pt(k)} scale\n")
        filename.write(text.encode("latin-1"))
