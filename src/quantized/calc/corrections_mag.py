"""The magnetometry unit-conversion step of ``corrections`` (step 5).

Pure calc layer, split out of :mod:`quantized.calc.corrections` (module
ceiling). Departure from MATLAB ``applyCorrections``: the unit labels follow
the converted values, and a ``momentUnit`` it cannot apply is refused instead
of being ignored.

Which columns a moment unit applies to is ``params["momentColumns"]``:

* ``"moment"`` (default): only total-moment columns -- a unit of the emu or
  A.m^2 family (any SI prefix, J/T), or a BLANK unit under a "Moment" /
  "Magnetization" label (also "DC moment", "Long moment", ...). A column in any other unit
  (temperature, field,
  time, angle, an already normalised emu/g) is left alone. ``A.m^2`` as the
  target converts emu columns only.
* ``"all"``: every numeric column (MATLAB's behaviour).
* ``"recorded"``: for replaying a correction saved before the choice existed:
  every numeric column, and a missing mass or volume changes nothing.

In the first two, a missing mass or volume (or no moment column) is refused.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np

from .magnetometry_unit_names import RAW_MOMENT_TO_EMU, canonical_unit
from .transform_units import unit_product, unit_quotient
from .units import convert_units

__all__ = ["MOMENT_COLUMN_CHOICES", "apply_mag_units"]

MOMENT_COLUMN_CHOICES = ("moment", "all", "recorded")
_MOMENT_LABEL = re.compile(
    r"\s*(?:(?:dc|ac|vsm|long|longitudinal|magnetic|total)\s+)*(?:moment|magneti[sz]ation)\b",
    re.IGNORECASE,
)

#: ``momentUnit`` values the step understands ("" / "emu" leave the values).
_MOMENT_UNITS = ("", "emu", "emu (raw)", "emu/g", "emu/cm³", "kA/m", "A·m²")


def _is_moment(unit: str, label: str, target: str) -> bool:
    if not unit.strip():
        return _MOMENT_LABEL.match(label) is not None
    canonical = canonical_unit(unit.replace("(raw)", ""))
    if canonical not in RAW_MOMENT_TO_EMU:
        return False
    return target != "A·m²" or canonical.endswith("emu")


def apply_mag_units(
    params: dict[str, Any],
    time: np.ndarray,
    values: np.ndarray,
    numeric: list[int],
    units: Sequence[str],
    labels: Sequence[str],
    scale_errors: Callable[..., None],
    set_signal_unit: Callable[[int, str], None],
) -> tuple[np.ndarray, str | None]:
    """Convert x (field, from Oe) and the numeric channels (moment, from emu).

    ``values`` is changed in place and ``set_signal_unit`` relabels each scaled
    channel. Returns ``(time, x_unit)``; ``x_unit`` is None when x is unchanged.
    """
    m_unit = params.get("momentUnit") or ""
    if m_unit not in _MOMENT_UNITS:
        raise ValueError(
            f"unsupported momentUnit {ascii(m_unit)}; use emu, emu/g, "
            "emu/cm\\u00b3, kA/m or A\\u00b7m\\u00b2"
        )

    x_unit: str | None = None
    f_unit = params.get("fieldUnit", "")
    if f_unit and f_unit != "Oe (raw)":
        target = f_unit.replace(" (raw)", "")
        time = np.asarray(convert_units(time, "Oe", target)[0], dtype=float)
        converted = convert_units(np.asarray([0.0, 1.0]), "Oe", target)[0]
        scale_errors("x", float(converted[1] - converted[0]))
        if target.strip().lower() != "oe":
            x_unit = convert_units(0.0, "Oe", target)[1]

    choice = params.get("momentColumns") or "moment"
    if choice not in MOMENT_COLUMN_CHOICES:
        raise ValueError(f"momentColumns must be one of {', '.join(MOMENT_COLUMN_CHOICES)}")

    factor: float | None = None
    per = ""  # the unit the moment was divided by
    if m_unit == "emu/g":
        if (params.get("sampleMass") or 0.0) > 0:
            factor, per = 1.0 / params["sampleMass"], "g"
        elif choice != "recorded":
            raise ValueError("emu/g needs a sample mass (sampleMass, in grams) above zero")
    elif m_unit in ("emu/cm³", "kA/m"):
        if (params.get("sampleVolume") or 0.0) > 0:
            factor, per = 1.0 / params["sampleVolume"], "cm³"
        elif choice != "recorded":
            raise ValueError(
                f"{ascii(m_unit)} needs a sample volume (sampleVolume, in cm^3) above zero"
            )
    elif m_unit == "A·m²":
        factor = 1e-3
    if factor is None:
        return time, x_unit
    if choice == "moment":
        numeric = [k for k in numeric if _is_moment(units[k], labels[k], m_unit)]
        if not numeric:
            raise ValueError(
                f"no moment column to convert to {ascii(m_unit)}: none has an emu or A.m^2 "
                'unit (set the column units, or momentColumns="all")'
            )
    if not numeric:
        return time, x_unit

    values[:, numeric] = values[:, numeric] * factor
    if choice == "moment":  # only the errors bound to the converted columns
        for k in numeric:
            scale_errors("y", factor, k)
    else:
        scale_errors("y", factor)
    for k in numeric:
        old = units[k].strip()
        if old in ("", "emu", "emu (raw)"):
            set_signal_unit(k, m_unit)
        elif per:  # not labelled emu: say what was actually done to it
            set_signal_unit(k, unit_quotient(old, per))
        else:
            set_signal_unit(k, unit_product("1e-3", old))
    return time, x_unit
