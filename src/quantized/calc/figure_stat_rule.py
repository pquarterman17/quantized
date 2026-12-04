"""The sizes the export draws the Q-Q, paired and violin marks with, in points: the ONE rule the
stage shares (``frontend/src/lib/statMarkRule.ts``, pinned by
``tests/fixtures/wire/stat_marker_rule.json``).

These are the export's long-standing numbers (an untouched figure is byte-identical); the screen
draws them scaled by its plot's width over ``REFERENCE_AXES_PT`` (clamped to ``SCALE_MIN`` ..
``SCALE_MAX``), and the Q-Q reference line is solid on both sides. Pure layer."""

from __future__ import annotations

__all__ = [
    "PAIRED_POINT_AREA",
    "QQ_POINT_AREA",
    "REFERENCE_AXES_PT",
    "SCALE_MAX",
    "SCALE_MIN",
    "VIOLIN_BAR_PT",
    "VIOLIN_DOT_EDGE_PT",
    "VIOLIN_DOT_PT",
]

REFERENCE_AXES_PT = 360.0
SCALE_MIN = 0.5
SCALE_MAX = 2.5
QQ_POINT_AREA = 12.0  # scatter ``s``: a diameter of sqrt(12) points
PAIRED_POINT_AREA = 18.0  # diameter sqrt(18)
VIOLIN_BAR_PT = 3.0  # the inner box's bar, line width
VIOLIN_DOT_PT = 5.0  # the median dot, marker size (diameter)
VIOLIN_DOT_EDGE_PT = 0.8
