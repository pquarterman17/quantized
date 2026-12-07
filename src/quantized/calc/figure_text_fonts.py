"""The legend's and the plot title's font on export (``overrides["text_fonts"]``).

The canvas draws the legend text and the plot title with ``PlotView.legendFont`` /
``titleFont`` (size, bold, italic); the request carries them as
``FigureRequest.text_fonts`` and the route folds them into the override bag as::

    {"legend": {"size": 14, "bold": True, "italic": False}, "title": {...}}

``size`` is in POINTS (the Stage sends canvas px x 0.75, as for an axis title or an
annotation). An absent key keeps the preset's choice; ``bold`` / ``italic`` false keep
the preset's upright, normal-weight text. Pure layer: mutates the given axes' artists.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from matplotlib.transforms import ScaledTranslation

from quantized.calc.figure_legend_look import style_look, validate_legend_look
from quantized.calc.figure_legend_more import MORE_ATTR, validate_more_legends
from quantized.calc.figure_rich_runs import attach_runs
from quantized.calc.rich_spans import parse_spans
from quantized.heavy_import import heavy_imports

__all__ = [
    "apply_text_fonts",
    "apply_title_runs",
    "place_title",
    "reserve_title_room",
    "style_figure",
    "style_legend",
    "style_title",
    "validate_text_fonts",
]

_PARTS = ("legend", "title")


def validate_text_fonts(spec: Any) -> None:
    """Raise ``ValueError`` on a malformed ``text_fonts`` map; unknown entry keys are ignored."""
    if spec is None:
        return
    if not isinstance(spec, Mapping):
        raise ValueError("text_fonts must be a map of part -> font")
    for key, entry in spec.items():
        if key not in _PARTS or not isinstance(entry, Mapping):
            raise ValueError("text_fonts keys must be legend / title, each a font map")
        size = entry.get("size")
        if size is not None and (isinstance(size, bool) or not 0 < float(size) <= 200):
            raise ValueError("text_fonts size must be in (0, 200]")
        if key == "legend":
            validate_legend_look(entry)
            validate_more_legends(entry.get("more"))


def _style(artist: Any, entry: Mapping[str, Any]) -> None:
    if entry.get("family"):
        artist.set_fontfamily(entry["family"])
    if entry.get("color"):
        artist.set_color(entry["color"])
    size = entry.get("size")
    if size is not None:
        artist.set_fontsize(float(size))
        artist._qz_user_size = True  # the title fit (figure_title_fit) only wraps a set size
    if entry.get("bold"):
        artist.set_fontweight("bold")
    if entry.get("italic"):
        artist.set_fontstyle("italic")


def apply_text_fonts(ax: Any, spec: Any) -> None:
    """Apply ``spec`` to ``ax``'s plot title and its legend (entries and header). A part ``spec``
    does not name, and a legend that is not drawn, are left untouched."""
    if not isinstance(spec, Mapping):
        return
    if ax.get_title():
        style_title(ax.title, spec)
        place_title(ax.title, spec, ax.figure)
    style_legend(ax.get_legend(), spec)
    for artist in ax.artists:  # a key built with ``add_artist`` (the marginal's corner key)
        own = artist is ax.get_legend() or getattr(artist, MORE_ATTR, False)
        if hasattr(artist, "get_texts") and not own:
            style_legend(artist, spec)
    for child in ax.child_axes:  # the marginal key's colour bar: its labels and title
        if child.get_gid() == "marginal-key-colorbar":
            style_colorbar(child, spec)


def style_title(artist: Any, spec: Any) -> None:
    """Apply ``spec["title"]`` to one title artist (a panel title, a figure ``suptitle``, a
    page cell's title text). Layouts that draw titles of their own (a facet grid, an x-break
    figure, a page cell) call this where ``apply_text_fonts`` cannot reach an axes title."""
    title = spec.get("title") if isinstance(spec, Mapping) else None
    if artist is not None and isinstance(title, Mapping):
        _style(artist, title)


def apply_title_runs(ax: Any, spec: Any) -> None:
    """The flat plot's title with colour / size / font / underline runs (``spec["title"]["rich"]``,
    the tagged source beside the plain title, sent only while it is that text): drawn by an overlay
    at the title's place and alignment (``calc.figure_rich_runs``). A panel grid's titles never
    take runs (the stage does not offer them there)."""
    entry = spec.get("title") if isinstance(spec, Mapping) else None
    rich = entry.get("rich") if isinstance(entry, Mapping) else None
    runs = parse_spans(rich) if isinstance(rich, str) else None
    if runs and ax.get_title():
        attach_runs(ax.title, runs, True, True)


def place_title(artist: Any, spec: Any, fig: Any) -> None:
    """Align a plot title over its axes (``align`` left / right; centred when absent) and move it by
    its dragged ``offset`` (screen px read as points, y DOWN). For the flat plot's axes title; a
    panel grid's titles take the font look only."""
    entry = spec.get("title") if isinstance(spec, Mapping) else None
    if artist is None or not isinstance(entry, Mapping):
        return
    align = entry.get("align")
    if align in ("left", "right"):
        artist.set_x(0.0 if align == "left" else 1.0)
        artist.set_horizontalalignment(align)
    offset = entry.get("offset")
    if offset is not None and (offset[0] or offset[1]):
        dx, dy = float(offset[0]) / 72.0, -float(offset[1]) / 72.0
        shift = ScaledTranslation(dx, dy, fig.dpi_scale_trans)
        artist.set_transform(artist.get_transform() + shift)


