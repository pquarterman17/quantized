"""Whisker cap length of a box, automatic and explicit, against the box width (ledger F-1452).

mcm Graph124 / Graph7 have ``Lines/WhiskerCapsLength`` unset (Origin's "not set" double): the cap
length is automatic. The family sets it unset and to explicit percentages, with the box width at
50 and 25, and the whisker line width at 1 / 3 / 5 pt; the pictures give the cap in pixels.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

_G = "Page/Layers/All/Groups/All/BoxChart"
_UNSET = "-1.23456789e-300"  # Origin's "not set" double (mcm Graph124 / Graph7 caps)


def _cap(name: str, cap: str, width: int | None = None, note: str = "") -> Variant:
    steps = (f"fmt 0:0 {_G}/Lines/WhiskerCapsLength {cap}",)
    if width is not None:
        steps += (f"fmt 0:0 {_G}/BoxWidth {width}",)
    return Variant(name, steps=steps, note=note or f"cap length {cap}, box width {width}")


BOX_CAP = Family(
    "box_cap",
    DataSpec("dist", 3),
    ("worksheet -p 206 Box;",),
    (
        Variant("control", note="the Box template as plotted"),
        _cap("auto", _UNSET, note="automatic cap length (the node unset)"),
        _cap("c25", "25"),
        _cap("c50", "50"),
        _cap("c100", "100"),
        _cap("auto_w50", _UNSET, 50),
        _cap("auto_w25", _UNSET, 25),
        _cap("c50_w50", "50", 50),
        _cap("c50_w25", "50", 25),
        *(
            Variant(
                f"auto_lw{w}",
                steps=(
                    f"fmt 0:0 {_G}/Lines/WhiskerCapsLength {_UNSET}",
                    f"fmt 0:0 {_G}/Lines/WhiskerVertLineWidth {w}",
                ),
                note=f"automatic cap, whisker line {w} pt",
            )
            for w in (1, 3, 5)
        ),
    ),
    (
        Read("cap", "fmt", f"0:0|{_G}/Lines/WhiskerCapsLength"),
        Read("box_width", "fmt", f"0:0|{_G}/BoxWidth"),
    ),
    "Box, three columns: whisker cap length (automatic and explicit) against the box width",
)

FAMILIES_CAP: tuple[Family, ...] = (BOX_CAP,)
