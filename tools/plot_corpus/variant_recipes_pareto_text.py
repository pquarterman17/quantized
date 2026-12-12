"""Text-size variants of the Stat Pareto page (``pareto-text-sizes`` lane, F-995 and later).

``pareto_looks`` (F-904) set every size of layer 1 through the format tree and left layer 2
alone, so it could not say which object holds which size. This family moves ONE size per
variant, in ONE layer, through LabTalk (``layer.x.label.pt`` / ``layer.y.label.pt`` /
``layer.y2.label.pt`` for the tick numbers of a side, ``xb`` / ``xt`` / ``yl`` / ``yr``
``.fsize`` for an axis title) and the format tree (the plot title), and reads back every size
of both layers for every variant, so a variant that moves a byte it should not (the negative
controls: a hidden object's size, the other layer) is visible. Sizes are all distinct per
variant so the changed byte is attributable; ``*_tiny`` and ``*_huge`` reach both ends.

The Pareto page (``plot_paretoraw``) has two layers: layer 1 the bars with the left axis and
the plot title, layer 2 the cumulative line with the right axis (``yr``, titled
"Cumulative Frequency" when the column says so).
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

PAGE_TITLE = "Page/Layers/All/PageTitle/Font/Size"
_TICKS = ("layer.x.label.pt", "layer.y.label.pt", "layer.y2.label.pt", "layer.x2.label.pt")
_TITLES = ("xb.fsize", "xt.fsize", "yl.fsize", "yr.fsize")


def _on(layer: int, *steps: str) -> tuple[str, ...]:
    return (f"page.active = {layer};", *steps)


def _reads() -> tuple[Read, ...]:
    out: list[Read] = []
    for layer in (1, 2):
        for expr in (*_TICKS, *_TITLES):
            key = f"l{layer}_{expr.replace('layer.', '').replace('.label.pt', '_tick')}"
            out.append(
                Read(
                    key.replace(".fsize", "_title"), "n", f"0; page.active = {layer}; __d = {expr}"
                )
            )
    out.append(Read("l1_page_title", "fmt", f"-1|{PAGE_TITLE}"))
    out.append(Read("l2_page_title", "fmt", f"1:-1|{PAGE_TITLE}"))
    return tuple(out)


PARETO_TEXT = Family(
    "pareto_text",
    DataSpec("labels", 1),
    ("plot_paretoraw irng:=[{book}]1!(1) dest:=graph;",),
    (
        Variant(
            "control", note="control: ParetoRaw as plotted (ticks 14, titles 16, plot title 20)"
        ),
        Variant("l1_x_tick", steps=_on(1, "layer.x.label.pt = 22;"), note="layer 1 bottom tick 22"),
        Variant("l1_y_tick", steps=_on(1, "layer.y.label.pt = 20;"), note="layer 1 left tick 20"),
        Variant(
            "l1_y2_tick",
            steps=_on(1, "layer.y2.label.pt = 19;"),
            note="layer 1 right tick 19 (hidden)",
        ),
        Variant(
            "l2_y_tick",
            steps=_on(2, "layer.y.label.pt = 18;"),
            note="layer 2 left tick 18 (hidden)",
        ),
        Variant(
            "l2_y2_tick",
            steps=_on(2, "layer.y2.label.pt = 24;"),
            note="layer 2 right tick 24 (drawn)",
        ),
        Variant(
            "l2_x_tick",
            steps=_on(2, "layer.x.label.pt = 17;"),
            note="layer 2 bottom tick 17 (hidden)",
        ),
        Variant(
            "l1_yl_title", steps=_on(1, "yl.fsize = 24;"), note="layer 1 left title 24 (drawn)"
        ),
        Variant(
            "l1_xb_title", steps=_on(1, "xb.fsize = 28;"), note="layer 1 bottom title 28 (hidden)"
        ),
        Variant(
            "l1_xt_title", steps=_on(1, "xt.fsize = 22;"), note="layer 1 top title 22 (blank text)"
        ),
        Variant(
            "l2_yr_title", steps=_on(2, "yr.fsize = 26;"), note="layer 2 right title 26 (drawn)"
        ),
        Variant(
            "l2_yl_title", steps=_on(2, "yl.fsize = 30;"), note="layer 2 left title 30 (hidden)"
        ),
        Variant(
            "page_title",
            steps=("fmt -1 Page/Layers/All/PageTitle/Font/Size 30",),
            note="plot title 30",
        ),
        Variant(
            "page_title_tiny",
            steps=("fmt -1 Page/Layers/All/PageTitle/Font/Size 6",),
            note="plot title 6",
        ),
        Variant(
            "page_title_huge",
            steps=("fmt -1 Page/Layers/All/PageTitle/Font/Size 72",),
            note="plot title 72",
        ),
        Variant(
            "ticks_tiny",
            steps=_on(1, "layer.x.label.pt = 6;", "layer.y.label.pt = 6;")
            + _on(2, "layer.y2.label.pt = 6;"),
            note="every drawn tick size 6",
        ),
        Variant(
            "ticks_huge",
            steps=_on(1, "layer.x.label.pt = 48;", "layer.y.label.pt = 48;")
            + _on(2, "layer.y2.label.pt = 48;"),
            note="every drawn tick size 48",
        ),
        Variant(
            "titles_tiny",
            steps=_on(1, "yl.fsize = 6;") + _on(2, "yr.fsize = 6;"),
            note="drawn axis titles 6",
        ),
        Variant(
            "titles_huge",
            steps=_on(1, "yl.fsize = 60;") + _on(2, "yr.fsize = 60;"),
            note="drawn axis titles 60",
        ),
        Variant(
            "all_together",
            steps=_on(1, "layer.x.label.pt = 11;", "layer.y.label.pt = 13;", "yl.fsize = 21;")
            + _on(2, "layer.y2.label.pt = 17;", "yr.fsize = 23;")
            + ("fmt -1 Page/Layers/All/PageTitle/Font/Size 33",),
            note="every drawn size at once, all distinct",
        ),
    ),
    _reads(),
    "Pareto text sizes, one per variant and layer (F-995)",
)

FAMILIES_I: tuple[Family, ...] = (PARETO_TEXT,)
