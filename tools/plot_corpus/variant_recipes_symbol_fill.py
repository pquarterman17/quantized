"""Symbol INTERIOR, fill colour, edge colour and edge width specimens (origin-marks, F-1800).

F-432 read the interior byte as 0 solid and 1 open and drew an open symbol with NO fill; F-691 saw
interiors 1 and 2 as "solid in the fill colour" on a specimen whose fill was grey. What Origin draws
for an open symbol depends on its FILL colour (automatic, none or a colour), so each specimen here
changes ONE of the four settings on a line + symbol plot whose thick blue line runs behind every
symbol: a symbol the line shows through has no fill, a symbol that hides it is filled.

Every variant starts from the same plot (``COMMON``: a circle of 22 pt on a 5 pt blue line). The
interior, edge colour, fill colour and edge width are set by LabTalk (``set %C -kf / -cse / -csf /
-kh``); "automatic" (-9) and "none" (-4) fill colours have no LabTalk index, so those go through the
format tree, with a control that applies the tree and changes nothing.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

_SYMBOL = "Page/Layers/All/Curves/All/Symbol"
COMMON = (
    "set %C -k 2;",
    "set %C -z 22;",
    "set %C -w 2500;",
    "set %C -c color(30,60,220);",
)
READS = (
    Read("interior", "fmt", f"0|{_SYMBOL}/Interior"),
    Read("edge_width", "fmt", f"0|{_SYMBOL}/EdgeWidth"),
    Read("fill_color", "fmt", "0|Global/SymbolFillColor"),
    Read("edge_color", "fmt", "0|Global/SymbolEdgeColor"),
    Read("lt_interior", "n", "layer.plot1.symbol.interior"),
    Read("lt_kind", "n", "layer.plot1.symbol.kind"),
    Read("lt_size", "n", "layer.plot1.symbol.size"),
)
_FILL = "fmt 0 Global/SymbolFillColor"


def _v(name: str, *steps: str, note: str = "") -> Variant:
    return Variant(name, steps=(*COMMON, *steps), note=note)


def _all() -> tuple[Variant, ...]:
    out = [_v("control", note="a solid circle, every colour automatic")]
    out += [_v(f"interior_{n}", f"set %C -kf {n};") for n in (1, 2, 3)]
    out += [_v("fill_red", "set %C -csf 2;", note="a solid symbol with a fill colour")]
    out += [_v(f"interior_{n}_fill_red", f"set %C -kf {n};", "set %C -csf 2;") for n in (1, 2, 3)]
    out += [_v("edge_red", "set %C -cse 2;")]
    out += [_v(f"interior_{n}_edge_red", f"set %C -kf {n};", "set %C -cse 2;") for n in (1, 3)]
    out += [_v("applied_control", f"{_FILL} -9", note="the tree applied, nothing changed")]
    out += [_v("fill_none", f"{_FILL} -4", note="a solid symbol, fill colour None")]
    out += [_v(f"interior_{n}_fill_none", f"set %C -kf {n};", f"{_FILL} -4") for n in (1, 2, 3)]
    out += [_v("interior_1_fill_auto", "set %C -kf 1;", f"{_FILL} -9")]
    out += [
        _v(f"interior_1_edge_width_{n}", "set %C -kf 1;", "set %C -cse 2;", f"set %C -kh {n};")
        for n in (0, 20, 60)
    ]
    out += [_v("fill_red_edge_width_40", "set %C -csf 2;", "set %C -kh 40;")]
    return tuple(out)


SYMBOL_FILL = Family(
    "symbol_fill",
    DataSpec("steps", 1),
    ("worksheet -p 202 linesymb;",),
    _all(),
    READS,
    "line + symbol plot; the symbol's interior, fill colour, edge colour and edge width, one each",
)

FAMILIES_SYMBOL_FILL: tuple[Family, ...] = (SYMBOL_FILL,)
