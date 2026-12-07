"""The bundled figure face (Arimo): one design for the plot canvas and every export.

A figure no longer depends on which fonts the host carries: Arial and Helvetica presets
resolve to the shipped Arimo (metric-compatible with Arial), the default preset is Arimo,
and the PDF / SVG exports name it. The Times presets keep Times New Roman / its installed
twin (Tinos is not bundled).
"""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest

from quantized.calc.figure import render_figure
from quantized.calc.figure_bundled_fonts import (
    BUNDLED_FAMILY,
    BUNDLED_FONT_FILES,
    FONTS_DIR,
    ensure_bundled_fonts,
)
from quantized.calc.figure_fonts import font_family_rc, installed_font_families, resolve_font
from quantized.calc.figure_styles import FIGURE_STYLES, figure_style
from quantized.calc.figure_warnings import collect_figure_warnings


def _render(fmt: str, **kwargs: object) -> bytes:
    x = np.linspace(0.0, 1.0, 6)
    return render_figure(
        x, [("a", x), ("b", 2 * x)], title="T", x_label="x", y_label="y", fmt=fmt, dpi=60, **kwargs
    )


def test_the_four_faces_and_their_licence_ship_with_the_package() -> None:
    for name in BUNDLED_FONT_FILES:
        assert (FONTS_DIR / name).is_file(), name
    assert "SIL OPEN FONT LICENSE" in (FONTS_DIR / "OFL-Arimo.txt").read_text(encoding="utf-8")
    sources = (FONTS_DIR / "SOURCES.txt").read_text(encoding="utf-8")
    assert "Version:  1.341" in sources and "OFL-Arimo.txt" in sources


def test_arimo_is_registered_with_matplotlib_in_every_style_and_weight() -> None:
    from matplotlib import font_manager

    ensure_bundled_fonts()
    ensure_bundled_fonts()  # idempotent: no duplicate registration
    assert BUNDLED_FAMILY in installed_font_families()
    listed = font_manager.fontManager.ttflist
    files = [Path(f.fname).name for f in listed if f.name == BUNDLED_FAMILY]
    for name in BUNDLED_FONT_FILES:
        assert files.count(name) == 1, name
    for weight, style, want in (
        ("normal", "normal", "Arimo-Regular.ttf"),
        ("bold", "normal", "Arimo-Bold.ttf"),
        ("normal", "italic", "Arimo-Italic.ttf"),
        ("bold", "italic", "Arimo-BoldItalic.ttf"),
    ):
        props = font_manager.FontProperties(family=BUNDLED_FAMILY, weight=weight, style=style)
        assert Path(font_manager.findfont(props, fallback_to_default=False)).name == want


_ARIMO_ONLY = ["Arimo", "DejaVu Sans"]
_WITH_REAL = ["Arimo", "Arial", "Helvetica", "DejaVu Sans"]


@pytest.mark.parametrize("name", ["Arial", "Helvetica"])
def test_a_named_arial_or_helvetica_uses_the_real_font_when_installed(name: str) -> None:
    res = resolve_font(name, "sans-serif", available=_WITH_REAL)
    assert (res.family, res.status) == (name, "installed")


@pytest.mark.parametrize("name", ["Arial", "Helvetica", "helvetica neue", "ARIAL"])
def test_a_named_arial_or_helvetica_falls_back_to_arimo_when_absent(name: str) -> None:
    res = resolve_font(name, "sans-serif", available=_ARIMO_ONLY)
    assert (res.family, res.status) == (BUNDLED_FAMILY, "substituted")


def test_the_family_chain_follows_the_lookup_for_both_branches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import quantized.calc.figure_fonts as ff

    st = replace(figure_style("nature"), font_name="Arial")
    for have, want in ((_WITH_REAL, "Arial"), (_ARIMO_ONLY, BUNDLED_FAMILY)):
        monkeypatch.setattr(ff, "installed_font_families", lambda have=have: tuple(have))
        with collect_figure_warnings() as warnings:
            rc = font_family_rc(st)  # a preset names the font: no warning either way
        assert rc["font.family"] == [want, "DejaVu Sans"]
        assert warnings == []


def test_the_default_preset_is_arimo_always_and_other_sans_presets_resolve() -> None:
    assert figure_style("default").font_name == BUNDLED_FAMILY
    for have in (_WITH_REAL, _ARIMO_ONLY):
        assert resolve_font("Arimo", "sans-serif", available=have).family == BUNDLED_FAMILY
    for name, st in FIGURE_STYLES.items():
        if st.font_generic == "sans-serif" and name != "default":
            assert resolve_font(st.font_name, "sans-serif", available=_ARIMO_ONLY).family == "Arimo"


def test_times_presets_keep_a_times_face() -> None:
    for name in ("thesis", "report"):
        assert figure_style(name).font_name == "Times New Roman"
    have = ["Arimo", "Liberation Serif", "DejaVu Serif"]
    res = resolve_font("Times New Roman", "serif", available=have)
    assert (res.family, res.status) == ("Liberation Serif", "substituted")


def test_pdf_embeds_arimo_as_a_real_font_and_svg_names_it(monkeypatch: pytest.MonkeyPatch) -> None:
    import quantized.calc.figure_fonts as ff

    # No real Arial on the host: the Nature preset embeds Arimo. (With a real Arial it would
    # embed "Arial"; the resolution tests above pin that branch.)
    monkeypatch.setattr(ff, "installed_font_families", lambda: tuple(_ARIMO_ONLY))
    pdf = _render("pdf", style="nature")
    assert b"Arimo" in pdf
    # Type 42 (an embedded TrueType, not Type 3 procedures): the descendant is a CIDFontType2.
    assert b"/Subtype /Type3" not in pdf
    svg = _render("svg").decode("utf-8")
    assert "Arimo" in svg  # svg.fonttype "none": the editable text names the face


def test_a_figure_without_a_chosen_font_draws_in_arimo_not_dejavu() -> None:
    svg = _render("svg").decode("utf-8")
    assert "font-family" in svg and "Arimo" in svg
    assert "DejaVu Sans" not in svg.split("Arimo")[0].rsplit("font-family", 1)[-1]
