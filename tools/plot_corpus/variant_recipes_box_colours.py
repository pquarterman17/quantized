"""Per-box COLOUR specimens (lane box-colours, ledger F-955 and the rows after it).

A box layer of three boxes, one setting per specimen: plots drawn independent (``layer -u``, each
plot states its own fill and border, ``BoxPlots/All``) or in a group (``Groups/All``), a colour
set on every plot, on one plot, on the group, or the group's own increment. Every specimen reads
the fill and border of each plot back, saves the project (the records are diffed after unpacking)
and exports its picture, so a colour drawn can be set against the colour the record holds.

Finding (2026-12-12): the group's increment arrays (``Increment/Subgroup`` / ``Stretch``) set
through a plot's tree apply without error and change nothing drawn, and the layer tree refuses the
path, so no specimen that steps a group's colours can be built this way (F-545, F-626 stay open).
"""

from __future__ import annotations

import base64
import struct

from variant_data import DataSpec
from variant_types import Family, Read, Variant

GROUP = "Page/Layers/All/Groups/All"
LONE = "Page/Layers/All/BoxPlots/All"
FILL, BORDER = "Patterns/All/Fill/FillColor", "Patterns/All/Border/Color"
COLOURS = ("rgb:220,30,30", "rgb:30,180,60", "rgb:30,60,220")  # red, green, blue

INC = f"{GROUP}/Increment"


def arr(*head: int, n: int = 19) -> str:
    """An ``Increment`` array of the tree (``Subgroup`` / ``Stretch``: n int32, indexed by
    property: 0 = the border colour, 1 = the fill colour) as the text value a ``fmt`` step sets."""
    return "s:" + base64.b64encode(struct.pack(f"<{n}i", *(head + (0,) * (n - len(head))))).decode()


def _inc(
    name: str,
    sub: tuple[int, ...],
    stretch: tuple[int, ...],
    note: str = "",
    extra: tuple[str, ...] = (),
    at: str = "0:0",
) -> Variant:
    steps = (
        f"fmt {at} {INC}/Subgroup {arr(*sub)}",
        f"fmt {at} {INC}/Stretch {arr(*stretch)}",
        *extra,
    )
    return Variant(name, steps=steps, note=note)


READS = tuple(
    Read(f"p{i}_{what}_{where}", "fmt", f"0:{i}|{root}/{leaf}")
    for i in range(3)
    for what, leaf in (("fill", FILL), ("border", BORDER))
    for where, root in (("group", GROUP), ("lone", LONE))
)


LONE_BASE = (
    "win -a {book}; worksheet -s 2 0 2 0;",
    "worksheet -p 206 Box;",
    "plotxy iy:=[{book}]1!3 plot:=206 ogl:=[Graph1]1!;",
    "plotxy iy:=[{book}]1!4 plot:=206 ogl:=[Graph1]1!;",
)  # three plots added one at a time are independent (BoxPlots/All); ``layer -g`` groups them


def _lone(
    name: str,
    sets: tuple[tuple[str, tuple[str, ...]], ...],
    note: str = "",
    after: tuple[str, ...] = (),
) -> Variant:
    """Independent plots; ``sets`` = (leaf, one value per plot, '' = leave) applied in order."""
    steps = tuple(
        f"fmt 0:{i} {LONE}/{leaf} {c}" for leaf, cols in sets for i, c in enumerate(cols) if c
    )
    return Variant(name, base=LONE_BASE, steps=steps + after, note=note)


def _all() -> tuple[Variant, ...]:
    r, g, b = COLOURS
    return (
        Variant("control", note="three boxes, the Box template as plotted (grouped)"),
        Variant("lone", base=LONE_BASE, note="three independent plots, nothing set"),
        _lone("lone_fill_each", ((FILL, COLOURS),), "each independent plot has its own fill"),
        _lone("lone_fill_first", ((FILL, (r, "", "")),), "only the first plot set"),
        _lone("lone_border_each", ((BORDER, COLOURS),), "each independent plot has its own border"),
        _lone("lone_both_each", ((FILL, COLOURS), (BORDER, (b, r, g))), "fill and border, each"),
        _lone(
            "lone_alpha_each",
            ((FILL, COLOURS), ("Patterns/All/Transparency", ("0", "40", "80"))),
            "fill transparency differs per plot",
        ),
        _lone(
            "lone_fill_each_then_group",
            ((FILL, COLOURS),),
            "set per plot, THEN grouped (layer -g): what do the members hold?",
            after=("layer -g;",),
        ),
        Variant(
            "group_fill_head",
            steps=(f"fmt 0:0 {GROUP}/{FILL} {r}",),
            note="the group's fill set through its head: do the members follow?",
        ),
        _inc("inc_fill_a", (0, 1), (0, 1), "the fill steps (Graph82's arrays)"),
        _inc("inc_fill_b", (0, 0), (0, 1), "Stretch only"),
        _inc("inc_border_a", (2, 0), (1, 0), "the border steps (Graph3's arrays)"),
        _inc("inc_both", (1, 1), (1, 1), "fill and border step (Significance's arrays)"),
        Variant("fill_auto", steps=(f"fmt 0:0 {GROUP}/{FILL} -9",), note="head fill automatic"),
        _inc(
            "inc_fill_auto_a",
            (0, 1),
            (0, 1),
            "automatic fill, Graph82's arrays",
            (f"fmt 0:0 {GROUP}/{FILL} -9",),
        ),
        _inc(
            "inc_fill_auto_b",
            (0, 0),
            (0, 1),
            "automatic fill, Stretch only",
            (f"fmt 0:0 {GROUP}/{FILL} -9",),
        ),
        _inc(
            "inc_border_auto",
            (2, 0),
            (1, 0),
            "automatic border, Graph3's arrays",
            (f"fmt 0:0 {GROUP}/{BORDER} -9",),
        ),
        Variant(
            "group_fill_via_member",
            steps=(f"fmt 0:1 {GROUP}/{FILL} {g}",),
            note="the same set through a MEMBER plot",
        ),
    )


BOX_COLOURS = Family(
    "box_colours",
    DataSpec("box_even", 3),
    ("worksheet -p 206 Box;",),
    _all(),
    READS,
    "Box template, three columns; the colours of the boxes, one way of setting them per specimen",
    extra_trees=("0:1", "0:2"),
)

FAMILIES_H: tuple[Family, ...] = (BOX_COLOURS,)
