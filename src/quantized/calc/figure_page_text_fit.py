"""Text room on a free-placement page: where a panel's numbers and titles land, who they land on,
and what to do about it.

A free page's ``page_rect`` is the panel's PLOT AREA; its tick numbers, axis titles, offset text
(``x10^4``) and second Y axis stand outside it. Two kinds of panel meet that rule:

* a panel the user placed or resized (``PagePanel.rect_auto`` False) NEVER moves. If its text runs
  into a neighbour or off the page the page says so (:func:`text_issues`, reported through
  ``figure_warnings``) and is drawn exactly as placed;
* a panel still at the box the app gave it (``rect_auto`` True: the window sets it when it
  switches a page to free placement and clears it on the first move or resize) is FITTED: its
  frame is pulled in at the edges where its text would collide or leave the page
  (:func:`fit_auto_rects`), so the default layout never prints text on text.

Measured with matplotlib's renderer (``get_window_extent``), the same numbers the tests check.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import dataclasses
from collections.abc import Callable, Mapping, Sequence
from dataclasses import replace
from typing import Any, NamedTuple

import numpy as np

from quantized.calc.axis_typed_overlay import is_typed
from quantized.calc.figure_page_bands import BandPlan
from quantized.calc.figure_page_frames import same_frame
from quantized.calc.figure_page_judge import touching_panels
from quantized.calc.figure_page_layout import rect_inside, rect_overlaps
from quantized.calc.figure_page_left_out import left_out_note
from quantized.calc.figure_page_panel_labels import panel_label
from quantized.calc.figure_reduction import reduction

__all__ = ["fit_auto_rects", "fitted_panels", "page_text_notes", "text_issues"]

Rect = tuple[float, float, float, float]
_PAD_PX = 4.0  # air kept between two texts and between a text and the page edge
_MIN_KEEP = 0.4  # a fitted frame keeps at least this share of its box's width and height
_PASSES = 8
_Text = tuple[str, Any]  # (kind, window extent)


def _axis_texts(axis: Any, lim: tuple[float, float], kind: str, renderer: Any) -> list[_Text]:
    if not axis.get_visible():
        return []
    lo, hi = sorted(lim)
    slack = 1e-9 * abs(hi - lo)
    out: list[_Text] = []
    for tick in axis.get_major_ticks():
        if not lo - slack <= tick.get_loc() <= hi + slack:
            continue
        for t in (tick.label1, tick.label2):
            if t.get_visible() and t.get_text().strip():
                out.append((kind, t.get_window_extent(renderer)))
    for tag, t in ((kind, axis.label), ("o", axis.get_offset_text())):
        if t.get_visible() and t.get_text().strip():
            out.append((tag, t.get_window_extent(renderer)))
    return out


def panel_texts(fig: Any, axes: Sequence[Any]) -> list[list[_Text]]:
    """Per panel, every text it draws as ``("x" | "y" | "t", bbox)``: its axes' tick numbers
    (those inside the view), titles, offset texts, panel title, and those of any second Y axis
    standing in its box."""
    renderer = fig.canvas.get_renderer()
    out: list[list[_Text]] = []
    for ax in axes:
        group = [o for o in fig.axes if same_frame(o, ax)]
        texts: list[_Text] = []
        for a in group:
            texts += _axis_texts(a.xaxis, a.get_xlim(), "x", renderer)
            texts += _axis_texts(a.yaxis, a.get_ylim(), "y", renderer)
            if a.title.get_visible() and a.title.get_text().strip():
                texts.append(("t", a.title.get_window_extent(renderer)))
        out.append(texts)
    return out


def _px_rect(fig: Any, ax: Any) -> tuple[float, float, float, float]:
    bb = ax.get_window_extent(fig.canvas.get_renderer())
    return bb.x0, bb.y0, bb.x1, bb.y1


def _apart(a: Sequence[Any], b: Sequence[Any]) -> bool:
    """Frames ``a`` and ``b`` (x0, y0, x1, y1) neither overlap nor nest: an inset or a stacked
    layer is meant to cover its parent, so its text over the parent is no collision."""
    ra = (a[0], a[1], a[2] - a[0], a[3] - a[1])
    rb = (b[0], b[1], b[2] - b[0], b[3] - b[1])
    return not (rect_overlaps(ra, [rb]) or rect_inside(ra, [rb]) or rect_inside(rb, [ra]))


class _Box(NamedTuple):
    x0: float
    y0: float
    x1: float
    y1: float


def _hit(a: Any, b: Any) -> tuple[float, float]:
    """How far boxes ``a`` and ``b`` overlap across and down, in px (0 when they do not)."""
    ox = min(a.x1, b.x1) - max(a.x0, b.x0)
    oy = min(a.y1, b.y1) - max(a.y0, b.y0)
    return (ox, oy) if ox > 0.5 and oy > 0.5 else (0.0, 0.0)


def _measure(fig: Any, axes: Sequence[Any], skip: Sequence[bool]) -> dict[str, Any]:
    fig.canvas.draw()
    texts = panel_texts(fig, axes)
    frames = [_px_rect(fig, a) for a in axes]
    return {"texts": texts, "frames": frames, "skip": list(skip), "page": fig.bbox}


def _collisions(m: dict[str, Any]) -> list[tuple[int, int, str, float, float]]:
    """(panel a, panel b, direction, overlap px across, overlap px down) for every text of one
    panel on a text or frame of another, ``direction`` "h" when the frames sit side by side and
    "v" when one is above the other."""
    out: list[tuple[int, int, str, float, float]] = []
    n = len(m["frames"])
    for i in range(n):
        for j in range(i + 1, n):
            if m["skip"][i] or m["skip"][j] or not _apart(m["frames"][i], m["frames"][j]):
                continue
            fi, fj = m["frames"][i], m["frames"][j]
            sep_x = fi[2] <= fj[0] + 0.5 or fj[2] <= fi[0] + 0.5
            direction = "h" if sep_x else "v"
            best = (0.0, 0.0)
            # a text on the other panel's texts, or on the other panel's plot area itself
            mine = [*m["texts"][i], ("f", _Box(*fi))]
            theirs = [*m["texts"][j], ("f", _Box(*fj))]
            for (ki, bi), (kj, bj) in ((a, b) for a in mine for b in theirs):
                if ki == "f" and kj == "f":
                    continue
                ox, oy = _hit(bi, bj)
                if ox * oy > best[0] * best[1]:
                    best = (ox, oy)
            if best[0] > 0:
                out.append((i, j, direction, *best))
    return out


def _edge_overshoot(m: dict[str, Any], i: int) -> tuple[float, float, float, float]:
    """How far panel ``i``'s texts pass the page's left, bottom, right and top edges (px)."""
    page = m["page"]
    over = [0.0, 0.0, 0.0, 0.0]
    for _k, bb in m["texts"][i]:
        over[0] = max(over[0], page.x0 - bb.x0)
        over[1] = max(over[1], page.y0 - bb.y0)
        over[2] = max(over[2], bb.x1 - page.x1)
        over[3] = max(over[3], bb.y1 - page.y1)
    return over[0], over[1], over[2], over[3]


def _pull(
    rects: list[list[float]], i: int, edge: str, px: float, w: float, h: float, box: Sequence[Rect]
) -> None:
    """Pull edge ``edge`` (l, r, t, b) of frame ``i`` inward by ``px`` (page fractions from its
    top-left), never under ``_MIN_KEEP`` of its original box."""
    r = rects[i]
    bw, bh = box[i][2], box[i][3]
    if edge == "l":
        d = min(px / w, max(0.0, r[2] - _MIN_KEEP * bw))
        r[0] += d
        r[2] -= d
    elif edge == "r":
        r[2] -= min(px / w, max(0.0, r[2] - _MIN_KEEP * bw))
    elif edge == "t":
        d = min(px / h, max(0.0, r[3] - _MIN_KEEP * bh))
        r[1] += d
        r[3] -= d
    else:
        r[3] -= min(px / h, max(0.0, r[3] - _MIN_KEEP * bh))


def fit_auto_rects(
    rects: Sequence[Rect],
    auto: Sequence[bool],
    skip: Sequence[bool],
    build: Callable[[Sequence[Rect]], tuple[Any, Sequence[Any]]],
) -> list[Rect]:
    """The page rects (fractions of the page, top-left origin) with every ``auto`` panel's frame
    pulled in until its text no longer lands on another panel's or runs off the page; a panel that
    is not ``auto`` keeps its rect exactly. ``build(rects)`` returns the drawn figure and the
    panels' own axes in the same order; ``skip`` marks panels outside the tiling (facet cells,
    blocks) whose axes are not one frame each."""
    box = list(rects)
    cur = [list(r) for r in rects]
    fig: Any = None
    for _ in range(_PASSES):
        fig, axes = build([(r[0], r[1], r[2], r[3]) for r in cur])
        w, h = fig.bbox.width, fig.bbox.height
        m = _measure(fig, axes, skip)
        moved = False
        for i, a in enumerate(auto):
            if not a or skip[i]:
                continue
            left, bottom, right, top = _edge_overshoot(m, i)
            for edge, over in (("l", left), ("b", bottom), ("r", right), ("t", top)):
                if over > 0:
                    _pull(cur, i, edge, over + _PAD_PX, w, h, box)
                    moved = True
        for i, j, direction, ox, oy in _collisions(m):
            need = (ox if direction == "h" else oy) + _PAD_PX
            movers = [k for k in (i, j) if auto[k]]
            if not movers:
                continue
            first, second = (i, j)
            if direction == "h":
                if m["frames"][i][0] > m["frames"][j][0]:
                    first, second = j, i
                edges = (("r", first), ("l", second))
            else:  # y grows upward in px: the higher frame has the larger y
                if m["frames"][i][1] < m["frames"][j][1]:
                    first, second = j, i
                edges = (("b", first), ("t", second))
            share = need / len(movers)
            for edge, k in edges:
                if auto[k]:
                    _pull(cur, k, edge, share, w, h, box)
                    moved = True
        if not moved:
            break
    _equalize(cur, auto, skip)
    return [(r[0], r[1], r[2], r[3]) for r in cur]


def _equalize(cur: list[list[float]], auto: Sequence[bool], skip: Sequence[bool]) -> None:
    """Default boxes standing in one row get one WIDTH and in one column one HEIGHT (the narrowest
    the fit left), each pulled in evenly from both sides, so a right axis' room is taken from the
    gap beside its panel and never from the plot areas. Only boxes the app gave take part."""
    idx = [i for i in range(len(cur)) if auto[i] and not skip[i]]
    for dim, pos in ((2, 0), (3, 1)):  # width within a row, height within a column
        other, other_pos = (3, 1) if dim == 2 else (2, 0)
        group = {i: i for i in idx}

        def root(i: int, group: dict[int, int] = group) -> int:
            while group[i] != i:
                i = group[i]
            return i

        for a in idx:
            for b in idx:
                if a < b:
                    lo = max(cur[a][other_pos], cur[b][other_pos])
                    hi = min(cur[a][other_pos] + cur[a][other], cur[b][other_pos] + cur[b][other])
                    if hi - lo > 0.5 * min(cur[a][other], cur[b][other]):
                        group[root(a)] = root(b)
        for members in {root(i): [j for j in idx if root(j) == root(i)] for i in idx}.values():
            narrow = min(cur[i][dim] for i in members)
            for i in members:
                cur[i][pos] += (cur[i][dim] - narrow) / 2.0
                cur[i][dim] = narrow


def _skipped(panels: Sequence[Any]) -> list[bool]:
    return [p.facets is not None or p.block is not None for p in panels]


def fitted_panels(panels: Sequence[Any], draw: Callable[[Sequence[Any]], Any]) -> list[Any]:
    """``panels`` (every one with a ``page_rect``) with each ``rect_auto`` panel's rect fitted to
    its text; ``draw(panels)`` builds the figure for a trial set of panels."""

    def build(rects: Sequence[Rect]) -> tuple[Any, Sequence[Any]]:
        fig = draw([replace(p, page_rect=r) for p, r in zip(panels, rects, strict=True)])
        held = getattr(fig, "qz_page_axes", None)
        return fig, (held[0] if held else [])

    rects = [p.page_rect for p in panels]
    assert all(r is not None for r in rects)
    auto = [bool(p.rect_auto) for p in panels]
    fitted = fit_auto_rects([r for r in rects if r is not None], auto, _skipped(panels), build)
    return [
        replace(p, page_rect=r) if a else p for p, r, a in zip(panels, fitted, auto, strict=True)
    ]


def page_text_notes(
    fig: Any,
    panels: Sequence[Any],
    label_format: str,
    width: float | None = None,
    fits_at: Callable[[], float | None] | None = None,
    given: Mapping[Any, tuple[str, int]] | None = None,
) -> list[str]:
    """:func:`text_issues` for the finished page, panels named by their letter (or number), after
    what the page made smaller or left out (:func:`left_out_note`, which takes the last three)."""
    held = getattr(fig, "qz_page_axes", None)
    if not held or len(held[0]) != len(panels):
        return []
    names = [
        (p.label or "") if p.label is not None else panel_label(i, label_format)
        for i, p in enumerate(panels)
    ]
    names = [n if n else str(i + 1) for i, n in enumerate(names)]
    return [
        *_smaller_note(fig),
        *left_out_note(fig, held[0], names, width, fits_at, given),
        *_title_note(fig, names, panels),
        *text_issues(fig, held[0], names, _skipped(panels)),
    ]


def _title_note(fig: Any, names: Sequence[str], panels: Sequence[Any]) -> list[str]:
    """The panel titles that found no place, or a place for a part of them only
    (``figure_page_panel_titles``), in one line for the page."""
    titles = getattr(fig, "qz_panel_titles", None) or ()
    titled = [
        (n, t)
        for n, p, t in zip(names, panels, titles, strict=False)
        if str((p.panel_title or {}).get("text") or "").strip()
    ]
    said = []
    for what, found in (
        ("left off", [n for n, t in titled if t is None]),
        ("shortened", [n for n, t in titled if t is not None and t.cut]),
    ):
        if len(found) == 1:
            said.append(f"Panel {found[0]}: the panel title was {what}, there was no room.")
        elif found:
            names_ = ", ".join(found)
            said.append(f"Panels {names_}: the panel titles were {what}, there was no room.")
    return [" ".join(said)] if said else []


def tighten_text(
    fig: Any, panels: Sequence[Any], build: Callable[..., Any], floor: float, step: float
) -> Any:
    """``fig``, or the figure ``build(bands=plan)`` draws with the page's text scale lowered a
    step at a time (never under ``floor``) while panels' text still lands on each other: the band
    rule's model (bands scale with the text) is a little optimistic, the renderer has the last
    word. Frames never move."""
    skip = _skipped(panels)
    for _ in range(8):
        held = getattr(fig, "qz_page_axes", None)
        if not held or len(held[0]) != len(panels):
            return fig
        if not _collisions(_measure(fig, held[0], skip)):
            return fig
        plan = getattr(fig, "qz_band_plan", None)
        if plan is None:
            n = len(panels)
            plan = BandPlan(1.0, (0,) * n, (0,) * n, (None,) * n, (None,) * n)
        if plan.scale <= floor + 1e-9:
            return fig
        fig = build(bands=dataclasses.replace(plan, scale=max(floor, round(plan.scale - step, 2))))
    return fig


def _smaller_note(fig: Any) -> list[str]:
    """That the page's text was made smaller to fit it (``figure_page_plan``, the band rule)."""
    plan = getattr(fig, "qz_band_plan", None)
    share = plan.scale if plan is not None else 1.0
    if reduction(fig) < 1.0:  # as its numbers came out: neither rule makes them too small to read
        share = min(
            (
                float(ticks[0].label1.get_fontsize()) * reduction(fig) / was
                for axis, was in getattr(fig, "qz_full_pt", ())
                if (ticks := axis.get_major_ticks())
            ),
            default=reduction(fig),
        )
    if share >= 1.0:
        return []
    return [f"The text of this page was made smaller ({round(share * 100)} %) so that it fits."]


