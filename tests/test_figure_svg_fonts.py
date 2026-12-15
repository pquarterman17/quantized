"""An exported SVG's font stacks end in a generic family (sans, or serif for a serif face)."""

from __future__ import annotations

import re

from quantized.calc.figure_svg_fonts import add_generic_family


def test_sans_stack_gets_sans_serif() -> None:
    out = add_generic_family(b"<text style=\"font-family: 'Arimo', 'DejaVu Sans'; x: 1\">x</text>")
    assert b"font-family: 'Arimo', 'DejaVu Sans', sans-serif;" in out


def test_serif_face_gets_serif() -> None:
    out = add_generic_family(
        b"<text style=\"font-family: 'Times New Roman', 'DejaVu Serif'\">x</text>"
    )
    assert b"'DejaVu Serif', serif" in out


def test_stack_with_a_generic_and_text_as_paths_are_untouched() -> None:
    kept = b"<text style=\"font-family: 'Arimo', sans-serif; x: 1\">x</text>"
    assert add_generic_family(kept) == kept
    paths = b"<path d='M0 0'/>"
    assert add_generic_family(paths) is paths


def test_real_svg_export_names_a_generic_family() -> None:
    from quantized.calc.figure import render_figure

    svg = render_figure([0.0, 1.0, 2.0], [("y", [1.0, 2.0, 3.0])], fmt="svg", title="t").decode()
    stacks = re.findall(r"font-family: ([^;\"]+)", svg)
    assert stacks and all(s.rstrip().endswith("sans-serif") for s in stacks)
