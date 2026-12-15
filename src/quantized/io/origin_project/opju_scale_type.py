"""Axis SCALE TYPE of a ``.opju`` layer record (ledger F-807, wired by F-831).

In the 100-byte layer record (``opju_layer_record``) the scale field is two bytes, X at 55/56 and
Y at 98/99. Byte 56 / 99 is Origin's ``layer.x.type`` / ``layer.y.type`` minus one; byte 55 / 98 is
8 for the log-like types (log10, ln, log2) and 1 otherwise (the older codes 0, 3, 4 on linear
layers are other flags, not types). Byte 55 / 98 is Origin's ``layer.x|y.minorTicks``, whose
defaults are 1 (linear) and 8 (log): F-1111. The pairs below are the 14 specimens of
``docs/origin_re/specimens_w26.md`` section 2 read back by COM.

Pure functions of the expanded record: no I/O, no app knowledge. Which type the app can draw is
``frontend/src/lib/originScaleType.ts``'s decision; this module only names the code.
"""

from __future__ import annotations

__all__ = [
    "LOG_TYPES",
    "SCALE_NAMES",
    "TYPE_FLAGS",
    "scale_type",
    "layer_scale_types_of",
    "scale_type_pair",
]

SCALE_NAMES: dict[int, str] = {
    1: "linear",
    2: "log10",
    3: "probability",
    4: "probit",
    5: "reciprocal",
    6: "offset_reciprocal",
    7: "logit",
    8: "ln",
    9: "log2",
    10: "weibull",
    11: "linear_like",
    12: "discrete",
    13: "log_like",
    14: "type14",
}
LOG_TYPES = frozenset({2, 8, 9})  # types drawn on a logarithmic axis
# (flag byte, code byte) the specimens wrote for each type >= 3; types 1 and 2 keep the
# older readers' own admission (opju_layer_record._X_SCALES / _Y_SCALES).
TYPE_FLAGS: dict[int, tuple[int, int]] = {
    3: (1, 2), 4: (1, 3), 5: (1, 4), 6: (1, 5), 7: (1, 6), 8: (8, 7), 9: (8, 8),
    10: (1, 9), 11: (1, 10), 12: (1, 11), 13: (1, 12), 14: (1, 13),
}  # fmt: skip
_BY_PAIR = {v: k for k, v in TYPE_FLAGS.items()}


def scale_type_pair(flag: int, code: int) -> int | None:
    """Origin's type for the two scale bytes, or ``None`` when they are the older
    linear / log10 forms or a pair no specimen wrote (fail closed)."""
    return _BY_PAIR.get((flag, code))


def scale_type(buf: bytes, axis: str) -> int | None:
    """The type (3 to 14) of axis ``"x"`` or ``"y"`` in the expanded record ``buf``, or
    ``None`` for linear / log10 / unproven bytes."""
    off = 55 if axis == "x" else 98
    if len(buf) < off + 2:
        return None
    return scale_type_pair(buf[off], buf[off + 1])


def layer_scale_types_of(buf: bytes) -> dict[str, int]:
    """``{"x": type, "y": type}`` of the axes whose type is 3 to 14, read from an expanded layer
    record or an ``.opj`` layer block (the same offsets, ledger F-831)."""
    found = {"x": scale_type(buf, "x"), "y": scale_type(buf, "y")}
    return {k: v for k, v in found.items() if v is not None}
