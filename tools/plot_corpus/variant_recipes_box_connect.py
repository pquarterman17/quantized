"""Box "connect data points" and per-plot data-label specimens (ledger F-1230 onward).

``box_connect``: the box layer's ``BoxChart/ConnectLine/ShowDataLine`` on the Box and BeforeAfter
templates, off and on, alone and with the dots-only box type, set through the format-tree apply
and read back. The saved ``specimen.opju`` of each pair is diffed with
``tools/plot_corpus/box_connect_w63.py``: ONE bit of the plot's ``_HISTOGRAM`` flags moves
(``opju_box_connect``).

``bar_labels``: Origin's per-plot data labels (``set %C -q``) on a column, a line, a scatter and a
horizontal bar plot, off and on, so the curve record's byte 372 bit 0x10 (F-1152) is judged on
more than one project and plot type.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

GROUP = "Page/Layers/All/Groups/All"
_LINE = f"{GROUP}/BoxChart/ConnectLine/ShowDataLine"
_BA = ("worksheet -p 206 BeforeAfter;",)


def _line(
    name: str, on: int, *, base: tuple[str, ...] | None = None, dots: bool = False
) -> Variant:
    steps = (("lbox BoxChart/BoxType=1",) if dots else ()) + (f"fmt 0:0 {_LINE} {on}",)
    return Variant(name, base=base, steps=steps, asked={"show_data_line": float(on)})


BOX_CONNECT = Family(
    "box_connect",
    DataSpec("dist", 3),
    ("worksheet -p 206 Box;",),
    (
        Variant("control", note="the Box template as plotted, three columns"),
        _line("line_0", 0),
        _line("line_1", 1),
        _line("dots_line_0", 0, dots=True),
        _line("dots_line_1", 1, dots=True),
        Variant("ba_control", base=_BA, note="the BeforeAfter template as plotted"),
        _line("ba_line_0", 0, base=_BA),
        _line("ba_line_1", 1, base=_BA),
    ),
    (
        Read("show_data_line", "fmt", f"0:0|{_LINE}"),
        Read("box_type", "lbox", "BoxChart/BoxType"),
    ),
    "Box / BeforeAfter, three columns: the connect-data-points switch off and on",
)


def _label(name: str, plot: str, on: int) -> Variant:
    return Variant(
        name,
        base=(f"worksheet -p {plot};",),
        steps=(f"set %C -q {on};",),
        asked={"label": float(on)},
    )


BAR_LABELS = Family(
    "bar_labels",
    DataSpec("xy", 1),
    ("worksheet -p 203 column;",),
    (
        Variant("control", note="the column template as plotted"),
        *(
            _label(f"{kind}_{state}", plot, on)
            for kind, plot in (
                ("column", "203 column"),
                ("line", "200 line"),
                ("scatter", "201 scatter"),
                ("hbar", "215 bar"),
            )
            for state, on in (("off", 0), ("on", 1))
        ),
    ),
    (Read("label", "get", "q"),),
    "column / line / scatter / horizontal bar, one plot: per-plot data labels off and on",
)

_CONN = f"{GROUP}/BoxChart/ConnectLine"
_MAP = -12884377498  # the corpus' ocolor 0x00080066 as Origin reads it back (mcm Graph306 layer 1)
_OTHER_LIST = (
    "/wAAAQD/AAEAAP8B/wD/AQ=="  # four colours: red, green, blue, magenta (0x01BBGGRR dwords)
)
_DOTS_LINE = ("lbox BoxChart/BoxType=1", f"fmt 0:0 {_CONN}/ShowDataLine 1")


def _colour(name: str, value: float, *, other_list: bool = False, note: str = "") -> Variant:
    steps = _DOTS_LINE + (f"fmt 0:0 {_CONN}/DataPointsColor {value:.0f}",)
    if other_list:
        steps += (f"fmt 0:0 {_CONN}/DPConnLineColorListValues s:{_OTHER_LIST}",)
    return Variant(name, steps=steps, asked={"data_points_color": float(value)}, note=note)


_CCL = "Global/CustomColorList"


def _enabled(name: str, *, lists: bool, note: str) -> Variant:
    """The layer's custom colour list switched on (mcm Graph306 layer 1 has it on, F-1453)."""
    steps = _DOTS_LINE + (f"fmt 0:0 {_CONN}/DataPointsColor {_MAP:.0f}",)
    if lists:
        steps += (
            f"fmt 0:0 {_CONN}/DPConnLineColorListValues s:{_OTHER_LIST}",
            f"fmt 0:0 {_CCL}/SymbolFillColorListValues s:{_OTHER_LIST}",
        )
    steps += (f"fmt 0:0 {_CCL}/Enable 1",)
    return Variant(name, steps=steps, note=note)


BOX_CONNECT_LIST = Family(
    "box_connect_list",
    DataSpec("dist", 3),
    ("worksheet -p 206 Box;",),
    (
        Variant("control", note="the Box template as plotted, three columns"),
        _colour("colour_2", 2),
        _colour("colour_map", _MAP, note="the corpus' colour-list ocolor on the connect line"),
        _colour("colour_map_other_list", _MAP, other_list=True, note="the same, with another list"),
        _enabled("enabled_default", lists=False, note="map colour, custom colour list switched on"),
        _enabled("enabled_other", lists=True, note="the same with four-colour lists"),
    ),
    (
        Read("data_points_color", "fmt", f"0:0|{_CONN}/DataPointsColor"),
        Read("list", "fmt", f"0:0|{_CONN}/DPConnLineColorListValues"),
        Read("enable", "fmt", f"0:0|{_CCL}/Enable"),
    ),
    "Box, three columns, dots with a connect line: the line's colour as a list, with another list",
)

FAMILIES_M: tuple[Family, ...] = (BOX_CONNECT, BAR_LABELS, BOX_CONNECT_LIST)
