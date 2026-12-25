"""Tokenizer, grammar check and shunting-yard for ``calc.fit_equation`` (P2.7).

Pure calc layer, split out of ``fit_equation`` so the evaluator stays small.
Every syntax error is an ``EquationSyntaxError`` carrying the character span
``[start, end)`` it is about, in code-point offsets into the ORIGINAL string
(before a leading ``y =`` / ``f(x) =`` is stripped), so an editor can mark it.
Messages are ASCII-only (non-ASCII input is echoed as ``\\uXXXX`` escapes),
matching the HTTP error-text convention of ``routes/peaks_batch``.

Grammar (Python-flavoured): numbers, ``x``, parameters, the constants
``pi``/``e``, functions ``name(expr, ...)`` with a fixed argument count
(``FUNCTION_NAMES`` take one; ``MULTI_ARG_FUNCTIONS`` maps the others --
``min``/``max``, the conditional ``if(cond, a, b)``, ``voigt`` and the Bessel
family -- to theirs), parentheses, the comparisons ``< <= > >= == !=``
(binding loosest of all; they give 1.0 / 0.0, for ``if``), binary
``+ - * / ^`` and ``**`` (a synonym of ``^``: right-associative, binding
tighter than unary minus on its left -- ``-x**2`` is ``-(x**2)`` -- and
looser on its right -- ``2**-1`` is ``2**(-1)``), and unary ``+``/``-``.
There is no implicit multiplication (``2x`` is an error that says so).

Unary minus has two encodings, deliberately. At the start of an expression or
after ``(`` it is the historical ``0 - operand`` (bit-identical to every
equation that already worked, including the golden set). After a binary
operator or another sign it is a prefix ``neg`` token; the historical
``0 -`` encoding was simply wrong there (``3*-2`` gave -2, ``2^-3`` gave -2,
``3--2`` gave 1), so only those previously-wrong results change.

MATLAB PARITY, NEEDS VERIFICATION. ``^`` (and ``**``) are right-associative
here and a sign after ``^`` binds only the next power chain: ``2^3^2`` is
``2^(3^2)`` = 512 and ``2^-3^2`` is ``2^(-(3^2))`` = 2^-9. MATLAB evaluates
``^`` LEFT to right (``2^3^2`` = 64 there). The right-associative ``2^3^2``
predates P2.7 (the shunting-yard's ``^`` rule); it is kept as-is and pinned by
``tests/test_calc_equation_syntax.py`` so it cannot change silently, pending a
check against ``quantized_matlab``'s parseEquation (not available when this
was written).

Numbers start on any Unicode decimal digit (``str.isdigit`` + ``float``),
exactly as before P2.7, so a saved model written with fullwidth digits keeps
validating; a digit ``float`` cannot read (a superscript ``2``) is a
positioned "Malformed number".
"""

from __future__ import annotations

import math
import re
from typing import Any

__all__ = [
    "CONSTANTS",
    "FUNCTION_ARITY",
    "FUNCTION_NAMES",
    "MULTI_ARG_FUNCTIONS",
    "EquationSyntaxError",
    "MAX_EQUATION_CHARS",
    "parse_tokens",
]

# One-argument functions. (The frontend LaTeX preview pins this tuple.)
FUNCTION_NAMES: tuple[str, ...] = (
    "exp", "log", "ln", "log10", "sqrt", "abs", "sin", "cos", "tan", "asin", "acos",
    "atan", "sinh", "cosh", "tanh", "coth", "erf", "erfc", "sign", "floor",
    "ceil", "round", "gamma", "heaviside", "step",
)
# Functions of more than one argument -> their argument count.
MULTI_ARG_FUNCTIONS: dict[str, int] = {
    "min": 2, "max": 2, "if": 3, "voigt": 3,
    "besselj": 2, "bessely": 2, "besseli": 2, "besselk": 2,
}
FUNCTION_ARITY: dict[str, int] = {**dict.fromkeys(FUNCTION_NAMES, 1), **MULTI_ARG_FUNCTIONS}
# Names added after models were already being saved. Each is a function only
# when CALLED -- ``gamma(x)`` -- and otherwise still a parameter, so a saved
# Lorentzian ``A*gamma^2/((x-x0)^2+gamma^2)`` keeps its meaning.
_CALL_ONLY = frozenset({"ln", "gamma", "heaviside", "step", *MULTI_ARG_FUNCTIONS})
_FUNCTION_SET = frozenset(FUNCTION_ARITY)
CONSTANTS: dict[str, float] = {"pi": math.pi, "e": math.e}
# Binary operators, plus the prefix "neg" (between * / and ^: see the module doc).
# Comparisons bind loosest: ``x < a + b`` is ``x < (a + b)``.
_COMPARISONS = ("<=", ">=", "==", "!=", "<", ">")
_PREC = {"+": 1.0, "-": 1.0, "*": 2.0, "/": 2.0, "neg": 2.5, "^": 3.0,
         **dict.fromkeys(_COMPARISONS, 0.5)}
