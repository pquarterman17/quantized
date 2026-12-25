"""Function names typed in another case (``SQRT(A)``), respelled.

The Python twin of ``frontend/src/lib/formulaCanonical.ts``: only a name
written as a call is touched, and only when no function has exactly that
spelling, and only when the app's function answers as Excel's does. Column
letters, constants and quoted text keep their case.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

__all__ = ["canonical_calls", "excel_line", "extra_arguments", "unknown_call"]

#: ``formulaExcel.ts``'s EXCEL_DIFFERS, for the functions the server evaluates.
_EXCEL_DIFFERS = {
    "log": "LOG(x) is base 10 in Excel: type log10(x), or log(x) for the natural logarithm",
    "atan2": "ATAN2 takes x first in Excel: here it is atan2(y, x)",
    "floor": "FLOOR(x, step) rounds to a multiple in Excel: "
    "type floor(round(x / step, 9)) * step, or floor(x) for a whole number",
    "round": "ROUND takes halves away from zero in Excel: round(x, n) here takes them to the "
    "even digit",
    "tinv": "TINV is two-tailed in Excel: for TINV(p, df) type tinv(1 - p / 2, df)",
    "finv": "FINV takes the upper tail in Excel: for FINV(p, d1, d2) type finv(1 - p, d1, d2)",
    "norminv": "NORMINV takes a mean and a standard deviation in Excel: "
    "type mean + sd * norminv(p)",
    "besselj": "BESSELJ takes x first in Excel: here it is besselj(n, x)",
    "bessely": "BESSELY takes x first in Excel: here it is bessely(n, x)",
}

#: ``formulaExcel.ts``'s MAX_ARGS: the element-wise functions, which ignore what follows
#: (``tests/test_column_formula_case.py`` holds the two tables equal).
_MAX_ARGS = {
    name: most
    for most, names in {
        1: """sin cos tan asin acos atan arcsin arccos arctan sinh cosh tanh exp log ln log10 log2
            sqrt abs sign erf erfc gamma lgamma year month day hour minute second weekday dayofyear
            quarter norminv re real im imag arg angle conj sinc todb fromdb degrees radians trunc
            fact isnan cbrt expm1 log1p erfinv erfcinv digamma""",
        2: """atan2 floor ceil pow round normcdf tpdf tinv chi2pdf chi2inv exppdf expinv poisspdf
            poisscdf heaviside mod combin permut gcd lcm ifnan beta lbeta besselj bessely""",
        3: """weeknum normpdf tcdf chi2cdf fpdf finv gampdf gaminv betapdf betainv lognpdf logninv
            wblpdf wblinv expcdf binopdf binocdf clamp between wrap""",
        4: "fcdf gamcdf betacdf logncdf wblcdf",
        6: "make_date",
    }.items()
    for name in names.split()
}

_QUOTED_OR_CALL = re.compile(
    r"""("[^"]*"?|'[^']*'?)|\b([A-Za-z_]\w*)(?=[ \t]*\()""", re.ASCII
)


def canonical_calls(expr: str, names: Sequence[str]) -> str:
    """``expr`` with each mis-cased function name replaced by the one name of
    ``names`` it matches without regard to case."""

    def swap(m: re.Match[str]) -> str:
        name = m.group(2)
        if m.group(1) is not None or name in names:
            return m.group(0)
        if name.lower() in _EXCEL_DIFFERS:
            return name
        hits = [n for n in names if n.lower() == name.lower()]
        return hits[0] if len(hits) == 1 else name

    return _QUOTED_OR_CALL.sub(swap, expr)


def excel_line(name: str) -> str | None:
    """Why a mis-cased ``name`` was not respelled, or ``None``."""
    return _EXCEL_DIFFERS.get(name.lower()) if name != name.lower() else None


def extra_arguments(expr: str) -> str | None:
    """A call of ``expr`` with more arguments than its function takes, in words.
    Only for a formula being typed: saved ones evaluate as they always did."""
    open_: list[list[object]] = []  # [name or "", commas]
    part = r"""(?:"[^"]*"?|'[^']*'?)|([A-Za-z_]\w*)[ \t]*\(|(\()|(\))|(,)"""
    for m in re.finditer(part, expr, re.ASCII):
        name, bracket, close, comma = m.groups()
        if name or bracket:
            open_.append([(name or "").lower(), 1])
        elif comma and open_:
            open_[-1][1] += 1  # type: ignore[operator]
        elif close and open_:
            fn, args = str(open_[-1][0]), int(str(open_.pop()[1]))
            if args > _MAX_ARGS.get(fn, args):
                return f"{fn}() takes at most {_MAX_ARGS[fn]} argument(s), not {args}"
    return None


def unknown_call(name: str) -> str:
    """Why the server does not evaluate a call of ``name``."""
    return excel_line(name) or f'the function "{name}" is evaluated only in the app'
