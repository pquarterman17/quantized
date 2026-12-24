"""Mathtext label guard for figure export (GOTO #5 rich-text labels).

Labels flow from the UI as plain text with optional ``$...$`` mathtext
regions (the frontend's ``lib/richtext`` micro-syntax is a strict subset of
matplotlib mathtext, so passthrough is the rendering mechanism). matplotlib
parses math regions at DRAW time, which means an invalid label would raise
inside ``fig.savefig`` and turn an export into a 500. This module is the
shared chokepoint every ``calc.figure*`` renderer routes its user-supplied
strings through: it pre-validates with matplotlib's own mathtext parser and,
on failure, escapes the dollar signs so the label renders as literal text
(matplotlib renders ``\\$`` as a plain ``$``) -- an invalid label must NEVER
error an export.

Screen/export WYSIWYG (bug-hunt fix): the frontend's parser
(``frontend/src/lib/richtext.ts``) only accepts a STRICT SUBSET of
mathtext -- Greek letters, the symbol/relation/arrow commands in
``SUPPORTED_MATHTEXT_COMMANDS`` (``\\AA \\times \\leq \\approx \\infty
\\rightarrow`` ...), the structural commands ``\\frac \\sqrt`` (MAIN #28),
``\\, \\mathrm \\mathit``, and literal Unicode -- and rejects everything else
(e.g. ``\\hat``, ``\\vec``, ``\\overline``) as invalid markup, rendering it
literally on screen. Raw matplotlib accepts a much larger command set, so
without this gate a label like ``$\\vec{v}$`` would render literal text
("Invalid markup") on screen but an actual arrow-accented vector in the
PDF/SVG export -- a WYSIWYG violation. `_uses_only_supported_commands`
enumerates the SAME command set the frontend parser accepts and rejects
(falls back to literal) any ``$...$`` region using a command outside it,
BEFORE the matplotlib trial parse below ever runs. Keep
`SUPPORTED_MATHTEXT_COMMANDS` in sync with richtext.ts's
``GREEK``/``SYMBOLS``/``BIGOPS`` tables + ``mathrm``/``mathit``/``frac``/
``sqrt`` handling.

Pure layer: string in -> string out. matplotlib is imported lazily (same
convention as the figure modules -- the heavy import is paid only on export);
``RENDER_LOCK`` (needed for the trial parse below) is NOT lazy -- it lives in
the matplotlib-free ``calc.render_lock``, so importing it here costs nothing.
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence
from functools import lru_cache
from typing import Any, Protocol

from quantized.calc.figure_origin_escapes import origin_escapes_to_mathtext
from quantized.calc.render_lock import RenderLockTimeout, acquire_render_lock
from quantized.heavy_import import heavy_imports
from quantized.unit_display import display_unit, with_unit

__all__ = [
    "safe_mathtext_label",
    "series_display_name",
    "overlays_sheets",
    "shared_axis_title",
    "strip_sheet",
    "SUPPORTED_MATHTEXT_COMMANDS",
]

# A "$" not preceded by a backslash -- matplotlib's own math-region rule
# (matplotlib.cbook.is_math_text counts these; an odd count means the string
# is rendered as literal text, dollars visible, no mathtext at all).
_UNESCAPED_DOLLAR = re.compile(r"(?<!\\)\$")

# A backslash command name (`\foo`) inside a math region. `\,` (thin space)
# is handled separately by richtext.ts before its name-based dispatch and
# has no letters, so it never matches this and is implicitly always allowed.
_COMMAND = re.compile(r"\\([a-zA-Z]+)")

# Mirrors frontend/src/lib/richtext.ts's `GREEK` table: lowercase (+ \var*
# variants) render italic, uppercase upright -- irrelevant here, we only
# need the NAME set, not the styling.
_GREEK_COMMANDS = frozenset(
    {
        "alpha", "beta", "gamma", "delta", "epsilon", "varepsilon", "zeta",
        "eta", "theta", "vartheta", "iota", "kappa", "lambda", "mu", "nu",
        "xi", "pi", "rho", "sigma", "varsigma", "tau", "upsilon", "phi",
        "varphi", "varpi", "chi", "psi", "omega",
        "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Upsilon",
        "Phi", "Psi", "Omega",
    }
)
# Mirrors richtext.ts's `SYMBOLS` table (non-Greek symbol commands): base
# symbols + relations, analysis/geometry glyphs, and arrows. Each is verified
# to parse in matplotlib mathtext (tools probe), so a label using them renders
# identically on screen (richtext.ts glyph) and in export (mathtext glyph).
_SYMBOL_COMMANDS = frozenset(
    {
        "AA", "circ", "times", "cdot", "pm", "mp", "div", "prime",
        # relations
        "leq", "geq", "neq", "approx", "equiv", "sim", "propto", "ll", "gg",
        # analysis / geometry
        "infty", "partial", "nabla", "perp", "parallel", "angle",
        "cdots", "ldots", "dots",
        # arrows
        "rightarrow", "to", "leftarrow", "leftrightarrow", "Rightarrow",
    }
)
# Mirrors richtext.ts's `\mathrm{...}` / `\mathit{...}` / `\mathbf{...}`
# style-group handling (`\mathbf` arrives with Origin's `\b(...)` bold run --
# calc.figure_origin_escapes).
_STYLE_COMMANDS = frozenset({"mathrm", "mathit", "mathbf"})
# Mirrors richtext.ts's structural nodes: `\frac{a}{b}`, `\sqrt{x}`,
# `\sqrt[n]{x}` (MAIN #28). matplotlib renders these natively; the frontend
# canvas + DOM renderers draw the matching stacked/radical layout.
_STRUCTURE_COMMANDS = frozenset({"frac", "sqrt"})
# Mirrors richtext.ts's `BIGOPS` table (large operators). matplotlib stacks
# \sum/\prod limits over/under and side-scripts \int/\oint inline -- the
# frontend canvas renderer matches that limits placement.
_BIGOP_COMMANDS = frozenset({"sum", "prod", "int", "oint"})

SUPPORTED_MATHTEXT_COMMANDS = (
    _GREEK_COMMANDS
    | _SYMBOL_COMMANDS
    | _STYLE_COMMANDS
    | _STRUCTURE_COMMANDS
    | _BIGOP_COMMANDS
)


def _uses_only_supported_commands(label: str) -> bool:
    """True when every backslash command inside every ``$...$`` region of
    `label` is in `SUPPORTED_MATHTEXT_COMMANDS`. Text OUTSIDE `$...$` is
    never scanned -- a stray backslash there is the caller's problem, not
    this gate's (and richtext.ts itself only ever considers commands inside
    math regions). Assumes a balanced (even) unescaped-`$` count, as
    guaranteed by `safe_mathtext_label` calling this only after that check.
    """
    segments = _UNESCAPED_DOLLAR.split(label)
    for i, segment in enumerate(segments):
        if i % 2 == 0:
            continue  # literal text outside $...$
        for m in _COMMAND.finditer(segment):
            if m.group(1) not in SUPPORTED_MATHTEXT_COMMANDS:
                return False
    return True


@lru_cache(maxsize=1)
def _parser() -> Any:
    """The mathtext trial parser (cached -- construction is not free)."""
    with heavy_imports("matplotlib.mathtext"):
        from matplotlib.mathtext import MathTextParser

    return MathTextParser("agg")


def safe_mathtext_label(label: str) -> str:
    """Return ``label`` unchanged when it renders safely; else de-math it.

    - No ``$`` at all: fast path, returned as-is (byte-identical to today).
    - Odd count of unescaped ``$``: matplotlib already treats the whole
      string as literal text -- returned as-is.
    - Balanced ``$...$`` regions using only commands the frontend's
      richtext.ts subset also accepts (`SUPPORTED_MATHTEXT_COMMANDS`), AND
      that trial-parse successfully with matplotlib's mathtext parser ->
      unchanged (mathtext renders it at export, matching the screen).
      Otherwise (an out-of-subset command, e.g. ``\\frac``/``\\sqrt``/
      ``\\sum``, OR a parse failure even within the subset, e.g. unbalanced
      braces) -> every unescaped ``$`` is escaped to ``\\$`` so matplotlib
      renders the literal string (dollars visible) instead of raising at
      savefig time OR silently rendering richer math than the screen ever
      showed.
    """
    # Origin escapes (\+( \-( \g( \b( \i() become the mathtext subset first,
    # exactly as the screen's richtext.ts does (calc.figure_origin_escapes).
    original = label
    label = origin_escapes_to_mathtext(label)
    if not label or "$" not in label:
        return label
    # A label that cannot render as math falls back to the text the user
    # TYPED, as the screen's literal fallback does -- never to the rewritten
    # one (review finding: `\$^{...}$` reached the figure).
    literal = _UNESCAPED_DOLLAR.sub(r"\\$", original)
    n_math = len(_UNESCAPED_DOLLAR.findall(label))
    if n_math == 0 or n_math % 2 == 1:
        # Zero unescaped $ (all \$-escaped) or an odd count: matplotlib
        # already renders the whole string as literal text -- leave it be.
        return label
    # The screen's rule (richtext.ts parseRichText): in a math-bearing label a
    # backslash in a TEXT segment (outside $...$; `\$` is a literal dollar)
    # makes the whole label literal. matplotlib draws such a label part math,
    # part raw -- e.g. a literal Origin run beside a converted one (review
    # finding: "\g(\+(2)) M\+(2)" was literal on screen, M² in the export).
    text_segments = _UNESCAPED_DOLLAR.split(label)[0::2]
    if any("\\" in seg.replace("\\$", "") for seg in text_segments):
        return literal
    if not _uses_only_supported_commands(label):
        return literal
    # The trial parse runs on matplotlib's ONE shared mathtext parser, which is
    # not thread-safe: an unlocked concurrent parse could fail spuriously here
    # (silently de-mathing a valid label) or corrupt a render's own parse.
    # Bounded acquire (never blocks forever): every caller already inside a
    # render_scope reacquires immediately (RLock re-entrant, effectively
    # free); a standalone caller pays the same timeout/RenderLockTimeout
    # contract as a full render.
    try:
        with acquire_render_lock():
            _parser().parse(label)
    except RenderLockTimeout:
        # NOT a parse failure -- the lock itself is stuck/contended. Let it
        # propagate (-> HTTP 503 at the route), never silently de-math a
        # label just because the render lock is busy.
        raise
    except Exception:  # ANY parse failure means "render literal", never raise
        return literal
    return label


def series_display_name(label: str, unit: str, legend: str | None = None) -> str:
    """The legend text for ONE exported series.

    ``label``/``unit`` are the DATA's own channel label and unit, and the
    default composition is the long-standing ``"label (unit)"`` (bare
    ``label`` when the channel has no unit).

    ``legend`` is the user's per-series legend override (BUG-014) and is
    used VERBATIM when present -- unit included or not, exactly as typed.
    That is the on-screen rule: ``frontend/src/lib/uplotOpts.ts`` resolves a
    series' legend as ``args.seriesLabels?.[i] ?? (unit ? "label (unit)" :
    label)``, so a rename REPLACES the whole label there. The backend used to
    receive a rename as a rewritten ``dataset.labels[ch]`` and append the
    channel's unit to it a second time, so "Loop 1" exported as
    "Loop 1 (au)"; the override now rides its own presentation field
    (``series_styles[i].legend``) and the wire's ``dataset`` keeps the DATA's
    labels and units.

    An EMPTY override is honoured verbatim too (a blank legend entry), for
    the same reason: ``??`` on the screen side only falls back on
    null/undefined, so ``""`` blanks the on-screen label rather than
    restoring the derived one.
    """
    if legend is not None:
        return legend
    return with_unit(label, unit)


class _Labelled(Protocol):
    @property
    def label(self) -> str: ...
    @property
    def unit(self) -> str: ...


_MAX_TITLE_NAMES = 3
_MAX_LIST_CHARS = 32  # a list of four or more names this long or shorter is printed whole


def common_stem(names: Sequence[str]) -> str:
    """The name stem every name starts with ("SLD" of "SLD median", "SLD 2.5%"; "R" of "R++"),
    or "" when there is none. A stem ends at a word edge: "Rpp" and "Rmm" share none. Screen leg:
    ``sharedAxisTitle.commonStem``."""
    if len(names) < 2:
        return ""
    p = os.path.commonprefix(list(names))

    def edge(n: str) -> bool:
        return not p[-1:].isalnum() or not n[len(p) : len(p) + 1].isalnum()

    while p and not all(edge(n) for n in names):
        p = p[:-1]
    return re.sub(r"(?:[^\w%)\]]|_)+$", "", p).strip()


def quantity_text(shown: Sequence[str], unit: str = "") -> str:
    """One unit group's quantity text: every name joined while there are at most three or the list
    fits ``_MAX_LIST_CHARS``, else the stem the names share, else nothing: the unit alone titles the
    axis ("Value" only where there is no unit either) -- never a count and never an ellipsis
    (printed in an export it reads as a defect). Screen leg: ``sharedAxisTitle``."""
    joined = ", ".join(shown)
    if len(shown) <= _MAX_TITLE_NAMES or len(joined) <= _MAX_LIST_CHARS:
        return joined
    return common_stem(shown) or ("" if unit else "Value")


_SOURCE_PREFIX = re.compile(r"^(.+?): (.+)$")


def overlays_sheets(labels: Sequence[str]) -> bool:
    """A page whose curves come from more than one sheet: their labels carry two or more different
    "Book7: " prefixes (a single-sheet graph has none). Screen: ``overlaysSheets``."""
    return len({m.group(1) for n in labels if (m := _SOURCE_PREFIX.match(n))}) > 1


def strip_sheet(name: str, label: str) -> str:
    """``name`` (a curve's auto legend text, which starts with its data ``label``) without the
    "Book7: " sheet prefix of ``label``; ``name`` itself when ``label`` has none."""
    m = _SOURCE_PREFIX.match(label)
    return name[len(label) - len(m.group(2)):] if m and name.startswith(label) else name


def shared_axis_title(series: Sequence[_Labelled], strip_source: bool = False) -> str:
    """The auto title of a Y axis that carries several series: a JOINT title.

    Series are grouped by unit in first-appearance order; each group names
    its distinct quantities ("R1, R2 (ohm)"; past three that do not fit: their stem, else the unit)
    and groups are joined with " / " ("Resistance (ohm) / Voltage (V)"), so
    a mixed-unit axis is no longer blank (origin gap audit 2 #11). Every
    series sharing one quantity and unit keeps "Moment (emu)". Reads the
    DATA's label/unit, never a legend rename. The screen leg is
    ``frontend/src/lib/sharedAxisTitle.ts``; both read the cases in
    ``tests/fixtures/wire/shared_axis_title.json``.

    ``strip_source``: a graph drawn from several sheets names its curves
    "Book7: Magnetic". When every name in a unit group has such a prefix and no
    two share one, the prefix is the source, not the quantity, and is dropped
    ("Magnetic (10⁻⁶ Å⁻²)", not "Book7: Magnetic, Book2: Magnetic, ...").
    """
    groups: dict[str, list[str]] = {}
    for s in series:
        groups.setdefault(s.unit or "", []).append(s.label)
    parts: list[str] = []
    for unit, all_names in groups.items():
        found = [_SOURCE_PREFIX.match(n) for n in all_names]
        bare = (
            strip_source
            and len(all_names) > 1
            and all(found)
            and len({m.group(1) for m in found if m}) == len(all_names)
        )
        raw = [m.group(2) for m in found if m] if bare else all_names
        shown = [n for n in dict.fromkeys(raw) if n]
        quantity = quantity_text(shown, unit)
        part = f"{quantity} ({display_unit(unit)})".strip() if unit else quantity
        if part:
            parts.append(part)
    return " / ".join(parts)