_VALUE_TYPES = ("number", "x", "param")
_LHS = re.compile(r"^\s*(y|f\(x\))\s*=\s*")

Token = dict[str, Any]


#: Longest equation accepted, far above any hand-written or library model.
MAX_EQUATION_CHARS = 2000

def _ascii(text: str) -> str:
    return text.encode("ascii", "backslashreplace").decode("ascii")


class EquationSyntaxError(ValueError):
    """A syntax error at ``[start, end)`` (code points of the original text)."""

    def __init__(self, message: str, start: int, end: int) -> None:
        self.start = start
        self.end = max(end, start + 1)
        #: The message without its column suffix, for callers that parse a
        #: REWRITTEN string whose columns mean nothing to the user
        #: (``calc.fit_constraints``).
        self.detail = _ascii(message)
        self._message = message
        super().__init__(f"{self.detail} (column {start + 1})")

    def __reduce__(self) -> tuple[type[EquationSyntaxError], tuple[str, int, int]]:
        # BaseException pickles as ``cls(*self.args)``; args is the one
        # formatted string, which this three-argument constructor cannot
        # take -- so copy/deepcopy/pickle rebuild from the real arguments.
        return (type(self), (self._message, self.start, self.end))


def _tok(kind: str, value: Any, start: int, end: int, text: str) -> Token:
    return {"type": kind, "value": value, "start": start, "end": end, "text": text}


def _number(s: str, pos: int, base: int) -> tuple[Token, int]:
    start, n = pos, len(s)
    while pos < n and (s[pos].isdigit() or s[pos] == "."):
        pos += 1
    if pos < n and s[pos] in "eE":
        pos += 1
        if pos < n and s[pos] in "+-":
            pos += 1
        while pos < n and s[pos].isdigit():
            pos += 1
    text = s[start:pos]
    try:
        value = float(text)
    except ValueError:
        raise EquationSyntaxError(f'Malformed number "{text}"', base + start, base + pos) from None
    return _tok("number", value, base + start, base + pos, text), pos


def _identifier(s: str, pos: int, base: int, params: list[str], spans: dict[str, tuple[int, int]]
                ) -> tuple[Token, int]:
    start, n = pos, len(s)
    pos += 1
    # The historical rule, kept exactly: a letter or "_" starts a name and
    # letters / digits / "_" continue it (str.isalnum, so saved models with
    # names like "A\u2080" or "\u03c4" keep parsing). str.isidentifier() would
    # break those AND swallow "\u00b7" (a middle dot typed as "times") into
    # a parameter name. A mistyped "x\u00b2" stays a parameter, but the
    # before-run summary then says x is unused.
    while pos < n and (s[pos].isalnum() or s[pos] == "_"):
        pos += 1
    name = s[start:pos]
    a, b = base + start, base + pos
    look = pos
    while look < n and s[look] in " \t":
        look += 1
    called = look < n and s[look] == "("
    if name in _FUNCTION_SET and (called or name not in _CALL_ONLY):
        return _tok("function", name, a, b, name), pos
    # A non-function identifier directly followed by "(" is a call of an
    # unknown symbol (there is no implicit multiplication in this grammar).
    if called:
        if name in CONSTANTS or name == "x":
            raise EquationSyntaxError(f'"{name}" cannot be called as a function', a, b)
        raise EquationSyntaxError(
            f'Unknown function "{name}". Known functions: ' + ", ".join(sorted(FUNCTION_ARITY)),
            a, b,
        )
    if name in CONSTANTS:
        tok = _tok("number", CONSTANTS[name], a, b, name)
        tok["const"] = name
        return tok, pos
    if name == "x":
        return _tok("x", "x", a, b, name), pos
    if name not in params:
        params.append(name)
        spans[name] = (a, b)
    return _tok("param", params.index(name), a, b, name), pos


