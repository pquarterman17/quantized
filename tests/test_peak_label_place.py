"""The export's peak-label placement gives what the screen's does (shared cases)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.peak_label_place import InkIndex, Peak, Scene, _segment_hits_rect, place_set

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "peak_labels.json").read_text(encoding="utf-8")
)["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_export_places_labels_as_the_screen_does(case: dict[str, Any]) -> None:
    ink = InkIndex([p[0] for p in case["ink"]], [p[1] for p in case["ink"]])
    legend = tuple(case["legend"]) if case["legend"] else None
    obstacles = tuple(tuple(r) for r in case.get("obstacles", []))
    scene = Scene(frame=tuple(case["frame"]), ink=ink, legend=legend, obstacles=obstacles)  # type: ignore[arg-type]
    peaks = [Peak(*p) for p in case["peaks"]]
    how, placed = place_set(peaks, scene)
    want = case["expect"]
    assert how == want["orientation"]
    assert len(placed) == len(want["placed"])
    for got, exp in zip(placed, want["placed"], strict=True):
        if exp is None:
            assert got is None
            continue
        assert got is not None
        assert got.box == pytest.approx(exp["box"], abs=1e-4)
        assert (got.dx, got.dy, got.rot) == pytest.approx(
            (exp["dx"], exp["dy"], exp["rot"]), abs=1e-4
        )
        if exp["leader"] is None:
            assert got.leader is None
        else:
            flat = [v for q in got.leader for v in q]
            assert flat == pytest.approx([v for q in exp["leader"] for v in q], abs=1e-4)


def reading_violations(
    peaks: list[Peak], placed: list[Any], obstacles: tuple[Any, ...] = ()
) -> dict[str, int]:
    """Count the ways a label can read as another peak's (the coordinator's rules 1-3)."""
    import math

    out = {
        "leader_near_dot": 0,
        "box_on_dot": 0,
        "too_far": 0,
        "order": 0,
        "end_to_end": 0,
        "on_obstacle": 0,
    }
    for i, (p, a) in enumerate(zip(peaks, placed, strict=True)):
        if a is None:
            continue
        box = a.box
        for r in obstacles:
            if box[0] < r[2] and r[0] < box[2] and box[1] < r[3] and r[1] < box[3]:
                out["on_obstacle"] += 1
            for u, v in zip((a.leader or [])[:-1], (a.leader or [])[1:], strict=False):
                if _segment_hits_rect(u, v, r):
                    out["on_obstacle"] += 1
        if a.rot != 90:
            continue
        for j, q in enumerate(peaks):
            if j == i or math.hypot(q.x - p.x, q.y - p.y) <= 5:  # weaker dot on this one
                continue
            if box[0] - 5 < q.x < box[2] + 5 and box[1] - 5 < q.y < box[3] + 5:
                out["box_on_dot"] += 1
            for u, v in zip((a.leader or [])[:-1], (a.leader or [])[1:], strict=False):
                vx, vy = v[0] - u[0], v[1] - u[1]
                l2 = vx * vx + vy * vy
                t = 0.0 if l2 == 0 else ((q.x - u[0]) * vx + (q.y - u[1]) * vy) / l2
                t = max(0.0, min(1.0, t))
                if math.hypot(u[0] + t * vx - q.x, u[1] + t * vy - q.y) < 5 - 1e-6:
                    out["leader_near_dot"] += 1
        if abs((box[0] + box[2]) / 2 - p.x) > 2.5 * p.h + 0.25 * p.h + 1e-6:
            out["too_far"] += 1
        for j in range(i + 1, len(peaks)):
            b = placed[j]
            if b is None or b.rot != 90:
                continue
            ci, cj = (box[0] + box[2]) / 2, (b.box[0] + b.box[2]) / 2
            if (peaks[i].x - peaks[j].x) * (ci - cj) < -0.5 * abs(peaks[i].x - peaks[j].x):
                if (peaks[i].x - peaks[j].x > 0 and ci < cj - 0.5) or (
                    peaks[i].x - peaks[j].x < 0 and ci > cj + 0.5
                ):
                    out["order"] += 1
            if box[0] < b.box[2] and b.box[0] < box[2]:
                gap = max(b.box[1] - box[3], box[1] - b.box[3])
                if gap < 0.8 * p.h / 1.3 - 1e-6:
                    out["end_to_end"] += 1
    return out


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_no_label_reads_as_another_peaks(case: dict[str, Any]) -> None:
    ink = InkIndex([p[0] for p in case["ink"]], [p[1] for p in case["ink"]])
    legend = tuple(case["legend"]) if case["legend"] else None
    obstacles = tuple(tuple(r) for r in case.get("obstacles", []))
    scene = Scene(frame=tuple(case["frame"]), ink=ink, legend=legend, obstacles=obstacles)  # type: ignore[arg-type]
    peaks = [Peak(*p) for p in case["peaks"]]
    _how, placed = place_set(peaks, scene)
    assert reading_violations(peaks, placed, scene.obstacles) == {
        "leader_near_dot": 0,
        "box_on_dot": 0,
        "too_far": 0,
        "order": 0,
        "end_to_end": 0,
        "on_obstacle": 0,
    }


def test_two_dots_on_top_of_each_other_label_the_stronger_and_leave_the_weaker_out() -> None:
    case = next(c for c in CASES if "two dots" in c["name"])
    ink = InkIndex([p[0] for p in case["ink"]], [p[1] for p in case["ink"]])
    scene = Scene(frame=tuple(case["frame"]), ink=ink)  # type: ignore[arg-type]
    peaks = [Peak(*p) for p in case["peaks"]]
    _how, placed = place_set(peaks, scene)
    assert placed[0] is not None  # the stronger of the two
    assert placed[1] is None  # the weaker, 3 px beside it
    assert placed[2] is not None
    assert placed[3] is not None


def test_an_obstacle_outside_the_frame_costs_nothing() -> None:
    """A table beside or below the plot is an obstacle that no label can meet."""
    for case in CASES:
        ink = InkIndex([p[0] for p in case["ink"]], [p[1] for p in case["ink"]])
        legend = tuple(case["legend"]) if case["legend"] else None
        frame = tuple(case["frame"])
        peaks = [Peak(*p) for p in case["peaks"]]
        plain = Scene(frame=frame, ink=ink, legend=legend)  # type: ignore[arg-type]
        beside = Scene(
            frame=frame,  # type: ignore[arg-type]
            ink=ink,
            legend=legend,  # type: ignore[arg-type]
            obstacles=(
                (frame[2] + 10, 0, frame[2] + 200, 400),
                (0, frame[3] + 5, 700, frame[3] + 90),
            ),  # type: ignore[index]
        )
        a, b = place_set(peaks, plain), place_set(peaks, beside)
        assert a[0] == b[0]
        assert [x and x.box for x in a[1]] == [x and x.box for x in b[1]]
