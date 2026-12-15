"""Box outlier / extreme TRANSPARENCY specimens (lane box-rugs-looks, ledger F-1160 onward).

F-1010 located the transparency byte of each outlier node (`+14` outlier, `+30` extreme of the
plot's type-0x75 record) and the AutoAlpha bits of the flags word, but never drew or proved a
transparency. ONE box (no group member) over the two-tier data (a mild outlier at 15 and an
extreme one at 40): a solid, size-12 red circle per node, so the picture's pixel colour is the
alpha blend with the white page and says the transparency Origin draws. The format tree is the
setter; every leaf is read back.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_recipes_box_extreme import EXT, EXT1, SUB, SUB1
from variant_types import Family, Read, Variant

RED = "rgb:220,30,30"
LEAVES = ("AutoSymbol", "AutoAlpha", "Shape", "Size", "EdgeColor", "Fill", "Transparency")
READS = tuple(
    Read(f"{node}_{leaf.lower()}", "fmt", f"0:0|{path}/{leaf}")
    for node, path in (("sub", SUB1), ("ext", EXT1))
    for leaf in LEAVES
)


def _own(node: str) -> tuple[str, ...]:
    return tuple(
        f"fmt 0:0 {node}/{k} {v}"
        for k, v in (
            ("AutoSymbol", "0"),
            ("Shape", "1"),
            ("Size", "12"),
            ("EdgeColor", RED),
            ("Fill", "0"),
        )
    )


def _v(name: str, node: str, *sets: tuple[str, str], note: str = "") -> Variant:
    return Variant(
        name,
        steps=(*_own(node), *(f"fmt 0:0 {node}/{k} {v}" for k, v in sets)),
        ny=1,
        note=note,
    )


def _all() -> tuple[Variant, ...]:
    v = [Variant("control", ny=1, note="automatic symbols")]
    v.append(_v("sub_t0", SUB1, note="own solid red circle, transparency untouched"))
    for t in (25, 50, 75, 100):
        v.append(_v(f"sub_t{t}", SUB1, ("Transparency", str(t)), note="AutoAlpha left as is"))
    v.append(_v("sub_alpha0_t0", SUB1, ("AutoAlpha", "0"), ("Transparency", "0")))
    v.append(_v("sub_alpha0_t50", SUB1, ("AutoAlpha", "0"), ("Transparency", "50")))
    v.append(_v("sub_alpha0_t75", SUB1, ("AutoAlpha", "0"), ("Transparency", "75")))
    v.append(
        Variant(
            "sub_auto_symbol_t50",
            steps=(
                f"fmt 0:0 {SUB1}/AutoAlpha 0",
                f"fmt 0:0 {SUB1}/Transparency 50",
            ),
            ny=1,
            note="automatic symbol, transparency asked: does the diamond turn translucent?",
        )
    )
    for t in (25, 50, 75):
        v.append(_v(f"ext_t{t}", EXT1, ("Transparency", str(t))))
    v.append(_v("ext_alpha0_t50", EXT1, ("AutoAlpha", "0"), ("Transparency", "50")))
    v.append(
        Variant(
            "both_alpha0_t30_t60",
            steps=(
                *_own(SUB1),
                f"fmt 0:0 {SUB1}/AutoAlpha 0",
                f"fmt 0:0 {SUB1}/Transparency 30",
                *_own(EXT1),
                f"fmt 0:0 {EXT1}/AutoAlpha 0",
                f"fmt 0:0 {EXT1}/Transparency 60",
            ),
            ny=1,
            note="each node its own transparency: which point wears which?",
        )
    )
    v.append(
        Variant(
            "sub_alpha0_t50_ext_own_auto_alpha",
            steps=(
                *_own(SUB1),
                f"fmt 0:0 {SUB1}/AutoAlpha 0",
                f"fmt 0:0 {SUB1}/Transparency 50",
                *_own(EXT1),
            ),
            ny=1,
            note="outlier translucent; extreme an own symbol with AutoAlpha 1: which alpha?",
        )
    )
    v.append(
        Variant(
            "ext_auto_symbol_alpha0_t60_sub_alpha0_t30",
            steps=(
                *_own(SUB1),
                f"fmt 0:0 {SUB1}/AutoAlpha 0",
                f"fmt 0:0 {SUB1}/Transparency 30",
                f"fmt 0:0 {EXT1}/AutoAlpha 0",
                f"fmt 0:0 {EXT1}/Transparency 60",
            ),
            ny=1,
            note="extreme symbol automatic but its alpha own: does the 60 reach the extreme point?",
        )
    )
    own_g = tuple(
        f"fmt 0:0 {SUB}/{k} {val}"
        for k, val in (
            ("AutoSymbol", "0"),
            ("Shape", "1"),
            ("Size", "12"),
            ("EdgeColor", RED),
            ("Fill", "0"),
            ("AutoAlpha", "0"),
            ("Transparency", "50"),
        )
    )
    v.append(
        Variant(
            "group_head_alpha0_t50",
            steps=own_g,
            ny=2,
            note="TWO boxes (a group): the head states the alpha; does the member's box wear it?",
        )
    )
    v.append(
        Variant(
            "group_ext_alpha0_t60",
            steps=(
                *own_g,
                f"fmt 0:0 {EXT}/AutoSymbol 0",
                f"fmt 0:0 {EXT}/Shape 1",
                f"fmt 0:0 {EXT}/Size 12",
                f"fmt 0:0 {EXT}/EdgeColor {RED}",
                f"fmt 0:0 {EXT}/Fill 0",
                f"fmt 0:0 {EXT}/AutoAlpha 0",
                f"fmt 0:0 {EXT}/Transparency 60",
            ),
            ny=2,
            note="two boxes: outlier 50 %, extreme 60 % on the head",
        )
    )
    return tuple(v)


BOX_ALPHA = Family(
    "box_alpha",
    DataSpec("box_tiers", 1),
    ("worksheet -p 206 Box;",),
    _all(),
    READS,
    "Box template, one box with a mild and an extreme outlier; transparency of each node",
)

FAMILIES_K: tuple[Family, ...] = (BOX_ALPHA,)
