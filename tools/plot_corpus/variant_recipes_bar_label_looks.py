"""Per-plot data-label LOOK specimens (ledger F-1250 onward).

``bar_label_looks``: one column plot with its labels on, then ONE label setting moved through
``set %C -q<x>`` (form ``-qm``, position ``-qp``, font size ``-qs``, colour ``-qc``, face ``-qf``)
and the label's format-tree nodes (``Label/FormatString``, ``Label/Rotate``). Each pair is saved
and diffed against the control (F-1235 proved only the on/off bit, byte 372 bit 0x10).
"""

from __future__ import annotations

from variant_data import DataSpec
from variant_types import Family, Read, Variant

_L = "Page/Layers/All/Columns/AllColumns/Label"


def _q(opt: str, val: int) -> Variant:
    return Variant(
        f"q{opt}_{val}",
        steps=("set %C -q 1;", f"set %C -q{opt} {val};"),
        asked={opt: float(val)},
    )


def _qf(opt: str, val: float) -> Variant:
    name = f"q{opt}_{str(val).replace('.', '_')}"
    return Variant(name, steps=("set %C -q 1;", f"set %C -q{opt} {val};"), asked={opt: val})


def _fmt(name: str, node: str, val: str) -> Variant:
    return Variant(name, steps=("set %C -q 1;", f"fmt 0 {_L}/{node} {val}"))


def _offs() -> tuple[Variant, ...]:
    """Offsets (TEA states XOffset 52, YOffset 9) on a column and a horizontal bar, at the centre
    and at the default outside end."""
    out = []
    for kind, plot in (("col", "203 column"), ("hbar", "215 bar")):
        for pos in (1, 4):
            base = (f"worksheet -p {plot};",)
            steps = ("set %C -q 1;", f"set %C -qp {pos};")
            out.append(Variant(f"{kind}_p{pos}", base=base, steps=steps))
            out.append(
                Variant(
                    f"{kind}_p{pos}_off",
                    base=base,
                    steps=(
                        "set %C -q 1;",
                        f"set %C -qp {pos};",
                        f"fmt 0 {_L}/XOffset 52",
                        f"fmt 0 {_L}/YOffset 9",
                    ),
                )
            )
    for kind, plot in (("col", "203 column"), ("hbar", "215 bar")):
        for pos in (1, 4):
            for axis, vals in (("X", (26, 104)), ("Y", (18, 36))):
                for v in vals:
                    out.append(
                        Variant(
                            f"{kind}_p{pos}_{axis.lower()}{v}",
                            base=(f"worksheet -p {plot};",),
                            steps=(
                                "set %C -q 1;",
                                f"set %C -qp {pos};",
                                f"fmt 0 {_L}/{axis}Offset {v}",
                            ),
                        )
                    )
    for size in (7, 28):  # does the offset scale with the label's font size?
        out.append(
            Variant(
                f"col_p4_s{size}",
                base=("worksheet -p 203 column;",),
                steps=("set %C -q 1;", "set %C -qp 4;", f"set %C -qs {size};"),
            )
        )
        out.append(
            Variant(
                f"col_p4_s{size}_x104",
                base=("worksheet -p 203 column;",),
                steps=(
                    "set %C -q 1;",
                    "set %C -qp 4;",
                    f"set %C -qs {size};",
                    f"fmt 0 {_L}/XOffset 104",
                ),
            )
        )
    return tuple(out)


def _digits() -> Variant:
    """Values with many digits, so the automatic text shows how Origin rounds it."""
    vals = (123.456789, 0.000123456, 1234.5, 5, 0.5, 2.25, -7.123456, 98765.4321)
    sets = "".join(f"col(2)[{i + 1}] = {v};" for i, v in enumerate(vals))
    return Variant(
        "auto_digits",
        steps=(
            "win -a {book};" + sets,
            "win -a {page}; page.active = 1; layer -c; layer.plot = 1; set %C -q 1;",
        ),
    )