def _tokenize(s: str, base: int) -> tuple[list[Token], list[str], dict[str, tuple[int, int]]]:
    tokens: list[Token] = []
    params: list[str] = []
    spans: dict[str, tuple[int, int]] = {}
    pos, n = 0, len(s)
    prev = "start"  # start | value | operator | lparen | function
    while pos < n:
        ch = s[pos]
        if ch in " \t":
            pos += 1
            continue
        if ch.isdigit() or (ch == "." and pos + 1 < n and s[pos + 1].isdigit()):
            tok, pos = _number(s, pos, base)
            tokens.append(tok)
            prev = "value"
            continue
        if ch.isalpha() or ch == "_":
            tok, pos = _identifier(s, pos, base, params, spans)
            tokens.append(tok)
            prev = "function" if tok["type"] == "function" else "value"
            continue
        a = base + pos
        if s.startswith("**", pos):
            tokens.append(_tok("operator", "^", a, a + 2, "**"))
            prev = "operator"
            pos += 2
            continue
        cmp_op = next((c for c in _COMPARISONS if s.startswith(c, pos)), None)
        if cmp_op is not None:
            tokens.append(_tok("operator", cmp_op, a, a + len(cmp_op), cmp_op))
            prev = "operator"
            pos += len(cmp_op)
            continue
        if ch in "=!":
            raise EquationSyntaxError(
                f'"{ch}" is not an operator (compare with ==, !=, <, <=, > or >=)', a, a + 1)
        if ch in "+-*/^(),":
            if ch == "(":
                tokens.append(_tok("lparen", "(", a, a + 1, ch))
                prev = "lparen"
            elif ch == ")":
                tokens.append(_tok("rparen", ")", a, a + 1, ch))
                prev = "value"
            elif ch == ",":
                tokens.append(_tok("comma", ",", a, a + 1, ch))
                prev = "operator"
            elif ch == "-" and prev in ("start", "lparen"):
                tokens.append(_tok("number", 0.0, a, a + 1, ch))  # historical "0 -"
                tokens.append(_tok("operator", "-", a, a + 1, ch))
                prev = "operator"
            elif ch == "-" and prev == "operator":
                tokens.append(_tok("unary", "neg", a, a + 1, ch))
            elif ch == "+" and prev in ("start", "lparen", "operator"):
                pass  # unary plus is the identity
            else:
                tokens.append(_tok("operator", ch, a, a + 1, ch))
                prev = "operator"
            pos += 1
            continue
        raise EquationSyntaxError(f'Unexpected character "{ch}"', a, a + 1)
    return tokens, params, spans


def _missing_operand(op: Token) -> EquationSyntaxError:
    return EquationSyntaxError(
        f'operator "{op["text"]}" is missing an operand', op["start"], op["end"]
    )


def _arity_error(func: Token, end: int) -> EquationSyntaxError:
    n = FUNCTION_ARITY[func["value"]]
    count = "one argument" if n == 1 else f"{n} arguments"
    return EquationSyntaxError(
        f'function "{func["value"]}" takes exactly {count}', func["start"], end)


def _check_sequence(tokens: list[Token], whole: tuple[int, int]) -> None:
    """Walk the tokens as a value/operator alternation, raising the FIRST
    positioned error: missing operand, missing operator, a function without
    ``(``, a wrong argument count, or unbalanced parentheses."""
    expect_value = True
    # Open parentheses: (lparen, its function or None, commas seen so far).
    opens: list[tuple[Token, Token | None, int]] = []
    prev: Token | None = None
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        t = tok["type"]
        if expect_value:
            if t in _VALUE_TYPES:
                expect_value = False
            elif t == "function":
                nxt = tokens[i + 1] if i + 1 < len(tokens) else None
                if nxt is None or nxt["type"] != "lparen":
                    raise EquationSyntaxError(
                        f'function "{tok["value"]}" needs parentheses, e.g. {tok["value"]}(x)',
                        tok["start"], tok["end"])
                opens.append((nxt, tok, 0))
                prev, i = nxt, i + 2
                continue
            elif t == "lparen":
                opens.append((tok, None, 0))
            elif t == "unary":
                pass
            elif prev is not None and prev["type"] in ("operator", "unary"):
                raise _missing_operand(prev)  # "a*)", "a+*b", "a-,"
            elif prev is not None and prev["type"] == "comma":
                func = opens[-1][1]
                assert func is not None  # a comma is only accepted inside a call
                raise EquationSyntaxError(
                    f'function "{func["value"]}" is missing an argument after ","',
                    func["start"], tok["end"])
            elif t == "rparen" and prev is not None and prev["type"] == "lparen":
                func = opens[-1][1]
                if func is not None:
                    raise EquationSyntaxError(
                        f'function "{func["value"]}" is missing its argument',
                        func["start"], tok["end"])
                raise EquationSyntaxError("Empty parentheses", prev["start"], tok["end"])
            elif t == "operator":
                raise _missing_operand(tok)  # "*x", "(*x)"
            elif t == "rparen" and not opens:
                raise EquationSyntaxError(
                    'Mismatched parentheses: unmatched ")"', tok["start"], tok["end"])
            else:
                raise EquationSyntaxError(f'Unexpected "{tok["text"]}"', tok["start"], tok["end"])
        elif t == "operator":
            expect_value = True
        elif t == "rparen":
            if not opens:
                raise EquationSyntaxError(
                    'Mismatched parentheses: unmatched ")"', tok["start"], tok["end"])
            _, func, commas = opens.pop()
            if func is not None and commas + 1 != FUNCTION_ARITY[func["value"]]:
                raise _arity_error(func, tok["end"])
        elif t == "comma":
            lparen, func, commas = opens[-1] if opens else (tok, None, 0)
            if func is None:
                raise EquationSyntaxError('Unexpected ","', tok["start"], tok["end"])
            if commas + 1 >= FUNCTION_ARITY[func["value"]]:
                raise _arity_error(func, tok["end"])
            opens[-1] = (lparen, func, commas + 1)
            expect_value = True
        else:
            raise EquationSyntaxError(
                f'Missing operator before "{tok["text"]}" (write "*" to multiply)',
                tok["start"], tok["end"])
        prev = tok
        i += 1
    if expect_value:
        if prev is not None and prev["type"] in ("operator", "unary"):
            raise _missing_operand(prev)
        if not opens:
            raise EquationSyntaxError("Expected a value", *whole)
    if opens:
        lparen, func, _ = opens[-1]
        start = func["start"] if func is not None else lparen["start"]
        raise EquationSyntaxError(
            'Mismatched parentheses: "(" is never closed', start, lparen["end"])


