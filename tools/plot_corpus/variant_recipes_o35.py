"""Pass 35 lane L3 specimens: a bar's LIGHTNESS gradient (shading mode 1; F-1390 on).

``bar_gradient_light``: the ``bar_gradient`` column plot (one negative bar) with
``Pattern/Fill/ShadingMode`` 1 (one colour shaded by a lightness) set through the format tree, one
setting per saved copy: seven base colours at lightness 0, 25, 75 and 100 (the end colour's law:
HSL lightness or a per-channel mix), orange at 10, 40, 50, 60 and 90 (the law between the
anchors), every direction 0 to 9 at one colour (the picture's direction), and a horizontal bar.
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_recipes_o4 import _FILL, _NEG
from variant_types import Family, Read, Variant

COLOURS: dict[str, tuple[int, int, int]] = {
    "red": (255, 0, 0),
    "blue": (0, 0, 255),
    "orange": (255, 128, 0),
    "teal": (20, 90, 110),
    "pale": (230, 200, 170),
    "grey": (128, 128, 128),
    "olive": (150, 150, 30),
}


def _light(name: str, rgb: tuple[int, int, int], lt: int, d: int = 0, base: str = "203 column"):
    r, g, b = rgb
    steps = [
        ("ShadingMode", "1"),
        ("FillColor", f"rgb:{r},{g},{b}"),
        ("GradLightness", str(lt)),
        ("GradDirection", str(d)),
    ]
    return Variant(
        name,
        base=(f"worksheet -p {base};",),
        steps=(_NEG, *(f"fmt 0 {_FILL}/{k} {v}" for k, v in steps)),
    )


def _variants() -> tuple[Variant, ...]:
    out = [Variant("control", steps=(_NEG,), note="solid fill, one negative bar")]
    for cname, rgb in COLOURS.items():
        for lt in (0, 25, 75, 100):
            out.append(_light(f"{cname}_l{lt}", rgb, lt))
    for lt in (10, 40, 50, 60, 90):
        out.append(_light(f"orange_l{lt}", COLOURS["orange"], lt))
    for d in range(10):
        out.append(_light(f"orange_l0_d{d}", COLOURS["orange"], 0, d))
    out.append(_light("orange_l25_d3", COLOURS["orange"], 25, 3))
    out.append(_light("orange_l75_d5", COLOURS["orange"], 75, 5))
    out.append(_light("orange_l0_hbar", COLOURS["orange"], 0, 0, "215 bar"))
    return tuple(out)


BAR_GRADIENT_LIGHT = Family(
    "bar_gradient_light",
    DataSpec("xy", 1),
    ("worksheet -p 203 column;",),
    _variants(),
    (
        Read("mode", "fmt", f"0|{_FILL}/ShadingMode"),
        Read("direction", "fmt", f"0|{_FILL}/GradDirection"),
        Read("lightness", "fmt", f"0|{_FILL}/GradLightness"),
    ),
    "column with one negative bar: lightness gradient, base colour, lightness, direction (F-1390)",
)

FAMILIES_O35: tuple[Family, ...] = (BAR_GRADIENT_LIGHT,)