def _auto_text(name: str, vals: tuple[float, ...]) -> Variant:
    """Twelve values at 6 pt, so every automatic label text stands alone (F-1270: where Origin's
    general text switches to ``E`` notation and how many decimals it keeps)."""
    rows = enumerate(vals, start=1)
    sets = "".join(f"col(1)[{i}] = {i}; col(2)[{i}] = {v!r};" for i, v in rows)
    return Variant(
        name,
        steps=(
            "win -a {book};" + sets + " wks.nRows = 12;",
            "win -a {page}; page.active = 1; layer -c; layer.plot = 1; set %C -q 1;"
            " set %C -qs 6; layer -a;",
        ),
    )


_AUTO_VALUES = {
    "a": (0.1, 0.01, 0.0123456, 0.00999, 0.001, 0.00123456)
    + (0.000999, 0.0001, 0.00012, 0.00001234, 1e-8, 0.0),
    "b": (99999.0, 100000.0, 123456.0, 999999.0, 1234567.0, 12345678.0)
    + (1e9, 12345.6789, 123456.789, 0.5, 1e12, 3e-5),
    "c": (1.23456789, 12.3456789, 123.456789, 1234.56789, 1.5, 2.00001)
    + (3.99999, 0.99999, 0.123456789, 100.0, 7.0, 0.05),
    "d": (-0.0001234, -0.001, -0.00123456, -0.5, -1234567.0, -12345.6789)
    + (-100000.0, -7.123456, -0.01, -99999.0, 0.00055, -3e-6),
    "e": (9999999.0, 10000000.0, 9999999.5, 99999999.0, 0.00099999, 0.0009999999)
    + (0.001000001, 123456.7891234, 0.0005, 0.0025, 1234567.891, 5e-6),
}
_AUTO_TEXTS = tuple(_auto_text(f"auto_text_{k}", v) for k, v in _AUTO_VALUES.items())


BAR_LABEL_LOOKS = Family(
    "bar_label_looks",
    DataSpec("xy", 1),
    ("worksheet -p 203 column;",),
    (
        Variant("control", steps=("set %C -q 1;",), note="labels on, every option default"),
        *(_q("m", v) for v in (1, 3, 4, 5, 6)),
        *(_q("p", v) for v in (1, 2, 3, 5, 6, 7, 8)),
        *(_q("s", v) for v in (8, 24)),
        *(_qf("s", v) for v in (4.5, 9.5, 14.25)),
        *(_q("c", v) for v in (2, 3, 5)),
        _q("f", 3),
        _fmt("rotate_1", "Rotate", "1"),
        _fmt("format_pct", "FormatString", "s:#%"),
        _fmt("format_0_00", "FormatString", "s:0.00"),
        _fmt("format_hash2", "FormatString", "s:#.##"),
        _fmt("xoffset_20", "XOffset", "20"),
        _fmt("yoffset_20", "YOffset", "20"),
        _fmt("autooffset_1", "AutoOffset", "1"),
        *_offs(),
        _digits(),
        *_AUTO_TEXTS,
    ),
    tuple(Read(k, "get", f"q{k}") for k in "mpscf"),
    "column, labels on, one label option at a time (form, position, size, colour, face, format)",
)

def _dec(axis: str, n: int) -> Variant:
    return Variant(
        f"{axis}_dec_{n}",
        steps=(f"layer.{axis}.label.decPlaces = {n};",),
        asked={f"{axis}_dec": float(n)},
    )


AXIS_DECIMALS = Family(
    "axis_decimals",
    DataSpec("xy", 1),
    ("worksheet -p 200 line;",),
    (
        Variant("control", note="the line template as plotted: decimals automatic (-1)"),
        *(_dec("y", n) for n in (0, 1, 2, 3, 6)),
        *(_dec("x", n) for n in (0, 2)),
    ),
    (
        Read("y_dec", "n", "layer.y.label.decPlaces"),
        Read("x_dec", "n", "layer.x.label.decPlaces"),
    ),
    "line, one axis' tick-label decimal places (layer.x|y.label.decPlaces) at a time",
)

FAMILIES_N: tuple[Family, ...] = (BAR_LABEL_LOOKS, AXIS_DECIMALS)
