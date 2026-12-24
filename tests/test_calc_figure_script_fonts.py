"""CJK text in an export gets a font that has it; every other figure is left alone."""

from __future__ import annotations

from typing import Any

import pytest
from matplotlib.text import Text

import quantized.calc.figure_script_fonts as script
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes

FACE = {"font.family": ["Arimo", "DejaVu Sans"]}
HAN = "\u5b9e\u9645\u503c"


def _figure(label: str, tick: str = "a") -> Any:
    fig = new_figure(figsize=(3, 2))
    ax = fig.subplots()
    ax.plot([1, 2], label=label)
    ax.set_xlabel(label)
    ax.set_xticks([0, 1], [tick, "b"])
    ax.legend()
    return fig


def _families(fig: Any, text: str) -> list[list[str]]:
    return [list(t.get_fontfamily()) for t in fig.findobj(Text) if t.get_text() == text]


def test_text_with_cjk_gets_one_more_family_at_the_end(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(script, "family_for", lambda chars: "Some CJK Face")
    with render_scope(FACE):
        fig = _figure(f"{HAN} (nm)", tick=HAN)
        script.add_script_fonts(fig)
        want = ["Arimo", "DejaVu Sans", "Some CJK Face"]
        assert _families(fig, f"{HAN} (nm)") == [want, want]  # the title and the legend row
        assert _families(fig, HAN)[0] == want  # a typed tick name
        assert _families(fig, "b")[0] == ["Arimo", "DejaVu Sans"]


def test_a_figure_without_cjk_is_not_touched(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(script, "_texts", lambda fig: pytest.fail("the ticks were placed"))
    with render_scope(FACE):
        fig = _figure("Magnetization (emu/cm\u00b3) \u0394 \u0434\u043b\u0438\u043d\u0430")
        script.add_script_fonts(fig)


def test_no_font_with_the_characters_is_said(monkeypatch: pytest.MonkeyPatch) -> None:
    said: list[str] = []
    monkeypatch.setattr(script, "family_for", lambda chars: None)
    monkeypatch.setattr(script, "note_figure_warning", said.append)
    with render_scope(FACE):
        fig = _figure(HAN)
        script.add_script_fonts(fig)
        assert _families(fig, HAN)[0] == ["Arimo", "DejaVu Sans"]
    assert len(said) == 1 and "empty boxes" in said[0]


@pytest.mark.parametrize(
    ("label", "boxes"),
    [
        (f"{HAN} (cm$^{{-1}}$)", True),  # beside the math
        (f"Energy $E_{{{HAN}}}$", True),  # in it
        ("Energy (cm$^{-1}$)", False),
        (f"{HAN} (\\$)", False),  # a dollar sign is no math
        (f"{HAN} (cm)", False),
    ],
)
def test_math_beside_cjk_is_said(
    label: str, boxes: bool, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Matplotlib sets a label with math in one font and asks no other: the export says so, and
    only where a box is really drawn (``matplotlib.mathtext`` logs each one)."""
    if script.family_for(frozenset(map(ord, HAN))) is None:
        pytest.skip("no CJK font on this machine")
    said: list[str] = []
    monkeypatch.setattr(script, "note_figure_warning", said.append)
    with render_scope(FACE), caplog.at_level("WARNING", logger="matplotlib.mathtext"):
        assert savefig_bytes(_figure(label, tick=HAN), "png")
    drawn = any("does not have a glyph" in r.getMessage() for r in caplog.records)
    assert drawn is boxes
    assert len(said) == int(boxes)
    assert not said or "$" in said[0]


def test_an_installed_face_draws_the_characters(recwarn: pytest.WarningsRecorder) -> None:
    if script.family_for(frozenset(map(ord, HAN))) is None:
        pytest.skip("no CJK font on this machine")
    with render_scope(FACE):
        assert savefig_bytes(_figure(HAN, tick=HAN), "png")
    assert not [w for w in recwarn if "missing from font" in str(w.message)]
