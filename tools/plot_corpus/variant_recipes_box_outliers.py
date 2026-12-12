"""Box OUTLIER symbol specimens (lane box-outliers, ledger F-925).

The outlier symbol lives in the plot group's tree at ``Groups/All/Outliers/OutlierSub``
(``AutoSymbol``, ``Shape``, ``Size``, ``EdgeColor``, ``FillColor``). Each variant changes ONE leaf
(or the stated few) on the plain Box template of ``variant_recipes_box`` and reads every leaf back,
so the diff of the saved bytes (after unpacking) is that setting alone.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_recipes_box import GROUP
from variant_types import Family, Read, Variant

SUB = f"{GROUP}/Outliers/OutlierSub"
SUB1 = "Page/Layers/All/BoxPlots/All/Outliers/OutlierSub"  # a lone plot is no group
RED, BLUE, GREEN = "rgb:220,30,30", "rgb:30,60,220", "rgb:30,180,60"
LEAVES = ("AutoSymbol", "Shape", "Size", "EdgeColor", "FillColor", "Fill", "SymStyle")
READS = tuple(Read(leaf.lower(), "fmt", f"0:0|{SUB}/{leaf}") for leaf in LEAVES)


def _v(name: str, *sets: tuple[str, str], note: str = "") -> Variant:
    steps = tuple(f"fmt 0:0 {SUB}/{leaf} {val}" for leaf, val in sets)
    return Variant(name, steps=steps, note=note)


_OWN = ("AutoSymbol", "0")


def _all() -> tuple[Variant, ...]:
    return (
        Variant("control", note="the Box template as plotted"),
        _v("auto_on_explicit", ("AutoSymbol", "1")),
        _v("auto_off", _OWN),
        _v("auto_on_shape_3", ("Shape", "3"), note="a shape asked while the symbol is automatic"),
        _v("auto_on_size_12", ("Size", "12")),
        _v("auto_on_edge_red", ("EdgeColor", RED)),
        _v("shape_1", _OWN, ("Shape", "1")),
        _v("shape_3", _OWN, ("Shape", "3")),
        _v("shape_5", _OWN, ("Shape", "5")),
        _v("shape_9", _OWN, ("Shape", "9")),
        _v("size_8", _OWN, ("Size", "8")),
        _v("size_12", _OWN, ("Size", "12")),
        _v("size_20", _OWN, ("Size", "20")),
        _v("edge_red", _OWN, ("EdgeColor", RED)),
        _v("edge_green", _OWN, ("EdgeColor", GREEN)),
        _v("edge_idx2", _OWN, ("EdgeColor", "2"), note="a palette index"),
        _v("fill_red", _OWN, ("FillColor", RED)),
        _v("fill_blue", _OWN, ("FillColor", BLUE)),
        _v("fill_idx3", _OWN, ("FillColor", "3")),
        _v(
            "all_set",
            _OWN,
            ("Shape", "3"),
            ("Size", "12"),
            ("EdgeColor", RED),
            ("FillColor", BLUE),
            note="the four together: independent fields?",
        ),
        _v("auto_on_fill_red", ("FillColor", RED)),
        _v("own_fill_0", _OWN, ("Fill", "0"), note="the leaf the record's byte 3 reads"),
        _v("own_fill_0_fill_red", _OWN, ("Fill", "0"), ("FillColor", RED)),
        _v("own_symstyle_1", _OWN, ("SymStyle", "1")),
        Variant(
            "own_border_red",
            steps=(
                f"fmt 0:0 {SUB}/AutoSymbol 0",
                f"fmt 0:0 {GROUP}/Patterns/All/Border/Color {RED}",
            ),
            note="own symbol, automatic colours: does the border's colour reach it?",
        ),
        Variant(
            "one_box_all_set",
            steps=tuple(
                f"fmt 0:0 {SUB1}/{leaf} {val}"
                for leaf, val in (_OWN, ("Shape", "3"), ("Size", "12"), ("EdgeColor", RED),
                                  ("FillColor", BLUE))
            ),
            ny=1,
            note="ONE box: no group member, so the page look is proven end to end",
        ),
        Variant("one_box_auto", ny=1, note="ONE box, automatic outlier symbol"),
        Variant(
            "unrelated_whisker_width_3",
            steps=(f"fmt 0:0 {GROUP}/BoxChart/Lines/WhiskerVertLineWidth 3",),
            note="negative control: a plot look that is not the outlier symbol",
        ),
        Variant(
            "unrelated_box_fill_blue",
            steps=(f"fmt 0:0 {GROUP}/Patterns/All/Fill/FillColor {BLUE}",),
            note="negative control",
        ),
    )


BOX_OUTLIERS = Family(
    "box_outliers",
    DataSpec("box_skew", 2),
    ("worksheet -p 206 Box;",),
    _all(),
    READS,
    "Box template, two columns; one outlier-symbol leaf changed per specimen",
)

FAMILIES_G: tuple[Family, ...] = (BOX_OUTLIERS,)
