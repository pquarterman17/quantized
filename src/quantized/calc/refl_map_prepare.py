"""The part of an extraction that does not depend on the band: the strips (bad channels removed),
the direct beam and the ridge. A caller may keep it and pass it back while the band, the windows
or the background change.

``PREPARE_FIELDS`` is every ``MapOptions`` field it reads; ``prepare_key`` is their values, so a
cache keyed by (the map's content, ``prepare_key``) cannot return a stale preparation.
"""

from __future__ import annotations

from dataclasses import dataclass, replace

from quantized.calc.refl_map_band import MapOptions
from quantized.calc.refl_map_ridge import DirectBeam, Ridge, find_direct_beam, find_ridge
from quantized.calc.refl_map_strips import Strip, StripSet, read_strips
from quantized.datastruct import DataStruct

__all__ = ["PREPARE_FIELDS", "Prepared", "prepare_key", "prepare_map"]

PREPARE_FIELDS = ("wavelength", "direct_beam", "ridge_offset", "max_offset")


@dataclass(frozen=True)
class Prepared:
    """Read only: an extraction never writes into it."""

    strips: StripSet
    direct: DirectBeam | None
    ridge: Ridge


def prepare_key(opt: MapOptions) -> tuple[object, ...]:
    return tuple(getattr(opt, name) for name in PREPARE_FIELDS)


def _resolve_ridge(strips: list[Strip], opt: MapOptions, direct: DirectBeam | None) -> Ridge:
    if opt.ridge_offset is None:
        return find_ridge(strips, max_offset=opt.max_offset, direct=direct)
    ridge = find_ridge(
        strips, max_offset=max(opt.max_offset, abs(opt.ridge_offset) + 0.1), direct=direct
    )
    ridge.notes.append(
        "The ridge offset was given, not taken from the map; the estimate is shown for comparison."
    )
    ridge.notes.append(f"Estimated from the map: {ridge.offset:.4f} deg.")
    beam = ridge.beam and (
        ridge.beam[0] + ridge.offset - opt.ridge_offset,
        *ridge.beam[1:],
    )
    return replace(ridge, offset=opt.ridge_offset, offset_err=0.0, beam=beam)


def prepare_map(ds: DataStruct, opt: MapOptions) -> Prepared:
    """``ValueError`` (one plain sentence) when the map cannot be read or has no ridge."""
    sset = read_strips(ds, wavelength=opt.wavelength)
    direct = find_direct_beam(sset.strips) if opt.direct_beam else None
    return Prepared(sset, direct, _resolve_ridge(sset.strips, opt, direct))
