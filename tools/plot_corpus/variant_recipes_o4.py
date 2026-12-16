"""Pass 34 lane O4 specimens: a bar's gradient fill and a LINE plot's data labels (F-1360 on).

``bar_gradient``: a column plot (one NEGATIVE bar) whose fill is set through the format tree's
``Pattern/Fill`` node: ``ShadingMode`` (1 lightness, 2 two colours, 4 colour map),
``GradDirection``, ``GradColors`` (the colour map: 256 entries of ``RR GG BB 01``, base64),
``GradColor`` (the second colour of a two-colour fill) and ``GradLightness``. The saved record and
picture say what each one is.

``line_label_looks``: ONE line plot with its data labels on and ONE label setting moved at a time,
the ``bar_label_looks`` recipe on a line (plot 200) and on a line + symbol plot (202): F-1355 asks
which fields a line plot's labels use (the pink labels above and left of a Pareto's cumulative
line).
"""

from __future__ import annotations

import base64

from variant_data import DataSpec
from variant_types import Family, Read, Variant

_FILL = "Page/Layers/All/Columns/AllColumns/Pattern/Fill"
_NEG = "win -a {book}; col(2)[2] = -col(2)[2];"  # one bar below zero


def _ramp(f: object) -> str:
    """256 colour-map entries ``RR GG BB 01`` from ``f(i) -> (r, g, b)``, as the tree stores them"""
    raw = b"".join(bytes([*f(i), 1]) for i in range(256))  # type: ignore[operator]
    return base64.b64encode(raw).decode()


RED_BLUE = _ramp(lambda i: (255 - i, 0, i))
GREEN_MAGENTA = _ramp(lambda i: (i, 255 - i, 128))
THREE_STOP = _ramp(lambda i: (255, 0, 0) if i < 85 else ((255, 255, 0) if i < 170 else (0, 0, 255)))


def _fill(name: str, *nodes: tuple[str, str], base: str = "203 column", note: str = "") -> Variant:
    steps = (_NEG, *(f"fmt 0 {_FILL}/{k} {v}" for k, v in nodes))
    return Variant(name, base=(f"worksheet -p {base};",), steps=steps, note=note)


def _gradient_variants() -> tuple[Variant, ...]:
    out = [Variant("control", steps=(_NEG,), note="solid fill, one negative bar")]
    out.append(_fill("mode1", ("ShadingMode", "1")))
    out.append(_fill("mode2", ("ShadingMode", "2")))
    for d in range(10):
        out.append(
            _fill(
                f"map_d{d}",
                ("ShadingMode", "4"),
                ("GradColors", f"s:{RED_BLUE}"),
                ("GradDirection", str(d)),
            )
        )
    out.append(
        _fill("map_green_magenta", ("ShadingMode", "4"), ("GradColors", f"s:{GREEN_MAGENTA}"))
    )
    out.append(_fill("map_three_stop", ("ShadingMode", "4"), ("GradColors", f"s:{THREE_STOP}")))
    out.append(
        _fill("map_hbar", ("ShadingMode", "4"), ("GradColors", f"s:{RED_BLUE}"), base="215 bar")
    )
    green, red = "rgb:0,255,0", "rgb:255,0,0"
    for d in (0, 2, 4, 6, 8, 9):
        out.append(
            _fill(
                f"two_d{d}",
                ("ShadingMode", "2"),
                ("FillColor", green),
                ("GradColor", red),
                ("GradDirection", str(d)),
            )
        )
    for lt in (0, 25, 50, 75, 100):
        out.append(
            _fill(
                f"light_{lt}",
                ("ShadingMode", "1"),
                ("FillColor", green),
                ("GradLightness", str(lt)),
            )
        )
    for d in (2, 4):
        out.append(
            _fill(
                f"light_25_d{d}",
                ("ShadingMode", "1"),
                ("FillColor", green),
                ("GradLightness", "25"),
                ("GradDirection", str(d)),
            )
        )
    return tuple(out)


BAR_GRADIENT = Family(
    "bar_gradient",
    DataSpec("xy", 1),
    ("worksheet -p 203 column;",),
    _gradient_variants(),
    (
        Read("mode", "fmt", f"0|{_FILL}/ShadingMode"),
        Read("direction", "fmt", f"0|{_FILL}/GradDirection"),
    ),
    "column with one negative bar: the fill mode, direction, colours and colour map (F-1360 on)",
)

_LL = "Page/Layers/All/Curves/All/Label"


def _q(opt: str, val: int, base: str) -> Variant:
    return Variant(
        f"q{opt}_{val}",
        base=(f"worksheet -p {base};",),
        steps=("set %C -q 1;", f"set %C -q{opt} {val};"),
        asked={opt: float(val)},
    )


def _label_variants(base: str, tag: str) -> tuple[Variant, ...]:
    b = (f"worksheet -p {base};",)
    out = [
        Variant(
            "control",
            base=b,
            steps=("set %C -q 1;",),
            note=f"{tag}, labels on, every option default",
        )
    ]
    out.append(Variant("labels_off", base=b, steps=()))
    out += [_q("m", v, base) for v in (1, 3, 4, 5)]
    out += [_q("p", v, base) for v in (1, 2, 3, 4, 5, 6, 7, 8)]
    out += [_q("s", v, base) for v in (8, 24)]
    out += [_q("c", v, base) for v in (2, 3, 5)]
    for node, val in (
        ("XOffset", "30"),
        ("YOffset", "30"),
        ("Rotate", "1"),
        ("FormatString", "s:0.00"),
    ):
        out.append(
            Variant(
                f"fmt_{node.lower()}", base=b, steps=("set %C -q 1;", f"fmt 0 {_LL}/{node} {val}")
            )
        )
    return tuple(out)


def _family(name: str, base: str, tag: str) -> Family:
    return Family(
        name,
        DataSpec("xy", 1),
        (f"worksheet -p {base};",),
        _label_variants(base, tag),
        tuple(Read(k, "get", f"q{k}") for k in "mpscf"),
        f"{tag}, labels on, one label option at a time (form, position, size, colour, offset)",
        extra_trees=("0:0",),
    )


LINE_LABEL_LOOKS = _family("line_label_looks", "200 line", "line")
LINE_SYMBOL_LABEL_LOOKS = _family("line_symbol_label_looks", "202 LineSymb", "line + symbol")

FAMILIES_O4: tuple[Family, ...] = (BAR_GRADIENT, LINE_LABEL_LOOKS, LINE_SYMBOL_LABEL_LOOKS)
