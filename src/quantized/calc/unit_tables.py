"""Unit and SI-prefix tables of :mod:`quantized.calc.unit_convert`, split out
to keep that module under the 500-line ceiling. Data only."""

from __future__ import annotations

import numpy as np

__all__: list[str] = []

# Dimension vector order: [M L T I Theta N J]  (kg m s A K mol cd)
_ZERO = (0, 0, 0, 0, 0, 0, 0)

# Base unit registry: name -> (dimension tuple, factor to SI).
_BASE_UNITS: dict[str, tuple[tuple[int, ...], float]] = {
    "m": ((0, 1, 0, 0, 0, 0, 0), 1.0),
    "Ang": ((0, 1, 0, 0, 0, 0, 0), 1e-10),
    "angstrom": ((0, 1, 0, 0, 0, 0, 0), 1e-10),
    "kg": ((1, 0, 0, 0, 0, 0, 0), 1.0),
    "g": ((1, 0, 0, 0, 0, 0, 0), 1e-3),
    "u": ((1, 0, 0, 0, 0, 0, 0), 1.66053906660e-27),
    "amu": ((1, 0, 0, 0, 0, 0, 0), 1.66053906660e-27),
    "s": ((0, 0, 1, 0, 0, 0, 0), 1.0),
    "min": ((0, 0, 1, 0, 0, 0, 0), 60.0),
    "hr": ((0, 0, 1, 0, 0, 0, 0), 3600.0),
    "A": ((0, 0, 0, 1, 0, 0, 0), 1.0),
    "K": ((0, 0, 0, 0, 1, 0, 0), 1.0),
    # Offset temperature SCALES: registered so they parse (dims/scale for the
    # info payload), but a conversion touching one always takes the affine
    # path in `unit_convert` -- never this scale-1.0 ratio (see _offset_scale).
    "C": ((0, 0, 0, 0, 1, 0, 0), 1.0),
    "F": ((0, 0, 0, 0, 1, 0, 0), 1.0),
    "degC": ((0, 0, 0, 0, 1, 0, 0), 1.0),
    "degF": ((0, 0, 0, 0, 1, 0, 0), 1.0),
    "mol": ((0, 0, 0, 0, 0, 1, 0), 1.0),
    "Hz": ((0, 0, -1, 0, 0, 0, 0), 1.0),
    "THz": ((0, 0, -1, 0, 0, 0, 0), 1e12),
    "N": ((1, 1, -2, 0, 0, 0, 0), 1.0),
    "J": ((1, 2, -2, 0, 0, 0, 0), 1.0),
    "eV": ((1, 2, -2, 0, 0, 0, 0), 1.602176634e-19),
    "erg": ((1, 2, -2, 0, 0, 0, 0), 1e-7),
    "cal": ((1, 2, -2, 0, 0, 0, 0), 4.184),
    "W": ((1, 2, -3, 0, 0, 0, 0), 1.0),
    "Pa": ((1, -1, -2, 0, 0, 0, 0), 1.0),
    "bar": ((1, -1, -2, 0, 0, 0, 0), 1e5),
    "atm": ((1, -1, -2, 0, 0, 0, 0), 101325.0),
    "Torr": ((1, -1, -2, 0, 0, 0, 0), 101325.0 / 760.0),
    "mbar": ((1, -1, -2, 0, 0, 0, 0), 100.0),
    # lbf/in^2: the exact pound, standard gravity and inch (NIST SP 811 B.8).
    "psi": ((1, -1, -2, 0, 0, 0, 0), 0.45359237 * 9.80665 / 0.0254**2),
    "GPa": ((1, -1, -2, 0, 0, 0, 0), 1e9),
    "MPa": ((1, -1, -2, 0, 0, 0, 0), 1e6),
    "V": ((1, 2, -3, -1, 0, 0, 0), 1.0),
    "Ohm": ((1, 2, -3, -2, 0, 0, 0), 1.0),
    "ohm": ((1, 2, -3, -2, 0, 0, 0), 1.0),
    "S": ((-1, -2, 3, 2, 0, 0, 0), 1.0),
    "F_cap": ((-1, -2, 4, 2, 0, 0, 0), 1.0),
    "Coul": ((0, 0, 1, 1, 0, 0, 0), 1.0),
    "T": ((1, 0, -2, -1, 0, 0, 0), 1.0),
    "G": ((1, 0, -2, -1, 0, 0, 0), 1e-4),
    "Oe": ((0, -1, 0, 1, 0, 0, 0), 1000.0 / (4 * np.pi)),
    "emu": ((0, 2, 0, 1, 0, 0, 0), 1e-3),
    "rad": (_ZERO, 1.0),
    "deg": (_ZERO, float(np.pi / 180.0)),
    "mrad": (_ZERO, 1e-3),
    "arcmin": (_ZERO, float(np.pi / 10800.0)),
    "arcsec": (_ZERO, float(np.pi / 648000.0)),
    "ions": (_ZERO, 1.0),
    "counts": (_ZERO, 1.0),
    "sq": (_ZERO, 1.0),
    # Imperial / mixed length (m, cm, mm, um, nm, pm, km, Ang all reach via
    # the SI-prefix + "m" mechanism below; these three don't have an SI prefix
    # form so they're explicit).
    "in": ((0, 1, 0, 0, 0, 0, 0), 0.0254),
    "ft": ((0, 1, 0, 0, 0, 0, 0), 0.3048),
    "mil": ((0, 1, 0, 0, 0, 0, 0), 2.54e-5),  # thou = 0.001 in
    # Mass.
    "lb": ((1, 0, 0, 0, 0, 0, 0), 0.45359237),
    # Time: "h" alias for hour (kept alongside the pre-existing "hr").
    "h": ((0, 0, 1, 0, 0, 0, 0), 3600.0),
    # Energy: watt-hour (kWh reaches via the "k" prefix), Rydberg, Hartree
    # (CODATA 2018 exact-defined-constant-derived values, J).
    "Wh": ((1, 2, -2, 0, 0, 0, 0), 3600.0),
    "Ry": ((1, 2, -2, 0, 0, 0, 0), 2.1798723611035e-18),
    "Ha": ((1, 2, -2, 0, 0, 0, 0), 4.3597447222071e-18),
    # Volume: liter (mL reaches via the "m" prefix).
    "L": ((0, 3, 0, 0, 0, 0, 0), 1e-3),
    # Frequency: revolutions per minute (1 rpm = 1/60 Hz; a revolution is a
    # dimensionless count, same convention as Hz's implicit "per cycle").
    "rpm": ((0, 0, -1, 0, 0, 0, 0), 1.0 / 60.0),
}

_PREFIXES: dict[str, float] = {
    "Y": 1e24, "Z": 1e21, "E": 1e18, "P": 1e15, "T": 1e12, "G": 1e9, "M": 1e6,
    "k": 1e3, "h": 1e2, "da": 1e1, "d": 1e-1, "c": 1e-2, "m": 1e-3, "u": 1e-6,
    "mu": 1e-6, "micro": 1e-6, "n": 1e-9, "p": 1e-12, "f": 1e-15, "a": 1e-18,
}
