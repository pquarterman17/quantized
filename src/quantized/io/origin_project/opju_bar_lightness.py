"""A bar filled by LIGHTNESS (shading mode 1): one colour shaded toward black or white (F-1390).

Plot Details, Pattern tab, Fill, Shading mode "Lightness": the fill colour at the start of the
direction runs to an END colour whose HSL lightness is ``GradLightness`` percent (0 black, 50 the
colour itself so the bar is solid, 100 white; the hue and saturation stay). The record (see
``curve_style_bar``): byte 200 = ``GradDirection`` in the low five bits with the mode in bits 5
and 6 (mode 1: bit 5 only), byte 217 = 0, byte 218 = ``GradLightness``, dword 194 = the fill colour.

Origin's own specimens (``tools/plot_corpus/variant_recipes_o35.py``, family ``bar_gradient_light``:
seven colours at lightness 0, 25, 75, 100, one colour at 10, 40, 50, 60, 90, every direction) saved
the bytes above and 1,000 pixel pictures; the ramp was fitted per picture (rms 0.3 to 1.7 of 255 on
31 pictures, the largest single error 8):

* the two colours blend in LINEAR LIGHT (``c ** 2.2``, then back), not in the stored values;
* the weight along the bar is not the straight ``t``: it is the normal curve with ``sigma = 1/4``
  centred at ``t = 1/2``, rescaled to run 0 to 1 over the bar (``(Phi((t - 1/2) / (1/4)) -
  Phi(-2)) / (Phi(2) - Phi(-2))``), so the colour moves slowly at the ends and fast in the middle;
* ``t`` follows the colour-map table of ``opju_bar_gradient`` (directions 0 to 7), and the ramp
  spans each bar's own box.

So the mode reaches the draw as the same ``barGradient {dir, stops}`` a colour map does: 256 colours
``i / 255`` along ``t``. Pure library; fails closed (a mode, direction or colour not read leaves the
bar as the plain fill the record's colour says).
"""

from __future__ import annotations

import colorsys
import math

__all__ = ["lightness_gradient", "lightness_stops", "weight"]

_DIRECTION_OFF = 200  # low 5 bits GradDirection, bits 5 and 6 the shading mode's low two bits
_MODE_MASK, _MODE_LIGHTNESS = 0x60, 0x20
_OTHER_MODE_OFF = 217  # 0 for a solid fill, mode 1 and mode 2; 2 from the colour map (mode 4) up
_LIGHTNESS_OFF = 218
_DIRECTIONS = range(8)  # the directions a picture proves (``opju_bar_gradient``)
_GAMMA = 2.2
_SIGMA = 0.25
_ENTRIES = 256
_NORM = math.erf(0.5 / (_SIGMA * math.sqrt(2)))  # erf of the half span in sigmas / sqrt(2)


def weight(t: float) -> float:
    """The share of the END colour at fraction ``t`` (0 to 1) along the bar."""
    z = (t - 0.5) / (_SIGMA * math.sqrt(2))
    return float((math.erf(z) + _NORM) / (2 * _NORM))


def _end(rgb: tuple[int, int, int], lightness: int) -> tuple[float, float, float]:
    h, _, s = colorsys.rgb_to_hls(*(c / 255 for c in rgb))
    return colorsys.hls_to_rgb(h, lightness / 100, s)


def lightness_stops(rgb: tuple[int, int, int], lightness: int) -> str | None:
    """The 256 colours (``rrggbb`` each) of a lightness fill of ``rgb``, or ``None`` when the
    lightness is not a percentage."""
    if not 0 <= lightness <= 100:
        return None
    start = [c / 255 for c in rgb]
    end = _end(rgb, lightness)
    out: list[str] = []
    for i in range(_ENTRIES):
        w = weight(i / (_ENTRIES - 1))
        rgb_out = (
            round(255 * ((1 - w) * a**_GAMMA + w * b**_GAMMA) ** (1 / _GAMMA))
            for a, b in zip(start, end, strict=True)
        )
        out.append("".join(f"{min(max(v, 0), 255):02x}" for v in rgb_out))
    return "".join(out)


def lightness_gradient(record: bytes, colour: str | None) -> dict[str, object] | None:
    """``{dir, stops}`` of a bar record in shading mode 1 whose fill is the explicit colour
    ``colour`` (``#RRGGBB``), else ``None`` (any other mode, a direction no picture proves, a
    lightness past 100, no explicit colour)."""
    if len(record) <= _LIGHTNESS_OFF or colour is None or record[_OTHER_MODE_OFF]:
        return None
    if record[_DIRECTION_OFF] & _MODE_MASK != _MODE_LIGHTNESS:
        return None
    direction = record[_DIRECTION_OFF] & 0x1F
    if direction not in _DIRECTIONS:
        return None
    rgb = (int(colour[1:3], 16), int(colour[3:5], 16), int(colour[5:7], 16))
    stops = lightness_stops(rgb, record[_LIGHTNESS_OFF])
    return None if stops is None else {"dir": direction, "stops": stops}
