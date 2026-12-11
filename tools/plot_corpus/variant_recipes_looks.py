"""Look variants of the Q-Q and Pareto pages (``qq-pareto-looks`` lane, F-900 and later).

Each variant changes ONE property against the family's control; Origin's own read-back of every
plot (colour, dash, symbol: ``oracle.json`` ``graph``) says what it applied. The decode lane then
unpacks the saved projects and diffs the objects.

Q-Q (``plot_prob``, 4 plots: Expected Value scatter, Reference Line, two bands): the colour of
the scatter, of the reference line and of one band; the reference line's dash; the legend text;
the tick label font size. Pareto (``plot_paretoraw``, 2 layers): the dash style and width of the
cumulative line and three font sizes through the format tree.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

LAYER = "Page/Layers/All"
_LEGEND = 'legend.text$ = "\\l(1) Alpha\\n\\l(2) Beta\\n\\l(3) Gamma\\n\\l(4) Delta";'

QQ_LOOKS = Family(
    "qq_looks",
    DataSpec("dist", 1),
    ("plot_prob irng:=[{book}]1!(2) option:=1 dest:=graph;",),
    (
        Variant("control", note="control: Q-Q plot as plotted"),
        Variant("sym_red", steps=("layer.plot1.color = color(220,30,30);",), note="scatter colour"),
        Variant(
            "ref_green",
            steps=("layer.plot2.color = color(30,160,60);",),
            note="reference line colour",
        ),
        Variant(
            "band_blue",
            steps=("layer.plot3.color = color(30,60,220);",),
            note="lower band colour only (plot 3)",
        ),
        Variant(
            "ref_dash",
            steps=("layer.plot = 2;", "set %C -d 2;"),
            note="reference line dash style",
        ),
        Variant("legend_text", steps=(_LEGEND,), note="legend text changed to literal words"),
        Variant(
            "tick_font",
            steps=(f"fmt -1 {LAYER}/Axes/All/Labels/All/Font/Size 22",),
            asked={"tick_size": 22.0},
            note="axis tick label font size 14 -> 22",
        ),
    ),
    (
        Read("legend_text", "fmt", f"-1|{LAYER}/Legend/Text"),
        Read("tick_size", "fmt", f"-1|{LAYER}/Axes/All/Labels/All/Font/Size"),
        Read("param_table_show", "n", "ParamTable.show"),
    ),
    "Q-Q look properties, one per variant",
)

PARETO_LOOKS = Family(
    "pareto_looks",
    DataSpec("labels", 1),
    ("plot_paretoraw irng:=[{book}]1!(1) dest:=graph;",),
    (
        Variant("control", note="control: ParetoRaw as plotted"),
        Variant(
            "line_dash",
            steps=("page.active = 2;", "layer.plot = 1;", "set %C -d 2;"),
            note="cumulative line dash style",
        ),
        Variant(
            "line_wide",
            steps=("page.active = 2;", "layer.plot = 1;", "layer.plot1.linewidth = 3;"),
            note="cumulative line width",
        ),
        Variant(
            "tick_font",
            steps=(f"fmt -1 {LAYER}/Axes/All/Labels/All/Font/Size 22",),
            asked={"tick_size": 22.0},
            note="tick label font size 14 -> 22",
        ),
        Variant(
            "axis_title_font",
            steps=(f"fmt -1 {LAYER}/Axes/All/Titles/All/Font/Size 24",),
            asked={"axis_title_size": 24.0},
            note="axis title font size 16 -> 24",
        ),
        Variant(
            "page_title_font",
            steps=(f"fmt -1 {LAYER}/PageTitle/Font/Size 30",),
            asked={"page_title_size": 30.0},
            note="plot title font size 20 -> 30",
        ),
    ),
    (
        Read("tick_size", "fmt", f"-1|{LAYER}/Axes/All/Labels/All/Font/Size"),
        Read("axis_title_size", "fmt", f"-1|{LAYER}/Axes/All/Titles/All/Font/Size"),
        Read("page_title_size", "fmt", f"-1|{LAYER}/PageTitle/Font/Size"),
    ),
    "Pareto look properties, one per variant",
)

FAMILIES_F: tuple[Family, ...] = (QQ_LOOKS, PARETO_LOOKS)
