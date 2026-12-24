"""Origin LabTalk rich-text (escape-code) → plain display text.

Origin stores axis titles, legend labels, and text annotations with inline
formatting escapes (LabTalk "text object" syntax). Extracting the raw bytes
(``figures.py``) recovers the string *with* those escapes, e.g. an XRD x-axis
title comes back as ``2\\g(q \\(40))degrees)`` — which, shown verbatim, reads
as literal backslash noise rather than "2θ (degrees)". This module decodes the
display-affecting escapes so a recreated plot's labels match Origin.

Handled escapes:
  ``\\g(...)``            Symbol-font run → Greek letters (q→θ, a→α, m→μ, …) and the font's
                         signs and arrows (F-1549), typed as a byte (``\\(173)`` → ↑) or in the
                         private range Word and Origin use for it (``\\(xF0AD)`` → ↑);
                         ``\\f:Symbol(...)`` is the same run. Outside such a run a private
                         character stays: Origin draws a box for it too
  ``\\(NNN)``             insert the character with decimal code NNN
  ``\\(xHHHH)``           insert the character with hex code HHHH — Origin's
                         Unicode form (how a ``.opj``-container Save-As stores
                         non-ANSI characters, e.g. ``\\(x2225)`` → ∥; observed
                         live in hc2convert.opj's converted axis titles)
  ``\\+(...)`` / ``\\-(...)``  super-/sub-script → Unicode super/subscripts
  ``\\q(<LaTeX>)``       typeset maths: the small subset of ``origin_latex`` (scripts, ``\\text{}``,
                         Greek, ``\\log``...) is read; any other macro keeps the inner text with
                         its backslashes dropped, as before (F-310)
  ``\\b(...)`` ``\\i(...)`` ``\\u(...)`` ``\\f:Font(...)`` ``\\c<n>(...)``
                         bold/italic/underline/font/colour → keep inner text
  ``\\<digit>``          a backslash and a digit that open no run (``\\2``, or ``1\\2`` inside a
                         ``\\-( )`` subscript) are drawn as typed, backslash included (F-1518,
                         Origin COM: ``Cl 2p\\-(1\\2)`` shows a subscript ``1\\2``)

Left untouched: ``%(...)`` data-reference substitutions (e.g. a legend's
auto-label ``%(2)`` means "dataset 2's name" — a reference, not display text)
and any shape we don't recognise (we degrade to the raw string, never worse).

Pure library: str in → str out. No project imports.
"""

from __future__ import annotations

import re

from quantized.io.origin_project.origin_latex import read_latex

# Adobe/Origin "Symbol" font: Latin code point → the Greek glyph it displays.
_SYMBOL_GREEK: dict[str, str] = {
    "a": "α", "b": "β", "g": "γ", "d": "δ", "e": "ε", "z": "ζ", "h": "η",
    "q": "θ", "i": "ι", "k": "κ", "l": "λ", "m": "μ", "n": "ν", "x": "ξ",
    "o": "ο", "p": "π", "r": "ρ", "s": "σ", "t": "τ", "u": "υ", "f": "φ",
    "c": "χ", "y": "ψ", "w": "ω", "v": "ϖ", "j": "ϕ", "V": "ς", "J": "ϑ",
    "A": "Α", "B": "Β", "G": "Γ", "D": "Δ", "E": "Ε", "Z": "Ζ", "H": "Η",
    "Q": "Θ", "I": "Ι", "K": "Κ", "L": "Λ", "M": "Μ", "N": "Ν", "X": "Ξ",
    "O": "Ο", "P": "Π", "R": "Ρ", "S": "Σ", "T": "Τ", "U": "Υ", "F": "Φ",
    "C": "Χ", "Y": "Ψ", "W": "Ω",
}  # fmt: skip
# The font's signs (Adobe's Symbol encoding, each glyph read off a page Origin drew, F-1549).
_SYMBOL_SIGNS = {'"': "∀", "$": "∃", "'": "∋", "@": "≅", "\\": "∴", "^": "⊥", "`": "‾"}
_SYMBOL_HIGH = (  # codes 0xA1 to 0xFE; a space: no glyph (0xF0)
    "ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓"
    "°±″≥×∝∂•÷≠≡≈…│—↵"
    "ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉"
    "∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓"
    "◊⟨®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪"
    " ⟩∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭"
)
_SYMBOL = {ord(k): v for k, v in (_SYMBOL_GREEK | _SYMBOL_SIGNS).items()}
_SYMBOL |= {0xA1 + i: c for i, c in enumerate(_SYMBOL_HIGH) if c != " "}
_SYMBOL_TABLE = _SYMBOL | {
    0xF000 + c: _SYMBOL.get(c, chr(c)) for c in range(0x20, 0xFF) if c < 0x7F or c in _SYMBOL
}
_SUP = str.maketrans("0123456789+-=()n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ")
_SUB = str.maketrans("0123456789+-=()", "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎")


