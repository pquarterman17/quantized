"""The small LaTeX subset of Origin's ``\\q(...)`` text run, read as plain text (F-310).

Origin 2026 draws ``\\q(<LaTeX>)`` as typeset maths. ``\\q(B_\\text{E})`` is a B with a subscript
E, ``\\q(\\log_{10}P)`` is log with a subscript 10 followed by P, ``\\q((h-\\mu)/\\sigma)`` is
``(h-μ)/σ`` (Origin's own saved pictures, ``ResourceRatio.opju`` Graph4 and ``BD_SC_all.opju``
``BD_SC_dis``, F-310). Until now the sanitiser (``origin_richtext``) kept the inner text and
dropped each backslash, so the title read ``B_text{E}``.

**What is read** (everything else is not):

- ``_x`` / ``_{...}`` / ``^x`` / ``^{...}``: one script on the previous atom, whose content is
  plain text (no nested script); how it is written is the caller's choice (``script``);
- ``\\text{...}``, ``\\mathrm{...}``, ``\\mathit{...}``, ``\\mathbf{...}``: the inner text (the
  styling is the sanitiser's to drop, as it drops ``\\b(`` and ``\\i(``);
- the Greek letters (``\\alpha`` ... ``\\omega``, the capitals that differ from Latin ones, and
  ``\\varepsilon`` ``\\vartheta`` ``\\varphi`` ``\\varrho`` ``\\varsigma`` ``\\varpi``);
- the named functions ``\\log`` ``\\ln`` ``\\exp`` ``\\sin`` ``\\cos`` ``\\tan`` ``\\sinh``
  ``\\cosh`` ``\\tanh`` ``\\arcsin`` ``\\arccos`` ``\\arctan``, written as their name;
- ``\\ `` and ``\\,`` (a space), and an escaped ``\\{`` ``\\}`` ``\\_`` ``\\%`` ``\\&`` ``\\#``
  ``\\$`` (the character); a bare ``{...}`` group (grouping only).

**Fail closed.** Any other macro (``\\dot``, ``\\sqrt``, ``\\frac``, ``\\mathsf``, ``\\left``), a
nested script, an unbalanced brace, groups nested deeper than 16, ``$`` ``%`` ``&`` ``#`` ``~``
or a bare ``^``/``_`` with nothing after it makes ``read_latex`` return ``None``; the caller then
shows what it showed before this module existed (the inner text with the backslashes dropped),
never a guess.

Pure library: str in, str out, no project imports.
"""

from __future__ import annotations

from collections.abc import Callable

__all__ = ["read_latex"]

_GREEK: dict[str, str] = {
    "alpha": "α", "beta": "β", "gamma": "γ", "delta": "δ", "epsilon": "ε", "zeta": "ζ",
    "eta": "η", "theta": "θ", "iota": "ι", "kappa": "κ", "lambda": "λ", "mu": "μ",
    "nu": "ν", "xi": "ξ", "omicron": "ο", "pi": "π", "rho": "ρ", "sigma": "σ", "tau": "τ",
    "upsilon": "υ", "phi": "φ", "chi": "χ", "psi": "ψ", "omega": "ω",
    "varepsilon": "ε", "vartheta": "ϑ", "varphi": "ϕ", "varrho": "ϱ", "varsigma": "ς",
    "varpi": "ϖ",
    "Gamma": "Γ", "Delta": "Δ", "Theta": "Θ", "Lambda": "Λ", "Xi": "Ξ", "Pi": "Π",
    "Sigma": "Σ", "Upsilon": "Υ", "Phi": "Φ", "Psi": "Ψ", "Omega": "Ω",
}  # fmt: skip
_FUNCTIONS = frozenset("log ln exp sin cos tan sinh cosh tanh arcsin arccos arctan".split())
_STYLES = frozenset({"text", "mathrm", "mathit", "mathbf"})
_ESCAPED = frozenset("{}_%&#$")
_REFUSED = frozenset("$%&#~")
# Nested ``{...}`` groups read: a title uses two or three; a corrupt file must not recurse deep.
_MAX_DEPTH = 16

Script = Callable[[str, str], str]


