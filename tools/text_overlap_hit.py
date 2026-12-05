"""The record of one overlap the detector found (see ``text_overlap``)."""

from __future__ import annotations

from dataclasses import dataclass

EPS = 1.0  # points: an overlap thinner than this (glyph-box slack) is not reported


@dataclass
class Hit:
    cause: str
    pt: float
    a: str
    b: str
    where: str = ""
