"""Box MEAN symbol specimens (lane B31, ledger F-1170 onward).

F-862 proved only a SOLID mean (``InteriorMean`` 0). The corpus stores interior 1 on 75 box layers
(Significance_boxplot, OverallError, ...) and Origin draws a white-filled circle there. ONE setting
changes per specimen on the plain Box template: the mean's interior (0 to 3), its shape, its edge
and fill colours, and the enable bit, so the picture says what each draws. The format tree is the
setter and every leaf is read back.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

_NODES = ("InteriorMean", "ShapeMean", "EdgeColor", "FillColor", "EnableMean", "Size")
READS = tuple(Read(n.lower(), "lbox", f"Percentile/{n}") for n in _NODES)


def _v(name: str, *steps: str, note: str = "") -> Variant:
    return Variant(name, steps=tuple(f"lbox Percentile/{s}" for s in steps), note=note)


def _all() -> tuple[Variant, ...]:
    out = [Variant("control", note="the Box template as plotted (mean on)")]
    out += [_v(f"interior_{n}", f"InteriorMean={n}") for n in (0, 1, 2, 3)]
    out += [_v(f"circle_interior_{n}", "ShapeMean=2", f"InteriorMean={n}") for n in (0, 1)]
    out += [_v("circle_open_edge_red", "ShapeMean=2", "InteriorMean=1", "EdgeColor=2")]
    out += [_v("circle_open_fill_red", "ShapeMean=2", "InteriorMean=1", "FillColor=2")]
    out += [_v("circle_solid_fill_red", "ShapeMean=2", "InteriorMean=0", "FillColor=2")]
    out += [
        _v(f"circle_open_fill_{name}", "ShapeMean=2", "InteriorMean=1", f"FillColor={n}")
        for name, n in (("auto", "-9"), ("17", "17"))
    ]
    out += [_v("circle_open_edge_17", "ShapeMean=2", "InteriorMean=1", "EdgeColor=17")]
    out += [
        _v(f"shape_{k}_open_fill_auto", f"ShapeMean={k}", "InteriorMean=1", "FillColor=-9")
        for k in (1, 3)
    ]
    out += [_v("mean_off", "EnableMean=0")]
    return tuple(out)


BOX_MEAN = Family(
    "box_mean",
    DataSpec("box_skew", 2),
    ("worksheet -p 206 Box;",),
    _all(),
    READS,
    "Box template, two columns; the mean symbol's interior, shape and colours, one per specimen",
)

FAMILIES_L: tuple[Family, ...] = (BOX_MEAN,)