class _Unknown(Exception):
    """Something outside the subset: the whole run is not read."""


class _Reader:
    def __init__(
        self, src: str, script: Script, in_script: bool = False, depth: int = 0
    ) -> None:
        self.s = src
        self.i = 0
        self.script = script
        self.depth = depth
        self.in_script = in_script  # inside a script's group: a further script is not read

    def done(self) -> bool:
        return self.i >= len(self.s)

    def sequence(self, close: str | None) -> str:
        """Atoms up to ``close`` (consumed) or the end, each followed by its script."""
        out: list[str] = []
        while True:
            if self.done():
                if close is not None:
                    raise _Unknown
                return "".join(out)
            c = self.s[self.i]
            if c == close:
                self.i += 1
                return "".join(out)
            if c in "_^":
                raise _Unknown  # a script with no base (or a second script on one atom)
            atom = self.atom()
            while not self.done() and self.s[self.i] in "_^":
                if self.in_script:
                    raise _Unknown
                atom = self.scripted(atom)
            out.append(atom)

    def scripted(self, base: str) -> str:
        kind = "-" if self.s[self.i] == "_" else "+"
        self.i += 1
        if self.done():
            raise _Unknown
        if self.s[self.i] in "_^":
            raise _Unknown
        content = self.group(in_script=True) if self.s[self.i] == "{" else self.atom()
        if not content:
            raise _Unknown
        return base + self.script(kind, content)

    def group(self, in_script: bool = False) -> str:
        """The text of the ``{...}`` group at the cursor (braces balanced, escapes skipped)."""
        if self.depth >= _MAX_DEPTH:
            raise _Unknown
        self.i += 1  # the opening brace
        start = self.i
        depth = 1
        while self.i < len(self.s) and depth:
            ch = self.s[self.i]
            if ch == "\\":
                self.i += 2
                continue
            depth += (ch == "{") - (ch == "}")
            self.i += 1
        if depth:
            raise _Unknown
        inner = self.s[start : self.i - 1]
        nested = _Reader(inner, self.script, self.in_script or in_script, self.depth + 1)
        return nested.sequence(None)

    def atom(self) -> str:
        c = self.s[self.i]
        if c == "{":
            return self.group()
        if c == "}" or c in _REFUSED:
            raise _Unknown
        if c != "\\":
            self.i += 1
            return c
        return self.macro()

    def macro(self) -> str:
        s, n = self.s, len(self.s)
        self.i += 1  # the backslash
        if self.i >= n:
            raise _Unknown
        c = s[self.i]
        if not c.isalpha():
            self.i += 1
            if c in " ,":
                return " "
            if c in _ESCAPED:
                return c
            raise _Unknown
        j = self.i
        while j < n and s[j].isascii() and s[j].isalpha():
            j += 1
        name = s[self.i : j]
        self.i = j
        if name in _STYLES:
            if self.done() or s[self.i] != "{":
                raise _Unknown
            keep = name == "text"
            text = self.group()
            return text if keep else text.replace(" ", "")
        if name in _GREEK:
            self.skip_space()
            return _GREEK[name]
        if name in _FUNCTIONS:
            had_script = not self.done() and s[self.i] in "_^"
            self.skip_space()
            return name if had_script or not self.operand_follows() else name + " "
        raise _Unknown

    def skip_space(self) -> None:
        while not self.done() and self.s[self.i] == " ":
            self.i += 1

    def operand_follows(self) -> bool:
        """A letter, digit or macro follows (TeX puts a thin space after a function name)."""
        if self.done():
            return False
        c = self.s[self.i]
        return c.isalnum() or c == "\\"


def read_latex(src: str, script: Script) -> str | None:
    """The plain text of the LaTeX ``src`` (module docstring), ``None`` when not provably read.

    ``script(kind, text)`` writes a script's content: ``kind`` is ``"-"`` (subscript) or ``"+"``
    (superscript), ``text`` its plain content; it returns what to append after the base.
    """
    if not src.strip():
        return None
    try:
        reader = _Reader(src, script)
        return reader.sequence(None)
    except _Unknown:
        return None
