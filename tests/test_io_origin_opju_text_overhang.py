"""A centred note may hang over the frame's edge (F-464), a corner note or a legend may not.

Origin draws a significance star unclipped over a bar that reaches the frame; the star's box ends
past the frame by 0.0238 to 0.0289 of it on the corpus (``opju_text_marks.OVERHANG`` is 0.04). The
box here is 900 x 300 page units in a 4400 x 3500 frame: 0.0857 of the frame's height.
"""

from __future__ import annotations

import pytest

from quantized.io.origin_project.opju_text_marks import OVERHANG, framed_mark, framed_position
from test_io_origin_opju_text_position import GEOM, _rec

H = 300 / 3500


def _over(b: float, anchor: int) -> float:
    """How far past the frame a note's box at fraction ``b`` ends (anchor 4 hangs down, 6 up)."""
    return (b + H - 1) if anchor == 4 else -(b - H)


@pytest.mark.parametrize("anchor", [4, 6])
def test_a_centred_note_with_its_point_inside_may_overhang_up_to_the_limit(anchor: int) -> None:
    inside = 1 - H + 0.03 if anchor == 4 else H - 0.03  # a box 0.03 over the frame
    assert 0.02 < _over(inside, anchor) < OVERHANG
    got = framed_mark(_rec(anchor=anchor, a=0.5, b=inside), GEOM)
    assert got is not None and got[2] == ("tc" if anchor == 4 else "bc")


@pytest.mark.parametrize("anchor", [4, 6])
def test_a_centred_note_past_the_limit_is_still_refused(anchor: int) -> None:
    far = 1 - H + OVERHANG + 0.01 if anchor == 4 else H - OVERHANG - 0.01
    assert _over(far, anchor) > OVERHANG
    assert framed_mark(_rec(anchor=anchor, a=0.5, b=far), GEOM) is None


@pytest.mark.parametrize("anchor", [4, 6])
def test_a_centred_note_whose_point_is_outside_the_frame_is_refused(anchor: int) -> None:
    assert framed_mark(_rec(anchor=anchor, a=0.5, b=-0.01), GEOM) is None
    assert framed_mark(_rec(anchor=anchor, a=0.5, b=1.01), GEOM) is None


def test_a_corner_note_and_a_legend_keep_the_old_margin() -> None:
    low = 1 - H + 0.03
    assert framed_mark(_rec(anchor=1, a=0.1, b=low), GEOM) is None
    assert framed_position(_rec(anchor=1, a=0.1, b=low), True, GEOM) is None
