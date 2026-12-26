"""What a finished page of panels could not show, said in one short line with the way out:
the axes that lost their title, a part of it or their numbers, and the width at which all of it
has room.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from typing import Any

from quantized.calc.figure_page_frames import same_frame

__all__ = [
    "left_out_note",
    "numbers_left_out",
    "title_cut",
    "title_out",
    "title_shown",
    "title_wanted",
    "titles_left_out",
]

Axis = tuple[int, str]  # the panel's place in the list, "x" or "y"


def title_shown(fig: Any, which: str, text: str) -> bool:
    """Whether some panel's ``which`` title reads ``text``: that quantity is on the page."""
    for ax in fig.axes:
        label = getattr(ax, f"{which}axis").label
        said = " ".join(str(label.get_text()).split())
        if ax.get_visible() and label.get_visible() and said == " ".join(text.split()):
            return True
    return False


def title_wanted(axis: Any) -> str:
    """The title ``axis`` should show and does not, or ""."""
    label = axis.label
    text = str(label.get_text())
    if not text.strip():
        return str(getattr(axis, "_qz_title", ""))
    return "" if label.get_visible() else text


def title_cut(axis: Any, whole: str) -> None:
    """Remember the ``whole`` title of ``axis``, of which only a part is shown now."""
    axis._qz_whole_title = getattr(axis, "_qz_whole_title", None) or whole


def titles_cut(fig: Any, axes: Sequence[Any]) -> list[Axis]:
    """Every axis that shows only a part of its title."""
    out = []
    for i, ax in enumerate(axes):
        for own in (ax, *(o for o in fig.axes if o not in axes and same_frame(o, ax))):
            for which in ("x", "y"):
                axis = getattr(own, f"{which}axis")
                whole = " ".join(str(getattr(axis, "_qz_whole_title", "")).split())
                now = " ".join(str(axis.label.get_text()).split())
                if whole and now and now != whole and axis.label.get_visible():
                    out.append((i, which))
        if any(getattr(t, "_qz_cut_on", None) is ax for t in fig.texts):
            out.append((i, "y"))  # the one title of a stack (figure_shared_title)
    return out


def title_out(axis: Any) -> None:
    """Take the title of ``axis`` off the page and remember it."""
    axis._qz_title = getattr(axis, "_qz_whole_title", None) or axis.label.get_text()
    axis.label.set_text("")


def titles_left_out(fig: Any, axes: Sequence[Any]) -> list[Axis]:
    """Every axis whose title stands nowhere on the finished page."""
    out = []
    for i, ax in enumerate(axes):
        twins = [o for o in fig.axes if o not in axes and same_frame(o, ax)]
        for own in (ax, *twins):
            for which in ("x", "y"):
                text = title_wanted(getattr(own, f"{which}axis"))
                if text.strip() and not title_shown(fig, which, text):
                    out.append((i, which))
    return out


def numbers_left_out(
    fig: Any, axes: Sequence[Any], given: Mapping[Any, tuple[str, int]] | None = None
) -> list[Axis]:
    """Every axis whose numbers the band rule or the guard took away, for want of room. ``given``
    (``figure_page_judge.axis_names``): how many each axis had; one that had none lost none."""
    plan = getattr(fig, "qz_band_plan", None)
    out: set[Axis] = set()
    if plan is not None:
        for i in range(min(len(axes), len(plan.x_drop))):
            for which, drop in (("x", plan.x_drop[i]), ("y", plan.y_drop[i])):
                if drop & 1:  # figure_page_bands.DROP_TICKS
                    out.add((i, which))
    for ax, which in getattr(fig, "qz_guard_numbers", ()):
        out |= {(i, which) for i, own in enumerate(axes) if own is ax}
    return sorted(a for a in out if given is None or given.get((a[0], 0, a[1]), ("", 0))[1])


def _panels(at: Iterable[Axis], names: Sequence[str]) -> str:
    """``x of panel 2, y of panels 3, 4``."""
    said = []
    for which in ("x", "y"):
        found = list(dict.fromkeys(names[i] for i, w in at if w == which))
        if found:
            said.append(f"{which} of panel{'s' if len(found) > 1 else ''} {', '.join(found)}")
    return ", ".join(said)


def left_out_note(
    fig: Any,
    axes: Sequence[Any],
    names: Sequence[str],
    width: float | None = None,
    fits_at: Callable[[], float | None] | None = None,
    given: Mapping[Any, tuple[str, int]] | None = None,
    placed: bool = False,
) -> list[str]:
    """One line for the page, or nothing. ``width``: of the page, in inches; ``fits_at``: the
    width at which all of it has room, None where no width is known to do it (nor is one for an
    inset, whose room is a part of its own panel). ``placed``: the panels are where a user put them,
    so they can be moved."""
    axes = axes[: len(names)]
    titles, numbers = titles_left_out(fig, axes), numbers_left_out(fig, axes, given)
    short = titles_cut(fig, axes)
    parts = []
    if titles:
        many = "s" if len(titles) > 1 else ""
        parts.append(f"{len(titles)} axis title{many} ({_panels(titles, names)})")
    if numbers:
        many = f"{len(numbers)} axes" if len(numbers) > 1 else "1 axis"
        parts.append(f"the numbers of {many} ({_panels(numbers, names)})")
    said = f"{' and '.join(parts)} left out" if parts else ""
    if short:
        many = "s" if len(short) > 1 else ""
        cut = f"{len(short)} axis title{many} ({_panels(short, names)}) cut short"
        said = f"{said}, {cut}" if said else cut
    if not said:
        return []
    size = "at this size" if width is None else f"at {width:.3g} in"
    insets = getattr(fig, "qz_page_axes", ((), ()))[1]
    inset = any(i < len(insets) and insets[i] for i, _ in (*titles, *short, *numbers))
    fits = fits_at() if fits_at is not None and not inset else None
    one = len(titles) + len(short) == 1 and not numbers
    way = f" {'It fits' if one else 'They fit'} at {fits:.3g} in." if fits else ""
    if placed:
        way = " Move the panels apart or make them smaller to show more."
    return [f"{said[0].upper()}{said[1:]} {size}.{way or ' A larger page has more room.'}"]
