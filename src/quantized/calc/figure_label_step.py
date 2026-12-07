"""Which category tick labels show when slots are too narrow (twin of ``lib/categoryLabelStep.ts``).

A rotated or wrapped label needs a minimum slot: a rotated line is one line-height thick across
the slot (line-height / sin(angle): sqrt 2 line-heights at 45 degrees, one at 90). Narrower, the
labels would overlap, so only every ``step``-th label (the first, then each ``step`` after it) is
kept and the x title carries :func:`label_step_hint`, so a hidden label is never silent. Both sides
are pinned by ``tests/fixtures/wire/stat_label_step.json``; each feeds the rule its OWN text widths
and slot pitch.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

__all__ = [
    "category_label_plan", "category_label_step", "label_hint", "label_step_hint",
    "hinted_label", "panel_hint", "remember_step", "thinned", "with_label_hint",
]

_ATTR = "_qz_label_step"


def category_label_step(rotation: float, widest: float, pitch: float, line_h: float) -> int:
    """Smallest step (in categories) at which labels turned by ``rotation`` clear each other in
    slots ``pitch`` wide. ``widest`` (the widest drawn line) matters only upright. Step 1 when
    nothing overlaps."""
    if not pitch > 0:
        return 1
    if rotation == 0:
        need = widest
    elif abs(rotation) == 45:
        need = line_h * math.sqrt(2)
    elif abs(rotation) == 90:
        need = line_h
    else:  # parallel lines one pitch apart along the axis are pitch x sin(angle) apart
        need = line_h / math.sin(math.radians(abs(rotation)))
    return max(1, math.ceil(need / pitch - 1e-9))


def category_label_plan(widest: float, pitch: float, line_h: float) -> tuple[int, int]:
    """``(rotation, step)`` for Pareto tick labels: upright when the widest fits its slot, else 45
    degrees (90 when the slot is narrower than 45-degree lines need), plus the step that keeps
    rotated ones apart."""
    if not pitch > 0 or widest <= pitch:
        return 0, 1
    rotation = 45 if pitch >= line_h * math.sqrt(2) else 90
    return rotation, category_label_step(rotation, widest, pitch, line_h)


def label_step_hint(step: int) -> str | None:
    """The caption note for a thinned axis, or None when every label shows."""
    return f"1 in {step} labels shown" if step > 1 else None


def with_label_hint(caption: str, step: int) -> str:
    """``caption`` with the hint appended (the hint alone when the caption is empty)."""
    hint = label_step_hint(step)
    return (f"{caption} · {hint}" if caption else hint) if hint else caption


def thinned(labels: Sequence[str], step: int) -> list[str]:
    """``labels`` with every one not at a multiple of ``step`` blanked (its tick stays)."""
    return [s if i % max(1, step) == 0 else "" for i, s in enumerate(labels)]


def remember_step(ax: Any, step: int) -> None:
    """Record ``step`` on ``ax`` so the caller that sets the x title can add the hint."""
    setattr(ax, _ATTR, step)


def label_hint(ax: Any) -> str | None:
    """The hint for ``ax``'s thinned x labels, or None."""
    return label_step_hint(int(getattr(ax, _ATTR, 1)))


def hinted_label(ax: Any, caption: str) -> str:
    """``caption`` with ``ax``'s thinned-label hint appended (unchanged when none are hidden)."""
    return with_label_hint(caption, int(getattr(ax, _ATTR, 1)))


def panel_hint(ax: Any, outer: Any | None = None) -> None:
    """Say on ONE panel that its x labels are thinned: the hint becomes that panel's own small x
    label (on the outer tier's axis of a two-tier axis, as the flat path puts its title). A faceted
    figure has one shared title, and panels differ in category count, so the note is per panel."""
    hint = label_hint(ax)
    if hint:
        (outer or ax).set_xlabel(hint, fontsize="small")