def _should_pop(stack_op: str, new_op: str) -> bool:
    sp, np_ = _PREC[stack_op], _PREC[new_op]
    return sp > np_ if new_op == "^" else sp >= np_


def _to_rpn(tokens: list[Token]) -> list[Token]:
    """Shunting-yard. ``_check_sequence`` has already proven the token stream
    well-formed, so this cannot meet an unbalanced parenthesis."""
    rpn: list[Token] = []
    op_stack: list[Token] = []
    for tok in tokens:
        ttype = tok["type"]
        if ttype in _VALUE_TYPES:
            rpn.append(tok)
        elif ttype in ("function", "unary", "lparen"):
            op_stack.append(tok)  # prefix: pushed without popping anything
        elif ttype == "operator":
            while (op_stack and op_stack[-1]["type"] in ("operator", "unary")
                   and _should_pop(op_stack[-1]["value"], tok["value"])):
                rpn.append(op_stack.pop())
            op_stack.append(tok)
        elif ttype == "comma":  # end of one argument: flush it, keep the "("
            while op_stack[-1]["type"] != "lparen":
                rpn.append(op_stack.pop())
        elif ttype == "rparen":
            while op_stack[-1]["type"] != "lparen":
                rpn.append(op_stack.pop())
            op_stack.pop()  # discard '('
            if op_stack and op_stack[-1]["type"] == "function":
                rpn.append(op_stack.pop())
    while op_stack:
        rpn.append(op_stack.pop())
    return rpn


def _check_arity(rpn: list[Token], whole: tuple[int, int]) -> None:
    """Defensive backstop: RPN that would under/overflow the eval stack. The
    sequence check should make this unreachable."""
    depth = 0
    for tok in rpn:
        ttype = tok["type"]
        if ttype in _VALUE_TYPES:
            depth += 1
        elif ttype == "operator":
            if depth < 2:
                raise _missing_operand(tok)
            depth -= 1
        elif ttype == "function":
            n_args = FUNCTION_ARITY[tok["value"]]
            if depth < n_args:
                raise EquationSyntaxError(f'"{tok["text"]}" is missing its operand',
                                          tok["start"], tok["end"])
            depth -= n_args - 1
        elif depth < 1:  # unary
            raise EquationSyntaxError(f'"{tok["text"]}" is missing its operand',
                                      tok["start"], tok["end"])
    if depth != 1:
        raise EquationSyntaxError("malformed expression (check operators and parentheses)", *whole)


def parse_tokens(
    eqn_str: str,
    max_chars: int = MAX_EQUATION_CHARS,
) -> tuple[list[Token], list[Token], list[str], dict[str, tuple[int, int]]]:
    """``(tokens, rpn, param_names, param_spans)`` for ``eqn_str``.

    ``param_spans`` maps each parameter to its FIRST occurrence. Raises
    ``EquationSyntaxError`` (a ValueError) with a span on any syntax error.
    """
    if len(eqn_str) > max_chars:
        raise EquationSyntaxError(
            f"equation is too long ({len(eqn_str)} characters; the limit is {max_chars})",
            max_chars, len(eqn_str),
        )
    stripped = eqn_str.strip()
    lead = len(eqn_str) - len(eqn_str.lstrip())
    m = _LHS.match(stripped)
    cut = m.end() if m else 0
    expr = stripped[cut:]
    whole = (0, max(len(eqn_str), 1))
    if not expr:
        raise EquationSyntaxError("Equation string is empty.", *whole)
    tokens, params, spans = _tokenize(expr, lead + cut)
    _check_sequence(tokens, whole)
    rpn = _to_rpn(tokens)
    _check_arity(rpn, whole)
    return tokens, rpn, params, spans
