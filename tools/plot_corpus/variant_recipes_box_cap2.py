"""What sets the automatic whisker cap of a box (ledger F-1485 and following).

F-1452 measured the unset ``Lines/WhiskerCapsLength`` at 12 percent of the box width on Origin's own
Box specimens, 15 to 17 percent on corpus pages (mcm Graph124 / Graph7). This family changes ONE
thing from the plain Box template (three columns, ``dist`` data) and records the page / layer size
and the box width Origin reports; the pictures give the cap in pixels (``box_cap_measure.py``).

Groups: ``size`` (page and layer), ``width`` (box width percent), ``look`` (box style, box type,
whisker range, outliers, mean symbol), ``count`` (number of columns).
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

_G = "Page/Layers/All/Groups/All/BoxChart"
_UNSET = "-1.23456789e-300"
_AUTO = f"fmt 0:0 {_G}/Lines/WhiskerCapsLength {_UNSET}"
_SIZES = (
    Read("page_w", "n", "page.width"),
    Read("page_h", "n", "page.height"),
    Read("layer_w", "n", "layer.width"),
    Read("layer_h", "n", "layer.height"),
    Read("layer_l", "n", "layer.left"),
    Read("layer_t", "n", "layer.top"),
    Read("page_unit", "n", "page.unit"),
    Read("layer_unit", "n", "layer.unit"),
)


def _v(name: str, *steps: str, ny: int | None = None, note: str = "") -> Variant:
    return Variant(name, steps=(_AUTO, *steps), ny=ny, note=note or name)


def _lbox(key: str, val: float) -> str:
    return f"lbox {key}={val:g}"


BOX_CAP2 = Family(
    "box_cap2",
    DataSpec("dist", 3),
    ("worksheet -p 206 Box;",),
    (
        _v("control", note="the Box template, cap automatic"),
        _v("page_w150", "page.width=page.width*1.5;"),
        _v("page_h150", "page.height=page.height*1.5;"),
        _v("page_w60", "page.width=page.width*0.6;"),
        _v("layer_w60", "layer.width=layer.width*0.6;"),
        _v("layer_h60", "layer.height=layer.height*0.6;"),
        _v("layer_w60_h60", "layer.width=layer.width*0.6; layer.height=layer.height*0.6;"),
        _v("scale_all_150",
           "page.width=page.width*1.5; page.height=page.height*1.5;"
           " layer.width=layer.width*1.5; layer.height=layer.height*1.5;"),
        _v("bw_25", f"fmt 0:0 {_G}/BoxWidth 25"),
        _v("bw_75", f"fmt 0:0 {_G}/BoxWidth 75"),
        _v("bw_100", f"fmt 0:0 {_G}/BoxWidth 100"),
        *(_v(f"box_style_{n}", _lbox("BoxChart/BoxStyle", n)) for n in (0, 2, 3, 4)),
        *(_v(f"box_type_{n}", _lbox("BoxChart/BoxType", n)) for n in (1, 2, 3, 4, 5)),
        *(
            _v(f"whisker_range_{n}", _lbox("BoxChart/WhiskerRange", n))
            for n in (0, 1, 2, 4, 5, 7, 8)
        ),
        _v("outliers_off", _lbox("BoxChart/Outliers", 0)),
        _v("mean_sym_12", _lbox("Percentile/EnableMean", 1), _lbox("Percentile/Size", 12)),
        _v("mean_sym_4", _lbox("Percentile/EnableMean", 1), _lbox("Percentile/Size", 4)),
        _v("n1", ny=1),
        _v("n2", ny=2),
        _v("n5", ny=5),
        _v("n8", ny=8),
        _v("n5_bw25", f"fmt 0:0 {_G}/BoxWidth 25", ny=5),
        *(_v(f"capw_{w}", f"fmt 0:0 {_G}/Lines/WhiskerCapsWidth {w}") for w in (2, 3, 5, 8)),
        _v("capw_3_bw25", f"fmt 0:0 {_G}/Lines/WhiskerCapsWidth 3", f"fmt 0:0 {_G}/BoxWidth 25"),
        _v("capw_3_bw100", f"fmt 0:0 {_G}/Lines/WhiskerCapsWidth 3", f"fmt 0:0 {_G}/BoxWidth 100"),
        _v("explicit_12", f"fmt 0:0 {_G}/Lines/WhiskerCapsLength 12"),
    ),
    (
        Read("cap", "fmt", f"0:0|{_G}/Lines/WhiskerCapsLength"),
        Read("box_width", "fmt", f"0:0|{_G}/BoxWidth"),
        Read("box_style", "lbox", "BoxChart/BoxStyle"),
        Read("box_type", "lbox", "BoxChart/BoxType"),
        Read("whisker_range", "lbox", "BoxChart/WhiskerRange"),
        *_SIZES,
    ),
    "Box, whisker cap automatic: page, layer, box width, style, type, whisker range, group count",
)

FAMILIES_CAP2: tuple[Family, ...] = (BOX_CAP2,)
