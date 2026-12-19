"""Laboratory X-ray source lines: the one table the peak search reads (calc layer).

The K-alpha1 / K-alpha2 / K-beta wavelengths (Angstrom) of the common anodes, the
tungsten L lines a worn tube deposits on its target, and the half-wavelength
harmonic: everything that makes a weak copy of a strong reflection at a computable
angle. The frontend reads this table through ``GET /api/peaks/xray-sources``
instead of keeping a second copy.

Wavelengths are the Bearden / Holzer values the XRDML and Bruker parsers write
(Cu K-alpha1 1.540598, K-alpha2 1.544426, K-beta1 1.392250 ...).
"""

from __future__ import annotations

from dataclasses import dataclass

from .peak_ka2 import Ka2Spec

__all__ = [
    "ANODES",
    "ASSUMED_ANODE",
    "HARMONIC_ORDERS",
    "TUNGSTEN_LINES",
    "Anode",
    "ResolvedSource",
    "anode_for_wavelength",
    "resolve_source",
    "satellite_lines",
]

#: Kalpha2 / Kalpha1 intensity ratio of a lab source (2:1 multiplicity), every anode.
KA2_RATIO = 0.5


@dataclass(frozen=True)
class Anode:
    """One anode's emission lines (Angstrom)."""

    name: str
    ka1: float
    ka2: float
    kb: float
    ratio: float = KA2_RATIO
    #: K absorption edge (Angstrom) of the element of the standard K-beta filter (Ni for
    #: Cu, Fe for Co, Zr for Mo, V for Cr, Mn for Fe, Pd for Ag). The filter passes K-alpha and
    #: absorbs the shorter K-beta; just above the edge its transmission steps up, which leaves
    #: a step / asymmetric residual of K-beta at the edge wavelength.
    filter_edge: float = 0.0
    filter_element: str = ""


ANODES: dict[str, Anode] = {
    a.name: a
    for a in (
        Anode("Cu", 1.540598, 1.544426, 1.392250, filter_edge=1.48807, filter_element="Ni"),
        Anode("Co", 1.788965, 1.792850, 1.620790, filter_edge=1.74334, filter_element="Fe"),
        Anode("Mo", 0.709317, 0.713609, 0.632305, filter_edge=0.68877, filter_element="Zr"),
        Anode("Cr", 2.289760, 2.293663, 2.084920, filter_edge=2.26914, filter_element="V"),
        Anode("Fe", 1.936042, 1.939980, 1.756610, filter_edge=1.89636, filter_element="Mn"),
        Anode("Ag", 0.559421, 0.563813, 0.497685, filter_edge=0.50915, filter_element="Pd"),
    )
}

#: What a pattern with no declared wavelength is assumed to be (owner decision).
ASSUMED_ANODE = "Cu"

#: Tungsten L lines (the filament / target contaminant of any lab tube).
TUNGSTEN_LINES: tuple[tuple[str, float], ...] = (
    ("W Lα1", 1.47639),
    ("W Lβ1", 1.28183),
)

#: The harmonics: the continuum passes lambda/n through the same planes (n = 2, 3).
HARMONIC_ORDERS = (2, 3)

_MATCH_REL = 0.003


def anode_for_wavelength(ka1: float) -> Anode | None:
    """The anode whose K-alpha1 is within 0.3 % of ``ka1``, if any."""
    for a in ANODES.values():
        if abs(ka1 - a.ka1) <= _MATCH_REL * a.ka1:
            return a
    return None


def satellite_lines(ka1: float) -> list[tuple[str, float]]:
    """``(label, wavelength)`` of every line that makes a weak satellite of a
    reflection measured at K-alpha1 ``ka1``: K-beta (when the anode is known),
    the filter's K edge, the tungsten L lines and the lambda/2, lambda/3 harmonics."""
    out: list[tuple[str, float]] = []
    a = anode_for_wavelength(ka1)
    if a is not None:
        out.append((f"{a.name} Kβ", a.kb))
        if a.filter_edge:
            out.append((f"{a.filter_element} filter K edge", a.filter_edge))
    out.extend(TUNGSTEN_LINES)
    out.extend((f"λ/{n}", ka1 / n) for n in HARMONIC_ORDERS)
    return out


@dataclass(frozen=True)
class ResolvedSource:
    """The source lines a search uses, and where they came from.

    ``origin`` is ``"file"`` (declared by the data: always wins), ``"anode"`` (the
    table entry the caller named: assumed or chosen) or ``"none"``. ``spec`` is the
    K-alpha doublet when both lines are known, ``wavelength`` the K-alpha1 (or the
    only declared) wavelength.
    """

    origin: str
    anode: str | None
    wavelength: float | None
    spec: Ka2Spec | None


_MIN_A, _MAX_A = 0.2, 10.0


def resolve_source(
    ka1_a: float | None = None,
    ka2_a: float | None = None,
    ka2_ratio: float | None = None,
    wavelength_a: float | None = None,
    anode: str | None = None,
    doublet: bool = True,
) -> ResolvedSource:
    """Declared lines win; else the named anode's table entry; else nothing.

    ``doublet=False`` keeps the wavelength (satellites are still screened) but
    drops the K-alpha1/K-alpha2 pair (the user turned the doublet option off)."""
    spec = Ka2Spec.make(ka1_a, ka2_a, ka2_ratio) if ka1_a and ka2_a else None
    if spec is not None:
        a = anode_for_wavelength(spec.l1)
        return ResolvedSource("file", a.name if a else None, spec.l1, spec if doublet else None)
    declared = next(
        (float(v) for v in (ka1_a, wavelength_a) if v and _MIN_A <= float(v) <= _MAX_A), None
    )
    if declared is not None:  # one declared line: a monochromated beam, no doublet
        a = anode_for_wavelength(declared)
        return ResolvedSource("file", a.name if a else None, declared, None)
    named = ANODES.get(anode or "")
    if named is not None:
        return ResolvedSource(
            "anode", named.name, named.ka1,
            Ka2Spec.make(named.ka1, named.ka2, named.ratio) if doublet else None,
        )
    return ResolvedSource("none", None, None, None)
