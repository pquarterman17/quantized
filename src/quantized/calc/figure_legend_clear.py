"""Where a legend after the first stands when it would cover an earlier legend (export half).

Boxes in, offsets out: the first box (an earlier legend, or the first legend itself) never
moves; each later box that overlaps a box before it moves RIGHT until it is clear, if it then
still fits inside the frame, otherwise DOWN below that box (back at its own left). The stored
place never changes. Pixels, y down. The canvas's twin is ``frontend/src/lib/legendClear.ts``:
the same arithmetic, pinned by ``tests/fixtures/wire/legend_clear.json``, which a vitest and a
pytest both read. A plot with one legend has one box and gets ``(0, 0)``. Pure layer.
"""

from __future__ import annotations

from collections.abc import Sequence

__all__ = ["Box", "clear_offsets"]

Box = tuple[float, float, float, float]  # x, y, width, height


def _overlap(a: Box, b: Box) -> bool:
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def clear_offsets(boxes: Sequence[Box], frame: Box, gap: float) -> list[tuple[float, float]]:
    """The ``(dx, dy)`` each box moves by (the first always ``(0, 0)``)."""
    placed: list[Box] = []
    out: list[tuple[float, float]] = []
    for i, b in enumerate(boxes):
        at = b
        dx = dy = 0.0
        for _ in range(len(placed) + 2 if i > 0 else 0):
            hit = next((p for p in placed if _overlap(at, p)), None)
            if hit is None:
                break
            right = hit[0] + hit[2] + gap - b[0]
            if b[0] + right + b[2] <= frame[0] + frame[2]:
                dx = right
            else:
                dx = 0.0
                dy = hit[1] + hit[3] + gap - b[1]
            at = (b[0] + dx, b[1] + dy, b[2], b[3])
        placed.append(at)
        out.append((dx, dy))
    return out
