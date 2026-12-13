"""Box EXTREME-outlier and text-symbol specimens (lane stat-looks, ledger F-1010 onward).

The plot group's tree holds two outlier nodes: ``Outliers/OutlierSub`` (F-925) and
``Outliers/Extreme`` (the same nine leaves). The data (``box_tiers``) has one mild outlier (15, past
1.5 x IQR) and one extreme one (40, past 3 x IQR) in every column, so a picture says which node
draws which point. Each variant changes ONE leaf of one node (plus the stated few).
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_recipes_box import GROUP
from variant_types import Family, Read, Variant

SUB = f"{GROUP}/Outliers/OutlierSub"
SUB1 = "Page/Layers/All/BoxPlots/All/Outliers/OutlierSub"  # a lone plot is no group
EXT = f"{GROUP}/Outliers/Extreme"
EXT1 = "Page/Layers/All/BoxPlots/All/Outliers/Extreme"
RED, BLUE, GREEN = "rgb:220,30,30", "rgb:30,60,220", "rgb:30,180,60"
LEAVES = ("AutoSymbol", "AutoAlpha", "Shape", "Size", "EdgeColor", "FillColor", "Fill", "SymStyle")
READS = tuple(
    Read(f"{node}_{leaf.lower()}", "fmt", f"0:0|{path}/{leaf}")
    for node, path in (("sub", SUB), ("ext", EXT))
    for leaf in LEAVES
) + (Read("sub_transparency", "fmt", f"0:0|{SUB}/Transparency"),
     Read("ext_transparency", "fmt", f"0:0|{EXT}/Transparency"))


def _v(name: str, node: str, *sets: tuple[str, str], note: str = "") -> Variant:
    return Variant(name, steps=tuple(f"fmt 0:0 {node}/{k} {v}" for k, v in sets), note=note)


_OWN = ("AutoSymbol", "0")


def _all() -> tuple[Variant, ...]:
    return (
        Variant("control", note="Box template over two columns with a mild and an extreme outlier"),
        _v("ext_auto_off", EXT, _OWN),
        _v("ext_shape_1", EXT, _OWN, ("Shape", "1")),
        _v("ext_shape_3", EXT, _OWN, ("Shape", "3")),
        _v("ext_shape_5", EXT, _OWN, ("Shape", "5")),
        _v("ext_size_8", EXT, _OWN, ("Size", "8")),
        _v("ext_size_12", EXT, _OWN, ("Size", "12")),
        _v("ext_edge_red", EXT, _OWN, ("EdgeColor", RED)),
        _v("ext_edge_green", EXT, _OWN, ("EdgeColor", GREEN)),
        _v("ext_fill_blue", EXT, _OWN, ("FillColor", BLUE)),
        _v("ext_fill_0", EXT, _OWN, ("Fill", "0"), ("EdgeColor", RED)),
        _v("ext_symstyle_1", EXT, _OWN, ("SymStyle", "1")),
        _v("ext_auto_shape_3", EXT, ("Shape", "3"), note="a shape asked while still automatic"),
        _v("ext_auto_size_12", EXT, ("Size", "12")),
        _v("ext_auto_edge_red", EXT, ("EdgeColor", RED)),
        _v("ext_transparency_50", EXT, _OWN, ("Transparency", "50")),
        _v("sub_transparency_50", SUB, _OWN, ("Transparency", "50")),
        _v("sub_shape_3", SUB, _OWN, ("Shape", "3"), note="does the mild node leave the extreme?"),
        _v("sub_edge_red", SUB, _OWN, ("EdgeColor", RED)),
        _v("sub_symstyle_1", SUB, _OWN, ("SymStyle", "1")),
        Variant(
            "both_set",
            steps=(
                f"fmt 0:0 {SUB}/AutoSymbol 0",
                f"fmt 0:0 {SUB}/Shape 3",
                f"fmt 0:0 {SUB}/EdgeColor {GREEN}",
                f"fmt 0:0 {EXT}/AutoSymbol 0",
                f"fmt 0:0 {EXT}/Shape 5",
                f"fmt 0:0 {EXT}/Size 12",
                f"fmt 0:0 {EXT}/EdgeColor {RED}",
                f"fmt 0:0 {EXT}/FillColor {BLUE}",
            ),
            note="each node its own look: which point wears which?",
        ),
        Variant(
            "sub_own_ext_auto_size",
            steps=(
                f"fmt 0:0 {SUB}/AutoSymbol 0",
                f"fmt 0:0 {SUB}/Shape 3",
                f"fmt 0:0 {SUB}/Size 8",
                f"fmt 0:0 {EXT}/Size 14",
            ),
            note="own outlier symbol, automatic extreme with its own size: which size wins?",
        ),
        Variant(
            "sub_own_ext_auto_edge",
            steps=(
                f"fmt 0:0 {SUB}/AutoSymbol 0",
                f"fmt 0:0 {SUB}/Shape 3",
                f"fmt 0:0 {SUB}/EdgeColor {GREEN}",
                f"fmt 0:0 {EXT}/EdgeColor {RED}",
            ),
            note="own outlier symbol, automatic extreme with its own edge colour",
        ),
        Variant("one_box_control", ny=1, note="ONE box (no group member): the look end to end"),
        Variant(
            "one_box_ext_own",
            steps=tuple(
                f"fmt 0:0 {EXT1}/{k} {v}"
                for k, v in (_OWN, ("Shape", "3"), ("Size", "12"), ("EdgeColor", RED),
                             ("FillColor", BLUE), ("Fill", "1"))
            ),
            ny=1,
            note="outlier automatic, extreme an own blue triangle with a red edge",
        ),
        Variant(
            "one_box_ext_auto_size",
            steps=(f"fmt 0:0 {EXT1}/Size 12",),
            ny=1,
            note="automatic extreme with its own size over the automatic diamond",
        ),
        Variant(
            "one_box_both_own",
            steps=(
                f"fmt 0:0 {SUB1}/AutoSymbol 0",
                f"fmt 0:0 {SUB1}/Shape 3",
                f"fmt 0:0 {SUB1}/EdgeColor {GREEN}",
                f"fmt 0:0 {EXT1}/AutoSymbol 0",
                f"fmt 0:0 {EXT1}/Shape 5",
                f"fmt 0:0 {EXT1}/Size 12",
                f"fmt 0:0 {EXT1}/EdgeColor {RED}",
                f"fmt 0:0 {EXT1}/Fill 0",
            ),
            ny=1,
            note="each tier its own symbol",
        ),
        Variant(
            "one_box_sub_own_ext_auto_edge",
            steps=(
                f"fmt 0:0 {SUB1}/AutoSymbol 0",
                f"fmt 0:0 {SUB1}/Shape 3",
                f"fmt 0:0 {SUB1}/EdgeColor {GREEN}",
                f"fmt 0:0 {EXT1}/EdgeColor {RED}",
            ),
            ny=1,
            note="own outlier symbol, automatic extreme with its own edge",
        ),
        Variant(
            "unrelated_whisker_width_3",
            steps=(f"fmt 0:0 {GROUP}/BoxChart/Lines/WhiskerVertLineWidth 3",),
            note="negative control",
        ),
    )


LAYER = "Page/Layers/All/Histogram"
# outlier: automatic diamond; extreme: own large red triangle, so every point says its tier
_LOOK = (
    f"fmt 0:0 {EXT}/AutoSymbol 0",
    f"fmt 0:0 {EXT}/Shape 3",
    f"fmt 0:0 {EXT}/Size 12",
    f"fmt 0:0 {EXT}/EdgeColor {RED}",
    f"fmt 0:0 {EXT}/Fill 0",
)
FENCE_READS = (
    Read("whisker_coeff", "lbox", "BoxChart/WhiskerCoeff"),
    Read("whisker_range", "lbox", "BoxChart/WhiskerRange"),
    Read("outliers", "lbox", "BoxChart/Outliers"),
)


def _coeff(name: str, k: float | None, *more: str, note: str = "") -> Variant:
    steps = (*_LOOK, *([f"lbox BoxChart/WhiskerCoeff={k:g}"] if k is not None else []), *more)
    return Variant(name, steps=steps, note=note)


FENCE = Family(
    "box_fence",
    DataSpec("box_fence", 2),
    ("worksheet -p 206 Box;",),
    (
        _coeff("coeff_1_5", None, note="default coefficient 1.5: whisker fence 15"),
        _coeff("coeff_1", 1.0, note="whisker fence 13: does the extreme fence move?"),
        _coeff("coeff_3", 3.0, note="whisker fence 21"),
        _coeff("coeff_0_5", 0.5),
    ),
    FENCE_READS + READS,
    "Box template, two mirrored columns with tail values at 14.5, 16, 20.5, 21.5 (IQR 4)",
)

BOX_EXTREME = Family(
    "box_extreme",
    DataSpec("box_tiers", 2),
    ("worksheet -p 206 Box;",),
    _all(),
    READS,
    "Box template, two columns with a mild and an extreme outlier; one leaf of the Extreme node",
)

FAMILIES_J: tuple[Family, ...] = (BOX_EXTREME, FENCE)
