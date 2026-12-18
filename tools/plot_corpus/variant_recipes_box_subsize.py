"""Where the box ``SubgroupSize`` is saved and how wide Origin draws a sized subgroup (F-1510).

F-1503 / F-1505 left the 18 plots of three Degree-project layers (``Graph10`` / ``Graph10A`` size
2, ``Graph82`` size 3; ``SubgroupColLabel`` 0, 273-byte chunk) undrawn: their ``SubgroupSize`` is
invisible in the chunk. Each variant here changes ONLY ``Subgrouping/SubgroupSize`` (and, in the
named variants, one spacing leaf) of the plain Box template over ``box_even`` columns, so the saved
bytes can be diffed and the picture measured (``box_cap_measure.py``).
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

_G = "Page/Layers/All/Groups/All"


def _fmt(path: str, value: float) -> str:
    return f"fmt 0:0 {_G}/{path} {value:g}"


def _size(n: int) -> str:
    return _fmt("Subgrouping/SubgroupSize", n)


BOX_SUBSIZE = Family(
    "box_subsize",
    DataSpec("box_even", 4),
    ("worksheet -p 206 Box;",),
    (
        Variant("control", note="four boxes, size 0"),
        Variant("size_2", (_size(2),), note="clusters of two"),
        Variant("size_2_ov_0", (_size(2), _fmt("Spacing/Overlap", 0))),
        Variant("size_2_ov_20", (_size(2), _fmt("Spacing/Overlap", 20))),
        Variant("size_2_ov_50", (_size(2), _fmt("Spacing/Overlap", 50))),
        Variant("size_2_gap_5", (_size(2), _fmt("Spacing/Gap", 5))),
        Variant("size_2_gap_5_ov_50_bw_100", (
            _size(2), _fmt("Spacing/Gap", 5), _fmt("Spacing/Overlap", 50),
            _fmt("BoxChart/BoxWidth", 100))),
        Variant("size_2_bw_80", (_size(2), _fmt("BoxChart/BoxWidth", 80))),
        Variant("size_3", (_size(3),), ny=6, note="clusters of three"),
        Variant("size_3_ov_0", (_size(3), _fmt("Spacing/Overlap", 0)), ny=6),
        Variant("size_3_ov_50", (_size(3), _fmt("Spacing/Overlap", 50)), ny=6),
        Variant("size_3_gap_20_ov_20_bw_80", (
            _size(3), _fmt("Spacing/Gap", 20), _fmt("Spacing/Overlap", 20),
            _fmt("BoxChart/BoxWidth", 80)), ny=6),
        Variant("n6_control", ny=6, note="six boxes, size 0"),
        Variant("size_5", (_size(5),), ny=6),
    ),
    (
        Read("size", "fmt", f"0:0|{_G}/Subgrouping/SubgroupSize"),
        Read("collabel", "fmt", f"0:0|{_G}/Subgrouping/SubgroupColLabel"),
        Read("gap", "fmt", f"0:0|{_G}/Spacing/Gap"),
        Read("overlap", "fmt", f"0:0|{_G}/Spacing/Overlap"),
        Read("box_width", "fmt", f"0:0|{_G}/BoxChart/BoxWidth"),
    ),
    "Box SubgroupSize: the bytes and the drawn box width",
)

FAMILIES_SUBSIZE: tuple[Family, ...] = (BOX_SUBSIZE,)