def _codepoint(code: str) -> int | None:
    """The character code of a ``\\(...)`` escape body: decimal (``40``) or
    hex with an ``x`` prefix (``x2225`` — Origin's Unicode form, see the
    module docstring). ``None`` when the body is neither shape, or falls
    outside Unicode's assignable range (malformed → literal-paren fallback).
    """
    if code.isdigit():
        value = int(code)
    elif code[:1] in ("x", "X") and len(code) > 1:
        try:
            value = int(code[1:], 16)
        except ValueError:
            return None
    else:
        return None
    return value if 0 <= value <= 0x10FFFF and not 0xD800 <= value <= 0xDFFF else None


def _latex_script(kind: str, text: str) -> str:
    """A LaTeX script written as Unicode super-/subscripts when every character has one.

    Otherwise as ``_x`` / ``^x`` (``_{xy}`` for several characters): plain text that still says
    the characters are a script, where Unicode has no glyph for them (a capital E subscript).
    """
    table = _SUP if kind == "+" else _SUB
    if all(ord(c) in table for c in text):
        return text.translate(table)
    return ("^" if kind == "+" else "_") + (text if len(text) == 1 else "{" + text + "}")


def latex_runs(s: str) -> list[tuple[int, int]]:
    """``(start, inner backslashes)`` of each ``\\q(...)`` run of ``s`` whose LaTeX is read (F-310).

    The frame readers fail closed on a backslash that opens no escape they know; the backslashes
    of a run ``read_latex`` proves are not such backslashes, so they count them as accounted for.
    A run that is not read is not listed.
    """
    runs: list[tuple[int, int]] = []
    i, marker = 0, "\\q("
    while (i := s.find(marker, i)) != -1:
        j, depth = i + 3, 1
        while j < len(s) and depth:
            if s[j] == "\\":
                j += 2
                continue
            depth += (s[j] == "(") - (s[j] == ")")
            j += 1
        if depth == 0 and read_latex(s[i + 3 : j - 1], _latex_script) is not None:
            runs.append((i, s[i + 3 : j - 1].count("\\")))
        i = max(j, i + 3)
    return runs


# A backslash and an ASCII digit that open no ``\\<digits>(`` run: drawn as typed (F-1518).
_DIGIT_ESCAPE = re.compile(r"\\[0-9](?![0-9]*\()")


def digit_escapes(s: str) -> list[int]:
    """The offsets of the literal ``\\<digit>`` pairs of ``s`` (module docstring, F-1518): the frame
    readers count them as accounted-for backslashes, and the rendered text keeps them."""
    return [m.start() for m in _DIGIT_ESCAPE.finditer(s)]


def _apply_run(control: str, inner: str) -> str:
    """Render a ``\\<control>(inner)`` run's already-decoded inner text."""
    if control == "g" or control.lower() == "f:symbol":
        return inner.translate(_SYMBOL_TABLE)
    if control == "+":
        return inner.translate(_SUP)
    if control == "-":
        return inner.translate(_SUB)
    # b / i / u / f:Font / c<n> / anything else: drop the styling, keep text.
    return inner


