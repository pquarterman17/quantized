"""``FigureRequest``'s Origin-page field (``calc.figure_origin_page``), a wire-group mixin."""

from __future__ import annotations

from pydantic import BaseModel, Field

__all__ = ["OriginFigureFields", "OriginFigureSpec"]


class OriginFigureSpec(BaseModel):
    """An Origin page exported whole: its true width in inches and its decoded text sizes."""

    ref_width_in: float = Field(gt=0, le=1000)
    ref_frac: float = Field(default=1.0, gt=0, le=1)
    # Origin's font sizes in points of its page (x_title, y_title, y2_title, legend)
    text: dict[str, float] | None = None
    # the layer's frame as fractions of the page: [left, top, right, bottom]
    frame: list[float] | None = Field(default=None, min_length=4, max_length=4)
    # one layer of a page of several, drawn on its own: Origin's sizes as stated at any width, no
    # frame placed (calc.figure_origin_page, F-1650)
    alone: bool = False


class OriginFigureFields(BaseModel):
    origin_page: OriginFigureSpec | None = Field(
        default=None,
        description=(
            "An Origin page: every size that is Origin's (series `origin_sized`, notes and "
            "shapes `origin_pt`, the text sizes) is drawn at its points times export width / "
            "`ref_width_in`. None = a plot that is not Origin's, drawn as before."
        ),
    )
