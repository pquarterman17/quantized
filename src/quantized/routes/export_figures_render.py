"""The flat figure renderer's keyword arguments for a ``FigureRequest`` --
the ONE list ``/figure`` and ``/figure-hitmap`` share. Moved verbatim out of
``routes.export_figures`` for its 500-line ceiling (gap audit 4 G11 added the
Y3+ ``extra_y`` to it); ``req`` is typed ``Any`` there only to keep this
module free of an import cycle with the request model."""

from __future__ import annotations

from typing import Any

from quantized.calc.tick_hint import step_or_hint
from quantized.routes import export_figures_multi_y as multi_y
from quantized.routes.export_figures_axis_titles import request_overrides
from quantized.routes.export_figures_schema import _ResolvedFigure, _x_tick_fmt, _y_tick_fmt
from quantized.routes.export_figures_tickfmt import secondary_tick_fmt

__all__ = ["flat_render_kwargs"]


def flat_render_kwargs(req: Any, resolved: _ResolvedFigure, dpi: int) -> dict[str, Any]:
    """The flat (non-facet, non-polar) renderer's keyword arguments for
    ``req`` -- the ONE list shared by the export (``render_figure_request``)
    and the publication preview (``/figure-hitmap``), so the preview renders
    exactly what Export writes. It used to be two hand-copied lists, and the
    preview's lacked ``error_spans``, ``width_in``/``height_in`` and
    ``transparent`` (publication-figures audit #4): a preview at the preset
    size with no error bars beside an export at the page size with them."""
    overrides = request_overrides(req)
    x_fmt = _x_tick_fmt(req.x_fmt, resolved)
    y_fmt = _y_tick_fmt(req.y_fmt, resolved)
    y2_fmt = secondary_tick_fmt(req.y2_fmt, resolved.secondary.y2)
    if not (overrides or {}).get("x_breaks"):
        x_fmt = _drawn(x_fmt, req.x_ticks_at)
    y_fmt, y2_fmt = _drawn(y_fmt, req.y_ticks_at), _drawn(y2_fmt, req.y2_ticks_at)
    return dict(
        title=req.title,
        x_label=resolved.x_label,
        y_label=resolved.y_label,
        x_log=req.x_log,
        y_log=req.y_log,
        x_scale=req.x_scale,
        y_scale=req.y_scale,
        style=req.style,
        series_styles=resolved.styles,
        error_spans=resolved.error_spans,
        width_in=req.width_in,
        height_in=req.height_in,
        dpi=dpi,
        transparent=req.transparent,
        greyscale=req.greyscale,
        overrides=overrides,
        x_fmt=x_fmt,
        y_fmt=y_fmt,
        x_step=step_or_hint(req.x_step, _hint(req, "x", x_fmt, overrides)),
        y_step=step_or_hint(req.y_step, _hint(req, "y", y_fmt, overrides)),
        y2_mask=resolved.y2_mask,
        y2_label=resolved.y2_label,
        y2_scale=req.y2_scale,
        y2_fmt=y2_fmt,
        y2_step=step_or_hint(req.y2_step, _hint(req, "y2", y2_fmt, overrides)),
        extra_y=multi_y.extra_y_kwargs(req, len(resolved.series), resolved.secondary),
        svg_text_as_paths=req.svg_text_as_paths,
        origin_page=req.origin_page.model_dump() if req.origin_page else None,
    )


def _drawn(fmt: dict[str, Any] | None, at: list[float] | None) -> dict[str, Any] | None:
    """``fmt`` with the screen's tick positions, on a date, clock or probability axis."""
    if not fmt or not at:
        return fmt
    timed = fmt.get("mode") in ("date", "time", "datetime", "clock")
    return {**fmt, "at": at} if timed or fmt.get("prob") else fmt


def _hint(
    req: Any, axis: str, fmt: dict[str, Any] | None, overrides: dict[str, Any] | None
) -> float | None:
    """The request's ``<axis>_step_hint``, dropped where the client never
    sends one -- a date axis, or X under X breaks, whose own locator would
    take it as a typed step (review N7)."""
    if (fmt or {}).get("mode") in ("date", "time", "datetime"):
        return None
    if axis == "x" and (overrides or {}).get("x_breaks"):
        return None
    hint: float | None = getattr(req, f"{axis}_step_hint", None)
    return hint