def _render(s: str, cut: bool = False) -> str:
    out: list[str] = []
    i, n = 0, len(s)
    while i < n:
        c = s[i]
        if c != "\\":
            out.append(c)
            i += 1
            continue
        if _DIGIT_ESCAPE.match(s, i):  # a backslash and a digit, drawn as typed (F-1518)
            out.append(s[i : i + 2])
            i += 2
            continue
        # \(NNN) / \(xHHHH) — a character-code escape (atomic: its own parens).
        if i + 1 < n and s[i + 1] == "(":
            close = s.find(")", i + 2)
            code = s[i + 2 : close] if close != -1 else ""
            cp = _codepoint(code) if close != -1 else None
            if cp is not None:
                out.append(chr(cp))
                i = close + 1
            else:
                out.append("(")  # malformed — treat as a literal paren
                i += 2
            continue
        # \<control>(...) — a formatting run; control is the text up to '('.
        k = s.find("(", i + 1)
        if k == -1:  # dangling backslash-escape (e.g. a lone "\n"): drop the "\"
            out.append(s[i + 1] if i + 1 < n else "")
            i += 2
            continue
        control = s[i + 1 : k]
        j, depth = k + 1, 1  # find the matching ')' of the run's opening '('
        while j < n and depth:
            if s[j] == "\\" and j + 1 < n:
                if s[j + 1] == "(":  # nested \(NNN) — skip the whole atom
                    inner_close = s.find(")", j + 2)
                    j = inner_close + 1 if inner_close != -1 else j + 2
                    continue
                j += 2  # other escaped char
                continue
            if s[j] == "(":
                depth += 1
            elif s[j] == ")":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        if depth != 0:
            if cut:  # a text cut at its record's end: the run takes the rest, its code goes
                out.append(_apply_run(control, _render(s[k + 1 :], True)))
                break
            # Unterminated run — malformed; bail so clean_richtext() returns the
            # raw string unchanged rather than Symbol-mapping the rest of the line.
            raise ValueError("unterminated Origin rich-text run")
        if control == "q":
            latex = read_latex(s[k + 1 : j], _latex_script)
            if latex is not None:
                out.append(latex)
                i = j + 1
                continue
        out.append(_apply_run(control, _render(s[k + 1 : j], cut)))
        i = j + 1
    return "".join(out)


_FULLWIDTH_PARENS = str.maketrans("（）", "()")
_CJK = re.compile("[⺀-鿿가-힯豈-﫿]")


def _plain_parens(s: str) -> str:
    """A full-width bracket (U+FF08 / U+FF09, typed with a CJK input method) in a text with no CJK
    character has no glyph in the Latin faces the app and its export draw with (a box); it reads
    as the plain bracket. Text with a CJK character keeps them, its face has them."""
    return s if _CJK.search(s) or not ("（" in s or "）" in s) else s.translate(_FULLWIDTH_PARENS)


def clean_richtext(s: str) -> str:
    """Decode Origin rich-text escapes in ``s`` to plain display text.

    Idempotent-ish and total: strings with no ``\\`` escapes return unchanged,
    and any parse error degrades to the raw input (never makes it worse).

    >>> clean_richtext("2\\\\g(q \\\\(40))degrees)")
    '2θ (degrees)'
    >>> clean_richtext("Intensity (arb. units)")
    'Intensity (arb. units)'
    """
    if "\\" not in s:
        return _plain_parens(s)
    try:
        return _plain_parens(_render(s))
    except Exception:
        return _plain_parens(s)


def display_richtext(s: str) -> str:
    r"""``clean_richtext`` for a text that is SHOWN (a title, a note): one whose last run was
    cut at the end of its record (``\b(\p64(...``) loses the code of that run and keeps its
    text, so a backslash code is never drawn as it stands. A text ``clean_richtext`` reads is
    returned as it reads it, so only a string that used to come back raw changes.

    >>> display_richtext(r"\f:Times New Roman(/\(40)mg")
    '/(mg'
    """
    out = clean_richtext(s)
    if "\\" not in out:
        return out
    try:
        return _render(s, True)
    except Exception:
        return out