def text_issues(
    fig: Any, axes: Sequence[Any], names: Sequence[str], skip: Sequence[bool]
) -> list[str]:
    """One sentence per place the drawn page still has text on text, or text past the page's
    edge, each naming the panels; empty when it is clean. Panels the user placed are never moved
    to cure it, so the sentence says what to change."""
    m = _measure(fig, axes, skip)
    notes: list[str] = []
    close, past = _collisions(m), [_edge_overshoot(m, i) for i in range(len(axes))]
    # the blank rim of a text's box touches nothing: only what a reader sees is said
    pairs, cut = touching_panels(fig) if close or np.max(past, initial=0.0) > 0.5 else ((), ())
    for i, j, direction, _ox, _oy in close:
        if frozenset((i, j)) not in pairs:
            continue
        side = "side by side" if direction == "h" else "one above the other"
        notes.append(
            f"The numbers or titles of panel {names[i]} and panel {names[j]} overlap "
            f"(the panels stand {side}). Panels you placed stay where you put them: move them "
            "apart, make them smaller, or shorten the axis titles."
        )
    edges = ("left", "bottom", "right", "top")
    for i, over in enumerate(past):
        if skip[i] or i not in cut:
            continue
        for edge, px in zip(edges, over, strict=True):
            if px > 0.5:
                notes.append(
                    f"The numbers or titles of panel {names[i]} run past the page's {edge} edge "
                    "and are cut off. Panels you placed stay where you put them: move the panel "
                    "inward or make it smaller."
                )
    return notes


