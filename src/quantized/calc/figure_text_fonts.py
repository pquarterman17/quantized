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

__all__ = ["apply_text_fonts", "validate_text_fonts"]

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


def _style(artist: Any, entry: Mapping[str, Any]) -> None:
    size = entry.get("size")
    if size is not None:
        artist.set_fontsize(float(size))
    if entry.get("bold"):
        artist.set_fontweight("bold")
    if entry.get("italic"):
        artist.set_fontstyle("italic")


def apply_text_fonts(ax: Any, spec: Any) -> None:
    """Apply ``spec`` to ``ax``'s plot title and its legend (entries and header). A part ``spec``
    does not name, and a legend that is not drawn, are left untouched."""
    if not isinstance(spec, Mapping):
        return
    title = spec.get("title")
    if isinstance(title, Mapping) and ax.get_title():
        _style(ax.title, title)
    legend = spec.get("legend")
    leg = ax.get_legend()
    if isinstance(legend, Mapping) and leg is not None:
        for text in [*leg.get_texts(), leg.get_title()]:
            _style(text, legend)
