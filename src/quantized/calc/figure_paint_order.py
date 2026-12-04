"""The export paints the curves in the order the screen does (fix(export): paint order).

On the screen a later curve covers an earlier one, whatever it is (uPlot paints series ``k`` after
series ``k - 1``: its fill, its line, its symbols). matplotlib paints by layer first: areas and
bars (``zorder`` 1), then lines (2), then points (3), and by the order they were added only inside
a layer. So a bar curve moved after a line hid the line on screen but not in the file, and an area
over a line the same. The rule here, per axes:

* the marks of curve ``k`` lie over all marks of the curves before it: curve ``k`` is given
  ``zorder`` ``2 + k * step`` (a small step inside the band between the lines and the points, so
  everything placed at a fixed zorder elsewhere keeps its place: the grid at 1.5, text at 3, the
  legend at 5), a curve's fill, bars or area a third of a step below its line, so its own parts
  keep their screen order (fill, line, symbols);
* the parts the screen paints over EVERY curve (uPlot's ``draw`` hooks run after the series:
  error bars, the ticks of a rug, the glyph-text symbols) stand at the top of the band;
* ``step`` is 0.001 up to 450 curves and ``0.45 / n`` beyond, so the band never reaches 2.45;
* a figure whose curves are all plain lines, or all plain bars, is not touched at all (they are
  already painted in the order they were added: the PNG is byte-identical). Any mix, and any area
  (its fill is under its own line today, the screen paints the fill before it), is ordered.

Each axes is ordered on its own: a twin (Y2, Y3 and further) is painted whole over the axes it
shares X with, which is the one thing here that cannot follow the screen when the curves of two
axes are interleaved (said in the PR). Pure layer: matplotlib objects only through duck typing.
"""

from __future__ import annotations

from typing import Any

__all__ = ["BAND_TOP", "CurveOrder", "curve_step", "curve_zorder"]

#: The curves live in [2, BAND_TOP); error bars, rugs and glyph texts stand just above them.
BAND_TOP = 2.45
TOP = 2.5
MAX_STEP = 0.001
_FILL_SHARE = 0.3  # a curve's own fill / bars, in steps, below its line


def curve_step(n: int) -> float:
    """The zorder step between neighbouring curves: 0.001, or less with more than 450 of them."""
    return min(MAX_STEP, (BAND_TOP - 2.0) / max(n, 1))


def curve_zorder(k: int, n: int) -> float:
    """The zorder of the line of curve ``k`` of ``n``."""
    return 2.0 + k * curve_step(n)


class CurveOrder:
    """Collects the artists each curve of one axes adds and, once, puts them in the screen's order.

    Call :meth:`mark` at the top of every curve of the loop (it closes the curve before) and
    :meth:`close` after the last one; call :meth:`apply` when everything of the series is drawn
    (error bars included).
    """

    def __init__(self, ax: Any) -> None:
        self._real = getattr(ax, "real", ax)  # a turned plot keeps its artists in the real axes
        self._seen: set[int] = set()
        self._open = False
        self.groups: list[list[Any]] = []

    def _children(self) -> list[Any]:
        return list(self._real.get_children())

    def mark(self) -> None:
        """Close the previous curve and open the next."""
        self.close()
        self._seen = {id(a) for a in self._children()}
        self._open = True

    def close(self) -> None:
        if self._open:
            self.groups.append([a for a in self._children() if id(a) not in self._seen])
            self._open = False

    def _mixed(self) -> bool:
        """Does any curve need ordering? Plain lines only, or plain bars only, are painted in the
        order they were added already; a mix, or an area (a fill under its own line), is not."""
        layers = [
            frozenset(z for z in (float(a.get_zorder()) for a in g) if z in (1.0, 2.0))
            for g in self.groups
        ]
        layers = [x for x in layers if x]
        plain = (frozenset({2.0}), frozenset({1.0}))
        return len(set(layers)) > 1 or any(x not in plain for x in layers)

    def apply(self) -> bool:
        """Order the curves; ``False`` (nothing touched) for a figure that needs none."""
        self.close()
        n = len(self.groups)
        if n < 2 or not self._mixed():
            return False
        step = curve_step(n)
        for k, group in enumerate(self.groups):
            line = curve_zorder(k, n)
            for art in group:
                z = float(art.get_zorder())
                if z < 2.0:
                    art.set_zorder(line - _FILL_SHARE * step)  # its fill or bars: under its line
                elif z == 2.0:
                    art.set_zorder(line)
                elif z < 3.0:
                    art.set_zorder(TOP)  # glyph texts and the like: over every curve, as on screen
        self._lift_over_curves()
        return True

    def _lift_over_curves(self) -> None:
        """Error bars and rugs are added after the curves and painted over all of them on screen."""
        kept = {id(a) for g in self.groups for a in g}
        for art in self._children():
            if id(art) in kept:
                continue
            gid = str(art.get_gid() or "")
            if gid.startswith(("rug", "series-rug-")) and float(art.get_zorder()) == 2.0:
                art.set_zorder(TOP)
        for cont in self._real.containers:
            if type(cont).__name__ != "ErrorbarContainer":
                continue
            for art in _flat(cont):
                if art is not None and float(art.get_zorder()) <= 2.0:
                    art.set_zorder(TOP)


def _flat(container: Any) -> list[Any]:
    out: list[Any] = []
    for part in container:
        if isinstance(part, (tuple, list)):
            out.extend(part)
        else:
            out.append(part)
    return out
