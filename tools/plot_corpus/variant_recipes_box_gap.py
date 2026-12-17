"""What the box Gap and Overlap are in the saved file, and how wide Origin draws the box (F-1500).

F-1490 booked ``Spacing/Gap`` and ``Overlap`` as not decoded: the plot's ``51`` chunk changes on ANY
group setting but not with the value. This family changes ONE spacing leaf of the plain Box template
(three columns, ``dist`` data) at a time, so the saved bytes of a small project can be diffed whole
and the PNG gives the drawn box width (``box_cap_measure.py``).
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

_G = "Page/Layers/All/Groups/All"
_S = f"{_G}/Spacing"


def _fmt(path: str, value: float) -> str:
    return f"fmt 0:0 {_G}/{path} {value:g}"


BOX_GAP = Family(
    "box_gap",
    DataSpec("dist", 3),
    ("worksheet -p 206 Box;",),
    (
        Variant("control", note="the Box template, nothing set"),
        Variant("gap_20", (_fmt("Spacing/Gap", 20),), note="the default value written explicitly"),
        *(Variant(f"gap_{g}", (_fmt("Spacing/Gap", g),)) for g in (0, 13, 37, 60)),
        Variant("overlap_20", (_fmt("Spacing/Overlap", 20),), note="the default, explicit"),
        *(Variant(f"overlap_{o}", (_fmt("Spacing/Overlap", o),)) for o in (0, 25, 50)),
        Variant("gap_37_overlap_25", (_fmt("Spacing/Gap", 37), _fmt("Spacing/Overlap", 25))),
        Variant("gap_0_overlap_0", (_fmt("Spacing/Gap", 0), _fmt("Spacing/Overlap", 0))),
        Variant("bw_75", (_fmt("BoxChart/BoxWidth", 75),)),
        Variant("bw_75_gap_37", (_fmt("BoxChart/BoxWidth", 75), _fmt("Spacing/Gap", 37))),
        Variant("thickness_30", (_fmt("Spacing/Thickness", 30),)),
        *(
            Variant(f"bwtype_{t}", (_fmt("BoxChart/BoxWidthParameterType", t),))
            for t in (1, 2, 5, 10)
        ),
        Variant(
            "bwtype_10_gap_37",
            (_fmt("BoxChart/BoxWidthParameterType", 10), _fmt("Spacing/Gap", 37)),
        ),
        Variant("collabel_3", (_fmt("Subgrouping/SubgroupColLabel", 3),), ny=4),
        *(
            Variant(
                f"collabel_3_ov_{o}",
                (_fmt("Subgrouping/SubgroupColLabel", 3), _fmt("Spacing/Overlap", o)),
                ny=4,
            )
            for o in (0, 40)
        ),
        Variant(
            "collabel_3_gap_0_ov_0",
            (_fmt("Subgrouping/SubgroupColLabel", 3), _fmt("Spacing/Gap", 0),
             _fmt("Spacing/Overlap", 0)),
            ny=4,
        ),
        Variant("n4_control", (_fmt("Spacing/Overlap", 20),), ny=4),
        Variant("n1_gap_37", (_fmt("Spacing/Gap", 37),), ny=1),
        Variant("n5_gap_37", (_fmt("Spacing/Gap", 37),), ny=5),
        Variant("n5_overlap_50", (_fmt("Spacing/Overlap", 50),), ny=5),
    ),
    (
        Read("gap", "fmt", f"0:0|{_S}/Gap"),
        Read("overlap", "fmt", f"0:0|{_S}/Overlap"),
        Read("thickness", "fmt", f"0:0|{_S}/Thickness"),
        Read("box_width", "fmt", f"0:0|{_G}/BoxChart/BoxWidth"),
    ),
    "Box, Gap / Overlap / BoxWidth: the bytes and the drawn box width",
)

FAMILIES_GAP: tuple[Family, ...] = (BOX_GAP,)
