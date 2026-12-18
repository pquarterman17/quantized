r"""``display_richtext``: a text cut at its record's end shows without the code of its last run.

Origin's text codes ``\c<n>(``, ``\f:<name>(``, ``\p<n>(`` and ``\u(`` are not read as spans
(ledger F-784: no Origin picture proves what a colour or size number means); the text shows with
them dropped, and a backslash code is never drawn as it stands.
"""

from __future__ import annotations

import pytest

from quantized.io.origin_project.origin_richtext import clean_richtext, display_richtext

BS = chr(92)


def _t(s: str) -> str:
    return s.replace("@", BS)


@pytest.mark.parametrize(
    ("raw", "shown"),
    [
        (_t("@c4(J)@-(@c4(SC))@c4(=25.0 mA/cm)@+(@c4(2))"), "Jₓ"),
        (_t("@f:Times New Roman(@p109(Cycle number))"), "Cycle number"),
        (_t("@b(@u(Annual Precipitation))"), "Annual Precipitation"),
        (_t("@c16777472(SOP)"), "SOP"),
    ],
)
def test_a_closed_code_is_dropped_and_its_text_kept(raw: str, shown: str) -> None:
    out = display_richtext(raw)
    assert BS not in out
    assert out == clean_richtext(raw)  # a text the strict reader reads is returned as it reads it
    if raw.startswith(_t("@c4")):
        assert out.startswith("J") and "=25.0 mA/cm" in out
    else:
        assert out == shown


@pytest.mark.parametrize(
    ("raw", "shown"),
    [
        (_t("@f:Times New Roman(/@(40)mg"), "/(mg"),
        (_t("@b(2 Theta @(40))@g(@b("), "2 Theta ("),
        (_t("@b(@p64(@c33504287(@p127(@b(@p123(-C=O)))"), "-C=O"),
        (_t("@b("), ""),
    ],
)
def test_a_cut_run_keeps_its_text_not_its_code(raw: str, shown: str) -> None:
    assert BS in clean_richtext(raw)  # the strict reader gives it back as typed
    assert display_richtext(raw) == shown


def test_a_plain_text_is_what_it_was() -> None:
    assert display_richtext("Intensity (arb. units)") == "Intensity (arb. units)"
    assert display_richtext(_t("2@g(q @(40))degrees)")) == "2θ (degrees)"


@pytest.mark.parametrize(
    ("raw", "shown"),
    [  # Origin (COM, a copy of XPS_in_situ, F-1518): the pair is drawn as typed, backslash included
        (_t("A@2B"), "A@2B"),
        (_t("Cl 2p@-(1@2)"), "Cl 2p\u2081@\u2082"),
        (_t("A@+(1@2)B"), "A\u00b9@\u00b2B"),
        (_t("@b(1@2)"), "1@2"),
        (_t("A@-(1@2@3)B"), "A\u2081@\u2082@\u2083B"),
        (_t("A@-(12)B"), "A\u2081\u2082B"),
        (_t("@p64(x)"), "x"),  # a code run with digits stays a run
    ],
)
def test_a_backslash_and_a_digit_are_drawn_as_typed(raw: str, shown: str) -> None:
    from quantized.io.origin_project.origin_richtext import digit_escapes

    assert clean_richtext(raw) == shown.replace("@", BS)
    assert (digit_escapes(raw) != []) == ("@" in shown)
