r"""A small, safe arithmetic language for derived reflectivity parameters.

Pure calc layer, used by :class:`quantized.calc.refl_model.ReflParams`. A derived
parameter is an expression of other parameters, e.g. ``L2.thickness`` =
``500 - L1.thickness`` (a sum constraint) or ``S2.L1.sld`` = ``L1.sld*1.02``.

The text is never handed to ``eval``/``exec``: it is cut into tokens and read by
a recursive-descent parser into a tree that only this module evaluates. The
language (shared with the TypeScript editor through
``tests/fixtures/refl_expr_cases.json``):

* numbers ``1``, ``1.5``, ``1e-6``; names ``[A-Za-z_][A-Za-z0-9_.]*``;
* ``+ - * / **`` and unary minus, parentheses; ``**`` is right-associative and
  binds tighter than a unary minus on its left (``-2**2`` is ``-4``), while its
  exponent may carry a unary minus (``2**-1``);
* ``min`` and ``max`` (one or more arguments), ``abs`` and ``sqrt`` (one).

Errors are :class:`ExprError` (a ``ValueError``) with a ``kind``: ``syntax``
(tokens, structure, arity), ``unknown`` (a name or function that is not
defined), ``domain`` (division by zero, ``sqrt`` of a negative, a result that is
not finite) and, for a system of expressions, ``cycle``.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Hashable, Iterable, Iterator, Mapping
from typing import Any, TypeVar

__all__ = ["Expr", "ExprError", "compile_expr", "evaluate", "evaluate_system", "topological_order"]

MAX_DEPTH = 64  # nesting of parentheses / unary minus / exponents; the parser is recursive
_FUNCTIONS: dict[str, tuple[int, int | None, Callable[..., float]]] = {
    "min": (1, None, min),
    "max": (1, None, max),
    "abs": (1, 1, abs),
    "sqrt": (1, 1, math.sqrt),
}
_NUMBER = re.compile(r"(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_.]*")
_SPACE = " \t\r\n"
_Node = tuple[Any, ...]
K = TypeVar("K", bound=Hashable)


class ExprError(ValueError):
    """A problem with an expression; ``kind`` is syntax, unknown, domain or cycle."""

    def __init__(self, kind: str, message: str) -> None:
        super().__init__(message)
        self.kind = kind


def _tokens(text: str) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if ch in _SPACE:
            i += 1
        elif m := _NUMBER.match(text, i):
            out.append(("num", m.group()))
            i = m.end()
        elif m := _NAME.match(text, i):
            out.append(("name", m.group()))
            i = m.end()
        elif text.startswith("**", i):
            out.append(("op", "**"))
            i += 2
        elif ch in "+-*/(),":
            out.append(("op", ch))
            i += 1
        else:
            raise ExprError("syntax", f"unexpected character {ch!r}")
    return out


class _Parser:
    def __init__(self, tokens: list[tuple[str, str]]) -> None:
        self.t = tokens
        self.i = 0
        self.depth = 0

    def peek(self) -> tuple[str, str] | None:
        return self.t[self.i] if self.i < len(self.t) else None

    def take(self, op: str) -> bool:
        tok = self.peek()
        if tok == ("op", op):
            self.i += 1
            return True
        return False

    def enter(self) -> None:
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise ExprError("syntax", "the expression is nested too deeply")

    def parse(self) -> _Node:
        if not self.t:
            raise ExprError("syntax", "the expression is empty")
        node = self.sum()
        if self.peek() is not None:
            raise ExprError("syntax", f"unexpected {self.peek()[1]!r}")  # type: ignore[index]
        return node

    def sum(self) -> _Node:
        node = self.product()
        while True:
            if self.take("+"):
                node = ("bin", "+", node, self.product())
            elif self.take("-"):
                node = ("bin", "-", node, self.product())
            else:
                return node

    def product(self) -> _Node:
        node = self.unary()
        while True:
            if self.take("*"):
                node = ("bin", "*", node, self.unary())
            elif self.take("/"):
                node = ("bin", "/", node, self.unary())
            else:
                return node

    def unary(self) -> _Node:
        if self.take("-"):
            self.enter()
            node: _Node = ("neg", self.unary())
            self.depth -= 1
            return node
        return self.power()

    def power(self) -> _Node:
        base = self.atom()
        if self.take("**"):
            return ("bin", "**", base, self.exponent())
        return base

    def exponent(self) -> _Node:
        self.enter()
        node: _Node = ("neg", self.exponent()) if self.take("-") else self.power()
        self.depth -= 1
        return node

    def atom(self) -> _Node:
        tok = self.peek()
        if tok is None:
            raise ExprError("syntax", "the expression ends where a value is expected")
        kind, text = tok
        self.i += 1
        if kind == "num":
            value = float(text)
            if not math.isfinite(value):
                raise ExprError("domain", f"{text} is too large a number")
            return ("num", value)
        if kind == "name":
            return self.call(text) if self.peek() == ("op", "(") else ("var", text)
        if text == "(":
            self.enter()
            node = self.sum()
            self.depth -= 1
            if not self.take(")"):
                raise ExprError("syntax", "a parenthesis is not closed")
            return node
        raise ExprError("syntax", f"unexpected {text!r}")

    def call(self, name: str) -> _Node:
        spec = _FUNCTIONS.get(name)
        if spec is None:
            raise ExprError("unknown", f"unknown function {name!r} (use min, max, abs or sqrt)")
        self.take("(")
        args: list[_Node] = []
        if not self.take(")"):
            self.enter()
            while True:
                args.append(self.sum())
                if self.take(")"):
                    break
                if not self.take(","):
                    raise ExprError("syntax", f"a parenthesis of {name}(...) is not closed")
            self.depth -= 1
        low, high = spec[0], spec[1]
        if len(args) < low or (high is not None and len(args) > high):
            want = f"{low}" if low == high else f"at least {low}"
            raise ExprError("syntax", f"{name}() takes {want} argument(s), got {len(args)}")
        return ("call", name, args)


def _finite(x: float) -> float:
    if not math.isfinite(x):
        raise ExprError("domain", "the result is not a finite number")
    return x


def _eval(node: _Node, env: Mapping[str, float]) -> float:
    kind = node[0]
    if kind == "num":
        return float(node[1])
    if kind == "var":
        try:
            return float(env[node[1]])
        except KeyError:
            raise ExprError("unknown", f"unknown name {node[1]!r}") from None
    if kind == "neg":
        return -_eval(node[1], env)
    if kind == "call":
        args = [_eval(a, env) for a in node[2]]
        try:
            return _finite(float(_FUNCTIONS[node[1]][2](*args)))
        except ValueError:
            raise ExprError("domain", f"{node[1]}() of {args[0]:g} is not defined") from None
    op, a, b = node[1], _eval(node[2], env), _eval(node[3], env)
    try:
        if op == "+":
            return _finite(a + b)
        if op == "-":
            return _finite(a - b)
        if op == "*":
            return _finite(a * b)
        if op == "/":
            return _finite(a / b)
        return _finite(math.pow(a, b))
    except (ZeroDivisionError, OverflowError, ValueError):
        raise ExprError("domain", f"{a:g} {op} {b:g} is not defined") from None


def _names(node: _Node, into: set[str]) -> None:
    if node[0] == "var":
        into.add(node[1])
    elif node[0] == "neg":
        _names(node[1], into)
    elif node[0] == "bin":
        _names(node[2], into)
        _names(node[3], into)
    elif node[0] == "call":
        for a in node[2]:
            _names(a, into)


class Expr:
    """A parsed expression: the names it reads and :meth:`evaluate`."""

    def __init__(self, text: str, tree: _Node) -> None:
        self.text = text
        self._tree = tree
        found: set[str] = set()
        _names(tree, found)
        self.names = frozenset(found)

    def evaluate(self, env: Mapping[str, float]) -> float:
        return _eval(self._tree, env)


def compile_expr(text: str) -> Expr:
    """Parse ``text``; raises :class:`ExprError` (kind ``syntax``/``unknown``)."""
    return Expr(text, _Parser(_tokens(text)).parse())


def evaluate(text: str, variables: Mapping[str, float] | None = None) -> float:
    """The value of one expression over ``variables``."""
    return compile_expr(text).evaluate(variables or {})


def topological_order(deps: Mapping[K, Iterable[K]]) -> list[K]:
    """Keys of ``deps`` ordered so each comes after the keys it depends on (only
    dependencies that are themselves keys count). A cycle raises
    :class:`ExprError` of kind ``cycle`` naming the keys on it."""
    graph = {k: [d for d in set(ds) if d in deps] for k, ds in deps.items()}
    order: list[K] = []
    state: dict[K, int] = {}  # 1 = on the current path, 2 = done
    for start in graph:
        if state.get(start) == 2:
            continue
        stack: list[tuple[K, Iterator[K]]] = [(start, iter(graph[start]))]
        state[start] = 1
        path = [start]
        while stack:
            node, it = stack[-1]
            nxt = next(it, None)
            if nxt is None:
                stack.pop()
                path.pop()
                state[node] = 2
                order.append(node)
            elif state.get(nxt) == 1:
                ring = path[path.index(nxt):]
                raise ExprError("cycle", "these refer to each other: "
                                + ", ".join(str(k) for k in ring))
            elif state.get(nxt) != 2:
                state[nxt] = 1
                path.append(nxt)
                stack.append((nxt, iter(graph[nxt])))
    return order


def evaluate_system(
    system: Mapping[str, str], variables: Mapping[str, float] | None = None
) -> dict[str, float]:
    """Evaluate expressions that may use each other and ``variables``, in
    dependency order. Raises :class:`ExprError` (``cycle``, ``unknown``, ...)."""
    trees = {name: compile_expr(text) for name, text in system.items()}
    known = dict(variables or {})
    order = topological_order({n: e.names for n, e in trees.items()})
    out: dict[str, float] = {}
    for name in order:
        missing = sorted(x for x in trees[name].names if x not in known and x not in out)
        if missing:
            raise ExprError("unknown", f"{name}: unknown name {missing[0]!r}")
        out[name] = trees[name].evaluate({**known, **out})
    return {n: out[n] for n in system}