def _own_overlaps(m: dict[str, Any]) -> int:
    """Pairs of texts of ONE panel that sit on each other where nothing but a smaller scale can
    part them: a multiplier (``x10^4``) on another multiplier or on the panel title."""
    n = 0
    for texts in m["texts"]:
        marks = [(k, b) for k, b in texts if k in ("o", "t")]
        for a in range(len(marks)):
            for b in range(a + 1, len(marks)):
                if "o" in (marks[a][0], marks[b][0]) and _hit(marks[a][1], marks[b][1])[0] > 0:
                    n += 1
    return n


def _off_page(m: dict[str, Any]) -> int:
    return sum(
        1
        for i in range(len(m["texts"]))
        if not m["skip"][i] and any(_edge_overshoot(m, i)) and max(_edge_overshoot(m, i)) > 0.5
    )


def settle_text(
    fig: Any, panels: Sequence[Any], redo: Callable[[Any], Any], floor: float, step: float
) -> Any:
    """``fig``, or what ``redo(plan)`` draws (the whole finished page) with the text scale lowered
    a step at a time, never under ``floor``, while text lands on another panel's, on a multiplier,
    or past the page's edge. Frames never move: the placed layout is the user's."""
    skip = _skipped(panels)
    for _ in range(8):
        held = getattr(fig, "qz_page_axes", None)
        if not held or len(held[0]) != len(panels):
            return fig
        m = _measure(fig, held[0], skip)
        if not (_collisions(m) or _off_page(m) or _own_overlaps(m)):
            return fig
        plan = getattr(fig, "qz_band_plan", None)
        if plan is None:
            n = len(panels)
            plan = BandPlan(1.0, (0,) * n, (0,) * n, (None,) * n, (None,) * n)
        if plan.scale <= floor + 1e-9:
            return fig
        fig = redo(dataclasses.replace(plan, scale=max(floor, round(plan.scale - step, 2))))
    return fig


