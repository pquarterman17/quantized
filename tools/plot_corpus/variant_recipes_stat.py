"""Recipe tables for the variant specimens, families 6-10 (statistics plots).

Base recipes are the ones wave 25 proved (``missing_type_specimens.RECIPES``).
Property paths were found by dumping the format trees of those base specimens
(``qz_tree.c``): ridgeline fills are ``Groups/All/Patterns/Above|Below/Fill``,
its overlap ``Groups/All/Spacing/Overlap``, a layer's legend ``Legend/Show``, the
Pareto columns ``Columns/AllColumns/Pattern/Fill``. LabTalk reads the axis
titles (``xb.text$``), the legend and the Q-Q ``ParamTable`` object.

The violin / paired / ridgeline BOX, DATA POINTS and BANDWIDTH switches are not
in the layer or plot format tree (FPB_ALL / FOB_ALL) and have no LabTalk
property; they are recorded ``not_exercised`` with that evidence rather than
guessed at.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

LAYER = "Page/Layers/All"
GROUP = f"{LAYER}/Groups/All"
RED = "rgb:220,30,30"
BLUE = "rgb:30,60,220"

LEGEND_READS = (
    Read("legend_exists", "n", "exist(Legend, 16)"),
    Read("legend_show_tree", "fmt", f"-1|{LAYER}/Legend/Show"),
    Read("legend_text", "fmt", f"-1|{LAYER}/Legend/Text"),
)


def _legend(name: str, show: int, note: str = "") -> Variant:
    return Variant(
        name,
        steps=(f"fmt -1 {LAYER}/Legend/Show {show}",),
        asked={"legend_show_tree": float(show)},
        note=note,
    )


_ABOVE = f"{GROUP}/Patterns/Above/Fill"
_BELOW = f"{GROUP}/Patterns/Below/Fill"
_OVERLAP = f"{GROUP}/Spacing/Overlap"
_NO_BOX = (
    "no box / data-points / bandwidth property in the layer or plot format tree "
    "(FPB_ALL, FOB_ALL) or LabTalk; not guessed"
)

RIDGELINE = Family(
    "ridgeline",
    DataSpec("ridge", 3),
    ("worksheet -p 121 ridgeline;",),
    (
        Variant("default", note="control: the ridgeline template as plotted"),
        Variant(
            "default_applied",
            steps=(f"fmt 0:0 {_OVERLAP} 0",),
            asked={"overlap": 0.0},
            note="control THROUGH the format-tree apply; diff the fmt variants against this",
        ),
        Variant(
            "fill_single",
            steps=(f"fmt 0:0 {_ABOVE}/FillColor {RED}", f"fmt 0:0 {_BELOW}/FillColor {RED}"),
            asked={"fill_above": RED, "fill_below": RED},
            note="one colour for the above- and below-baseline fills",
        ),
        Variant(
            "fill_colormap",
            not_exercised="colormap fill: the Patterns/*/Fill nodes hold only FillColor, "
            "ShadingMode/Grad* (a gradient, not a colormap) and ColorByName; no colormap node "
            "was found, and a gradient is not a colormap",
        ),
        _legend("legend_hidden", 0),
        _legend("legend_shown_applied", 1, "control for legend_hidden through the same apply"),
        Variant(
            "x_title",
            steps=('xb.text$ = "Renamed X title";',),
            asked={"x_title": "Renamed X title"},
            note="x axis title text changed (LabTalk)",
        ),
        Variant(
            "x_range",
            steps=("layer.x.from = 2;", "layer.x.to = 8;"),
            asked={"x_from": 2.0, "x_to": 8.0},
            note="x range changed",
        ),
        Variant(
            "overlap_50",
            steps=(f"fmt 0:0 {_OVERLAP} 50",),
            asked={"overlap": 50.0},
            note="ridge overlap changed",
        ),
    ),
    (
        *LEGEND_READS,
        Read("fill_above", "fmt", f"0:0|{_ABOVE}/FillColor"),
        Read("fill_below", "fmt", f"0:0|{_BELOW}/FillColor"),
        Read("overlap", "fmt", f"0:0|{_OVERLAP}"),
        Read("x_title", "s", "xb.text$"),
        Read("x_from", "n", "layer.x.from"),
        Read("x_to", "n", "layer.x.to"),
    ),
    "ridgeline: fill colour, legend, x title, x range and overlap",
)

MARGINAL = Family(
    "marginal",
    DataSpec("xy", 1),
    ("plot_marginal iy:=[{book}]1!(1:2);",),
    (
        Variant("default", note="control: Marginal_Scatter as plotted"),
        _legend("legend_hidden", 0, "layer 0 (the scatter layer) legend hidden"),
        _legend("legend_shown_applied", 1, "control for legend_hidden through the same apply"),
    ),
    LEGEND_READS,
    "marginal scatter: the legend shown and hidden",
)

_VIOLIN = DataSpec("dist", 2)
STAT_MARKS = Family(
    "stat_marks",
    _VIOLIN,
    ("worksheet -p 206 HalfViolin;",),
    (
        Variant("half_violin", note="control: half violin"),
        Variant("paired", base=("worksheet -p 206 BeforeAfter;",), note="control: paired"),
        Variant(
            "paired_lines_off",
            base=("worksheet -p 206 BeforeAfter;",),
            steps=(f"fmt 0:0 {GROUP}/BoxChart/ConnectLine/ShowDataLine 0",),
            asked={"show_data_line": 0.0},
            note="paired: the connecting data lines hidden (the one mark switch found)",
        ),
        Variant(
            "ridgeline",
            base=("worksheet -p 121 ridgeline;",),
            data=DataSpec("ridge", 3),
            note="control: ridgeline",
        ),
        *(
            Variant(f"{shape}_{what}_{state}", not_exercised=_NO_BOX)
            for shape in ("half_violin", "paired", "ridgeline")
            for what in ("box", "points")
            for state in ("shown", "hidden")
        ),
        *(
            Variant(f"{shape}_bandwidth_changed", not_exercised=_NO_BOX)
            for shape in ("half_violin", "paired", "ridgeline")
        ),
    ),
    (Read("show_data_line", "fmt", f"0:0|{GROUP}/BoxChart/ConnectLine/ShowDataLine"),),
    "half violin / paired / ridgeline controls; box, points and bandwidth not exercised",
)

_PARAM = (
    Read("param_table_exists", "n", "exist(ParamTable, 16)"),
    Read("param_table_show", "n", "ParamTable.show"),
)

QQ = Family(
    "qq",
    DataSpec("dist", 1),
    ("plot_prob irng:=[{book}]1!(2) option:=1 dest:=graph;",),
    (
        Variant("default", note="control: Q-Q plot as plotted"),
        _legend("legend_hidden", 0),
        _legend("legend_shown_applied", 1, "control for legend_hidden through the same apply"),
        Variant(
            "stats_hidden",
            steps=("ParamTable.show = 0;",),
            asked={"param_table_show": 0.0},
            note="the stats / info box (the ParamTable graphic object) hidden",
        ),
        Variant(
            "stats_shown",
            steps=("ParamTable.show = 1;",),
            asked={"param_table_show": 1.0},
            note="control for stats_hidden: shown explicitly",
        ),
    ),
    (*LEGEND_READS, *_PARAM),
    "Q-Q plot: the legend and the stats box shown and hidden",
)

_COL_FILL = f"{LAYER}/Columns/AllColumns/Pattern/Fill/FillColor"
PARETO = Family(
    "pareto",
    DataSpec("labels", 1),
    ("plot_paretoraw irng:=[{book}]1!(1) dest:=graph;",),
    (
        Variant("default", note="control: ParetoRaw as plotted"),
        Variant(
            "default_applied",
            steps=(f"fmt 0:0 {_COL_FILL} 31420186",),
            asked={"bar_fill": 31420186.0},
            note="control THROUGH the format-tree apply (re-applies the default bar fill)",
        ),
        Variant(
            "bar_red",
            steps=(f"fmt 0:0 {_COL_FILL} {RED}",),
            asked={"bar_fill": RED},
            note="bar fill colour changed",
        ),
        Variant(
            "line_red",
            steps=("page.active = 2;", "layer.plot = 1;", "layer.plot1.color = color(220,30,30);"),
            note="cumulative-line colour changed (layer 2, LabTalk)",
        ),
        Variant(
            "line_blue",
            steps=("page.active = 2;", "layer.plot = 1;", "layer.plot1.color = color(30,60,220);"),
            note="cumulative-line colour changed, second colour",
        ),
    ),
    (
        Read("bar_fill", "fmt", f"0:0|{_COL_FILL}"),
        Read("line_color_tree", "fmt", "1:0|Global/LineColor"),
    ),
    "Pareto: the bar fill colour and the cumulative-line colour",
)

FAMILIES_B: tuple[Family, ...] = (RIDGELINE, MARGINAL, STAT_MARKS, QQ, PARETO)
