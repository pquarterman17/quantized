"""A polygon that passes through one of its own points still crosses itself."""

from __future__ import annotations

from unittest import mock

import numpy as np
import pytest

from quantized.calc.math_area import polygon_area


def test_figure_eight_sampled_at_its_crossing_point() -> None:
    # two unit-area triangles of opposite orientation meeting at (0, 0): the
    # shoelace sum is 0, which must not be presented as a plain area
    res = polygon_area([0, 1, 1, 0, -1, -1], [0, 1, -1, 0, 1, -1])
    assert res.signed_area == pytest.approx(0.0)
    assert res.self_intersecting


def test_crossing_through_a_vertex_lying_on_an_edge() -> None:
    # (1, 0) is a vertex on the first edge, and the path goes from below to above it
    assert polygon_area([0, 2, 2, 1, 1, 0], [0, 0, -1, 0, 1, 1]).self_intersecting


def test_touching_without_crossing_is_not_flagged() -> None:
    # two loops of the same orientation pinched at one point
    pinch = polygon_area([0, 1, 1, 0, -1, -1], [0, -1, 1, 0, 1, -1])
    assert not pinch.self_intersecting
    assert pinch.area == pytest.approx(2.0)
    # a tooth that only touches the opposite edge
    assert not polygon_area([0, 4, 4, 2, 0], [0, 0, 2, 0, 2]).self_intersecting
    # a square with a doubled point
    assert not polygon_area([0, 1, 1, 1, 0], [0, 0, 0, 1, 1]).self_intersecting


def test_a_retraced_loop_is_judged_without_visiting_each_coincident_pair() -> None:
    # a triangle traced 666 times: 665,000 coincident vertex pairs, none a crossing
    x, y = np.tile([0.0, 1.0, 0.0], 666), np.tile([0.0, 0.0, 1.0], 666)
    calls = 0
    real = np.arctan2

    def counting(*args: object) -> object:
        nonlocal calls
        calls += 1
        return real(*args)

    with mock.patch.object(np, "arctan2", counting):
        assert polygon_area(x, y).self_intersecting is False
    assert calls == 1