def style_legend(legend: Any, spec: Any) -> None:
    """Apply ``spec["legend"]`` to one drawn legend (its entries and its header)."""
    font = spec.get("legend") if isinstance(spec, Mapping) else None
    if legend is not None and isinstance(font, Mapping):
        for text in [*legend.get_texts(), legend.get_title()]:
            _style(text, font)
        style_look(legend, font)


def style_colorbar(cax: Any, spec: Any) -> None:
    """Apply ``spec["legend"]`` to a key's colour bar: its tick labels and its title."""
    font = spec.get("legend") if isinstance(spec, Mapping) else None
    if isinstance(font, Mapping):
        for text in [*cax.get_xticklabels(), cax.title]:
            _style(text, font)


def style_figure(fig: Any, spec: Any) -> None:
    """Apply ``spec`` to a whole small-multiples figure: every panel's title and legend, and the
    figure's own title (``suptitle``). For the statistics facet grids, which draw one title per
    panel and no other text of the plot's own. Call it before ``tight_layout`` so a title the user
    enlarged takes its room from the plots."""
    if not isinstance(spec, Mapping):
        return
    for ax in fig.axes:
        apply_text_fonts(ax, spec)
    style_title(getattr(fig, "_suptitle", None), spec)
    place_title(getattr(fig, "_suptitle", None), spec, fig)  # alignment and drag
    if spec.get("axes"):  # the page's axis settings (calc.figure_stat_axes)
        with heavy_imports("quantized.calc.figure_stat_axes"):
            from quantized.calc.figure_stat_axes import apply_stat_axes
        apply_stat_axes(fig, spec["axes"])
    if spec.get("notes"):  # the plot's notes and shapes (calc.figure_stat_notes)
        with heavy_imports("quantized.calc.figure_stat_notes"):
            from quantized.calc.figure_stat_notes import apply_stat_notes
        apply_stat_notes(fig, spec["notes"])


def reserve_title_room(fig: Any, title: Any, spec: Any) -> None:
    """Lower the axes' top edge below a figure title the user enlarged (``spec["title"]["size"]``),
    for a layout that never laid itself out (the x-break figure): the plot shrinks to make room.
    A figure the user gave no title size is left exactly as it was."""
    font = spec.get("title") if isinstance(spec, Mapping) else None
    if title is None or not isinstance(font, Mapping) or font.get("size") is None:
        return
    fig.canvas.draw()
    height = fig.bbox.height
    low = min(title.get_window_extent(fig.canvas.get_renderer()).y0 / height, 1.0)
    axes = [a for a in fig.axes if a.get_visible()]
    top = max(a.get_tightbbox(fig.canvas.get_renderer()).y1 / height for a in axes)
    if top > low:  # the axes' tallest content reaches into the title
        shift = top - low + 0.01
        for a in axes:
            pos = a.get_position()
            a.set_position((pos.x0, pos.y0, pos.width, max(0.05, pos.height - shift)))