def _spot(box: Any) -> tuple[int, int, int, int]:
    return (round(box.x0), round(box.y0), round(box.x1), round(box.y1))


def hide_touching_ticks(fig: Any) -> None:
    """Where two panels' tick numbers print on one spot (the end numbers of panels that touch:
    the upper one's bottom "0" and the lower one's top "6"), leave off the later panel's, as a
    stack does. Only an overlap is touched; a page without one is unchanged."""
    held = getattr(fig, "qz_page_axes", None)
    if not held:
        return
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    items: list[tuple[int, Any, Any, bool]] = []
    own: dict[Any, list[Any]] = {}  # each further axis belongs to the panel drawn before it
    current = None
    for o in fig.axes:
        if o in held[0]:
            current = o
        else:
            own.setdefault(current, []).append(o)
    for k, ax in enumerate(held[0]):
        twins = [o for o in own.get(ax, []) if same_frame(o, ax)]
        for a in (ax, *twins):  # another panel on the same rectangle is no twin of this one
            for axis, lim in ((a.xaxis, a.get_xlim()), (a.yaxis, a.get_ylim())):
                if not axis.get_visible():
                    continue
                lo, hi = sorted(lim)
                for tick in axis.get_major_ticks():
                    if not lo <= tick.get_loc() <= hi:
                        continue
                    for lab in (tick.label1, tick.label2):
                        if lab.get_visible() and lab.get_text().strip():
                            typed = is_typed(axis, float(tick.get_loc()))
                            items.append((k, lab, lab.get_window_extent(renderer), typed))
    spots = {(k, _spot(e)) for k, _, e, _ in items}
    ends = np.array([e.extents for _, _, e, _ in items]).reshape(-1, 4)
    for a, (ka, la, ba, ta) in enumerate(items):
        rest = ends[a + 1 :]
        over = np.minimum(rest[:, 2:], ends[a, 2:]) - np.maximum(rest[:, :2], ends[a, :2])
        for b in np.flatnonzero((over > 0.5).all(axis=1)) + a + 1:
            kb, lb, bb, tb = items[b]
            if ka == kb or not lb.get_visible() or not la.get_visible():
                continue
            if _spot(ba) != _spot(bb) and (kb, _spot(ba)) in spots:
                continue  # the later panel has a number there itself: its own corner
            (la if tb and not ta else lb).set_visible(False)  # a typed number stays
