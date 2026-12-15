"""Regenerate ``tests/fixtures/wire/text_metric_parity.json``: each title's width in em, from
the bundled Arimo with NO hinting (linear advances, kerning on), which is what the canvas'
``measureText`` reports. ``uv run python tools/gen_text_metric_fixture.py``."""

from __future__ import annotations

import json
from pathlib import Path

from matplotlib import ft2font

from quantized.calc.figure_bundled_fonts import FONTS_DIR

TITLES = [
    "Temperature (K)",
    "Magnetic moment density (emu/cm³)",
    "Out-of-plane magnetization M as a function of field H",
    "Longitudinal resistivity ρxx of the sample versus temperature measured in applied field",
    "Wavevector Q (Å⁻¹)",
    "Scattering angle 2θ (°)",
    "Thickness t (µm), roughness σ (nm)",
    "SLD (10⁻⁶ Å⁻²)",
    "Susceptibility χ (10⁻³ emu mol⁻¹ Oe⁻¹)",
    "Intensity (arb. units)",
]
SIZES_PX = [11.0, 13.0, 16.0]
OUT = (
    Path(__file__).resolve().parent.parent
    / "tests"
    / "fixtures"
    / "wire"
    / "text_metric_parity.json"
)


def em_width(font: ft2font.FT2Font, text: str) -> float:
    font.set_text(text, 0, flags=ft2font.LoadFlags.NO_HINTING)
    return font.get_width_height()[0] / 64 / 100


def main() -> None:
    font = ft2font.FT2Font(str(FONTS_DIR / "Arimo-Regular.ttf"))
    font.set_size(100, 72)  # 100 px em: advances to 0.01 em without rounding that matters
    cases = []
    for text in TITLES:
        em = round(em_width(font, text), 4)
        rooms = []
        for size in SIZES_PX:
            w = em * size
            # a room 1 % under and 1 % over the title: the borderline both sides must decide alike
            rooms += [
                {"size_px": size, "room_px": round(w * f, 2), "fits": f >= 1.0}
                for f in (0.99, 1.01)
            ]
        cases.append({"text": text, "em": em, "rooms": rooms})
    note = (
        "em = Arimo-Regular linear (unhinted) advance width of text in em; "
        "the canvas and the export must both agree"
    )
    OUT.write_text(
        json.dumps({"note": note, "tolerance": 0.005, "cases": cases}, indent=1, ensure_ascii=False)
        + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
