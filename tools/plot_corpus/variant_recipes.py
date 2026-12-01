"""Recipe tables for the variant specimens, families 1-5.

Each family is a base specimen plus variants that change exactly one property
from the same data. Template recipes are ``Plot.ogs`` of Origin 2026b
(``worksheet -p <type> <template>``; the ``run.section`` forms draw nothing over
COM). Property paths are format-tree paths found by dumping the tree
(``qz_tree.c``); the connect codes are ``layer.plotN.line.connect`` values
(7 = step horizontal, 8 = step vertical per decode ledger F-046 / F-129).
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

PLOT = "Page/Layers/All/Curves/All"
GROUP = "Page/Layers/All/Groups/All"
LAYER = "Page/Layers/All"

CONNECT_READS = (
    Read("line_connect", "n", "layer.plot1.line.connect"),
    Read("get_connect", "get", "l"),
)


def _connect(name: str, code: int, note: str = "") -> Variant:
    return Variant(
        name,
        steps=("layer.plot = 1;", f"layer.plot1.line.connect = {code};"),
        asked={"line_connect": float(code)},
        note=note,
    )


STEPS = Family(
    "steps",
    DataSpec("steps", 1),
    ("worksheet -p 200 line;",),
    (
        _connect("straight", 2, "control: the default straight connect"),
        _connect("step_h", 7, "Step Horizontal; ledger F-046 byte 17 = 11"),
        _connect("step_v", 8, "Step Vertical; ledger F-129 byte 17 = 12"),
        _connect("step_h_center", 9, "Step Horizontal Center; F-129 leaves bytes 9/10 unproven"),
        _connect("step_v_center", 10, "Step Vertical Center"),
        _connect("spline", 5, "negative control: a non-step curved connect (confirm in the PNG)"),
    ),
    CONNECT_READS,
    "one line plot, connect type changed",
)

_WF = f"{LAYER}/Waterfall"
_WF_READS = (
    Read("xoffset", "fmt", f"-1|{_WF}/XOffset"),
    Read("yoffset", "fmt", f"-1|{_WF}/YOffset"),
    Read("show_hidden", "fmt", f"-1|{_WF}/ShowHidden"),
    Read("inplane_z_title", "fmt", f"-1|{_WF}/InPlaneZAxisTitle"),
    # LabTalk exposes none of these as layer properties; recorded as probed.
    Read("lt_layer_xoffset", "n", "layer.xoffset"),
    Read("lt_layer_yoffset", "n", "layer.yoffset"),
    Read("lt_layer_stack", "n", "layer.stack"),
)

_WF_KEYS = {
    "XOffset": "xoffset",
    "YOffset": "yoffset",
    "ShowHidden": "show_hidden",
    "InPlaneZAxisTitle": "inplane_z_title",
}


def _wf(name: str, node: str, value: float, note: str = "") -> Variant:
    return Variant(
        name,
        steps=(f"fmt -1 {_WF}/{node} {value}",),
        asked={_WF_KEYS[node]: value},
        note=note,
    )


WATERFALL = Family(
    "waterfall",
    DataSpec("uniform", 4),
    ("worksheet -p 200 Waterfal;",),
    (
        Variant("default", note="control: Origin's own Waterfall template, default offsets"),
        _wf(
            "default_applied",
            "XOffset",
            -31.97,
            "control THROUGH the format-tree apply: re-applies the default X offset; applying a "
            "tree restyles the lines (width 0.5 -> 1.5, black), so diff the offset variants "
            "against THIS one, not against `default`",
        ),
        _wf("x_offset_a", "XOffset", -10.0),
        _wf("x_offset_b", "XOffset", -20.0),
        _wf("y_offset_a", "YOffset", -40.0),
        _wf("y_offset_b", "YOffset", -60.0),
        _wf("show_hidden", "ShowHidden", 1.0, "the layer's only other waterfall switch"),
        _wf("no_inplane_z_title", "InPlaneZAxisTitle", 0.0),
    ),
    _WF_READS,
    "Origin's Waterfall template on 4 Y columns; offsets set through the format tree",
)

BAR_READS = (Read("show_data", "fmt", f"-1|{LAYER}/Display/ShowData"),)

ONE_BAR_STACK = Family(
    "one_bar_stack",
    DataSpec("uniform", 1),
    ("worksheet -p 216 StackBar;",),
    (
        Variant("bar_1", note="stacked BAR (216), ONE Y column"),
        Variant("bar_2", ny=2, note="control: stacked bar, two columns"),
        Variant("bar_3", ny=3, note="control: stacked bar, three columns"),
        Variant(
            "column_1",
            base=("worksheet -p 213 StackColumn;",),
            note="stacked COLUMN (213), ONE Y column",
        ),
        Variant(
            "column_2",
            ny=2,
            base=("worksheet -p 213 StackColumn;",),
            note="control: stacked column, two columns",
        ),
    ),
    BAR_READS,
    "stacked bar / column with one Y column versus the multi-column controls",
)

_FILL = f"{GROUP}/Pattern/Fill/FillColor"
FLOAT_READS = (Read("fill_color", "fmt", f"0|{_FILL}"),)

FLOATING = Family(
    "floating",
    DataSpec("uniform", 3),
    ("worksheet -p 207 FloatCol;",),
    (
        Variant("col_3", note="control: floating column, 3 Y columns, default fill"),
        Variant(
            "col_3_applied",
            steps=(f"fmt 0 {_FILL} 26724605",),
            asked={"fill_color": 26724605.0},
            note="control THROUGH the format-tree apply (re-applies the default fill); the "
            "apply also enables the custom line-style list, so diff the fill variants against this",
        ),
        Variant("col_2", ny=2, note="floating column, 2 Y columns"),
        Variant("col_4", ny=4, note="floating column, 4 Y columns"),
        Variant(
            "fill_red",
            steps=(f"fmt 0 {_FILL} rgb:220,30,30",),
            asked={"fill_color": "rgb:220,30,30"},
            note="fill colour A",
        ),
        Variant(
            "fill_blue",
            steps=(f"fmt 0 {_FILL} rgb:30,60,220",),
            asked={"fill_color": "rgb:30,60,220"},
            note="fill colour B",
        ),
        Variant(
            "fill_none",
            steps=(f"fmt 0 {_FILL} -4",),
            asked={"fill_color": -4.0},
            note="no fill: colour index -4 (Origin's 'none')",
        ),
        Variant("floatbar_3", base=("worksheet -p 207 FloatBar;",), note="the FloatBar template"),
    ),
    FLOAT_READS,
    "floating column (207) with 2/3/4 Y columns, fill variants and the FloatBar template",
)

_VEC = f"{PLOT}/Vector"
VEC_READS = (
    Read("arrow_length", "fmt", f"0|{_VEC}/Length"),
    Read("arrow_angle", "fmt", f"0|{_VEC}/Angle"),
    Read("arrow_closed", "fmt", f"0|{_VEC}/ArrowHeadClose"),
    Read("line_color", "fmt", f"0|{_VEC}/Color"),
)


def _vec(name: str, node: str, key: str, value: str, asked: float | str) -> Variant:
    return Variant(name, steps=(f"fmt 0 {_VEC}/{node} {value}",), asked={key: asked})


VECTOR = Family(
    "vector",
    DataSpec("vector", 3),
    ("worksheet -p 208 vector;",),
    (
        Variant("xyam", note="control: vector XYAM (X, Y, angle, magnitude)"),
        _vec("xyam_applied", "Angle", "arrow_angle", "30", 30.0),
        Variant(
            "xyxy",
            data=DataSpec("vector_xyxy", 3, (4, 1, 4, 1)),
            base=("worksheet -p 218 VectXYXY;",),
            note="vector XYXY (X, Y, X2, Y2)",
        ),
        _vec("head_len_long", "Length", "arrow_length", "90", 90.0),
        _vec("head_angle_wide", "Angle", "arrow_angle", "60", 60.0),
        _vec("head_open", "ArrowHeadClose", "arrow_closed", "0", 0.0),
        _vec("line_red", "Color", "line_color", "rgb:220,30,30", "rgb:220,30,30"),
    ),
    VEC_READS,
    "vector XYAM / XYXY with arrowhead length, angle, open/closed head and line colour",
)

FAMILIES_A: tuple[Family, ...] = (STEPS, WATERFALL, ONE_BAR_STACK, FLOATING, VECTOR)
