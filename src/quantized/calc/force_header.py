"""Spring constant and deflection sensitivity from a force file's own header. Pure.

Each instrument writes these differently, so each is read by the key it uses
and the answer says which key it came from; nothing is read by guesswork.

* WSxM ``.curves``: ``wsxm_force_constant`` ("5.33904 N/m").
* Asylum / Igor ``.ibw``: the wave note's ``SpringConstant`` (N/m) and
  ``InvOLS`` / ``Invols`` (m/V, the last one written wins).
* Bruker Nanoscope ``.001``: ``bruker_spring_constant`` and
  ``bruker_deflection_sensitivity`` (nm/V), set by ``io.bruker_force``.
* Anything else: a key whose name holds "spring constant", "force constant"
  or "InvOLS" / "deflection sensitivity", with a unit.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

__all__ = ["Hint", "header_hints"]

_NUM = r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?"
_K_UNITS = {"n/m": 1.0, "nn/nm": 1.0, "pn/nm": 1e-3, "mn/m": 1e-3, "un/m": 1e-6, "n/mm": 1e3}
_S_UNITS = {
    "nm/v": 1.0,
    "m/v": 1e9,
    "um/v": 1e3,
    "a/v": 0.1,
    "pm/v": 1e-3,
    "mm/v": 1e6,
    "nm/mv": 1e3,
}


@dataclass(frozen=True)
class Hint:
    value: float
    source: str


def _with_unit(text: str, table: dict[str, float], default: float | None) -> float | None:
    m = re.search(rf"({_NUM})\s*([A-Za-z\u00b5\u03bc]+\s*/\s*[A-Za-z\u00b5\u03bc]+)?", text)
    if m is None or re.match(r",\d", text[m.end(1) :]):
        return None  # "5,339" may be a decimal comma or thousands: not guessed
    v = float(m.group(1))
    unit = (m.group(2) or "").lower().replace(" ", "").replace("\u00b5", "u").replace("\u03bc", "u")
    if not unit:
        return v * default if default is not None else None
    return v * table[unit] if unit in table else None


def _last_note_value(note: str, key: str) -> str | None:
    out = None
    for line in note.splitlines():
        head, _, rest = line.partition(":")
        if head.strip().lower() == key.lower() and rest.strip():
            out = rest.strip()
    return out


def header_hints(meta: Mapping[str, Any]) -> dict[str, Hint]:
    """``{"spring_constant": Hint, "sensitivity": Hint}``, only what the header holds."""
    out: dict[str, Hint] = {}
    ws = meta.get("wsxm_force_constant")
    if isinstance(ws, str):
        v = _with_unit(ws, _K_UNITS, 1.0)
        if v is not None and v > 0:
            out["spring_constant"] = Hint(v, 'the WSxM header, "Force constant"')
    note = meta.get("igor_note")
    if isinstance(note, str):
        sc = _last_note_value(note, "SpringConstant")
        if sc is not None:
            v = _with_unit(sc, _K_UNITS, 1.0)
            if v is not None and v > 0:
                out["spring_constant"] = Hint(v, 'the Asylum wave note, "SpringConstant"')
        inv = _last_note_value(note, "InvOLS")
        if inv is not None:
            v = _with_unit(inv, _S_UNITS, 1e9)  # no unit: m/V
            if v is not None and v > 0:
                out["sensitivity"] = Hint(v, 'the Asylum wave note, "InvOLS"')
    bk = meta.get("bruker_spring_constant")
    if isinstance(bk, (int, float)) and bk > 0 and "spring_constant" not in out:
        out["spring_constant"] = Hint(float(bk), 'the Bruker header, "Spring Constant"')
    bs = meta.get("bruker_deflection_sensitivity")
    if isinstance(bs, (int, float)) and bs > 0 and "sensitivity" not in out:
        out["sensitivity"] = Hint(float(bs), 'the Bruker header, "Sens. DeflSens"')
    for key, val in meta.items():
        if not isinstance(val, str) or key in ("wsxm_force_constant", "igor_note"):
            continue
        name = re.sub(r"[_\s]+", " ", key).lower()
        if "spring constant" in name or "force constant" in name:
            v = _with_unit(val, _K_UNITS, 1.0)
            if v is not None and v > 0 and "spring_constant" not in out:
                out["spring_constant"] = Hint(v, f'the file header, "{key}"')
        elif "invols" in name or "deflection sensitivity" in name:
            v = _with_unit(val, _S_UNITS, None)
            if v is not None and v > 0 and "sensitivity" not in out:
                out["sensitivity"] = Hint(v, f'the file header, "{key}"')
    return out


def header_notes(meta: Mapping[str, Any]) -> list[str]:
    """Header entries that bear on the calibration but are NOT applied, with the reason."""
    out: list[str] = []
    corr = meta.get("bruker_deflection_sensitivity_correction")
    if corr is not None:
        out.append(
            f"The file also gives a deflection sensitivity correction of {corr}. Not applied: "
            "Bruker documents it for the thermal-tune calibration (the optical lever reads the "
            "cantilever's slope, not its deflection), not as a factor on the stored sensitivity, "
            "and the contact slope of a hard sample does not match it either. Check the contact "
            "slope below: a value other than 1 on a hard sample means the sensitivity is off."
        )
    return out
