"""Nanosurf ``.nid`` force spectroscopy and thermal-tune files -- a small in-house reader,
written from the header and bytes of real Nanosurf files (a FlexAFM spectroscopy map of
100 force curves, a thermal tune and seven scan images), not from any existing reader.

**Layout.** An INI-style text header (``[Section]`` blocks of ``Key=value`` lines, CRLF)
ends at the two bytes ``#!``; the binary data start right after them. Every
``[DataSet-<group>:<channel>]`` section describes one array: ``Points`` x ``Lines``
integers (``SaveBits`` 16 or 32, ``SaveSign=Signed``, ``SaveOrder=Intel``), stored in the
order the sections appear, line after line. The header's own scaling turns a signed
integer into a value: ``Dim2Min + (raw + 2^(bits-1)) * Dim2Range / 2^bits``, in the unit
``Dim2Unit``. The sizes of all arrays must add up to the file's length exactly, or the
file is refused.

**Spectroscopy** (groups named ``Spec forward`` and ``Spec backward``): one line is one
curve. ``LineDim<k>Points`` is how many of a line's ``Points`` slots are filled (a curve
ends early when the set-point is reached); the rest of the line is padding and is
dropped. The measured Z is the ``Z-Axis Sensor`` channel and the signal the ``Deflection``
channel (newtons, as the instrument calibrated it); both are read per line. The header's
``Dim0`` / ``LineDim<k>Min`` range is the commanded Z ramp, not a measurement, and is
used only as a cross-check.

**Order.** The backward line is stored in the same Z direction as the forward line (Z
rising toward the surface in both), so it is stored from the far end to the surface:
reverse time order, like the Bruker extend. The table puts every curve in time order
(forward, then the backward line reversed), the same shape an Asylum trace has, which the
force-curve tool splits at the Z turn. Per curve the two halves must meet at the turn (Z
agreeing within 5 % of the curve's Z range); a file where they do not is refused rather
than read in a guessed order. A backward line stored against the forward direction is
taken as already in time order.

**What an import is.** One table, two columns per curve: ``Z sensor <n>`` (nm) and
``Deflection <n>`` (nN), shorter curves padded with empty cells. Rows are the point
number. The force-curve tool's "trace" layout picks one Z and one deflection column. The
cantilever's spring constant (``Prop0`` of the calibration, N/m), the set-point, the
date and the map are copied to ``metadata.nanosurf_*``.

**Thermal tune** (groups ``Spectrum FFT`` and ``Spectrum Fit``): a table of the
amplitude spectral density and its fit against frequency, with the tune's spring
constant, peak and Q factor in the metadata.

**Refused, with a reason:** a file that is not a ``.nid`` header, scan images only (those
belong in FermiViewer), more than 128 curves, a sample format other than signed
little-endian 16 or 32 bit, array sizes that do not add up to the file, a spectroscopy
file without a measured Z or a single deflection channel, units other than m / N / V,
and curves that do not meet at the turn.

Pure layer.
"""

from __future__ import annotations

from pathlib import Path

from quantized.datastruct import DataStruct
from quantized.io._nid_layout import _MAGIC, _SPEC, _THERMAL, MAX_BYTES, _arrays, _parse
from quantized.io.nanosurf_nid_spec import read_spectroscopy, read_thermal

__all__ = ["import_nanosurf_nid", "is_nanosurf_nid"]


def is_nanosurf_nid(path: Path) -> bool:
    """Does the file open with the Nanosurf ``[DataSet]`` header? Reads 9 bytes."""
    try:
        with Path(path).open("rb") as fh:
            return fh.read(len(_MAGIC)) == _MAGIC
    except OSError:
        return False


def import_nanosurf_nid(filepath: str | Path) -> DataStruct:
    path = Path(filepath)
    if path.stat().st_size > MAX_BYTES:
        raise ValueError("the file is over the import size limit")
    raw = path.read_bytes()
    if not raw.startswith(_MAGIC):
        raise ValueError(f"not a Nanosurf .nid file (no [DataSet] header): {path.name}")
    sections, start = _parse(raw)
    arrays = _arrays(sections, start, len(raw))
    frames = {a.frame for a in arrays}
    if set(_SPEC) <= frames:
        return read_spectroscopy(path, raw, sections, arrays)
    if set(_THERMAL) <= frames:
        return read_thermal(path, raw, sections, arrays)
    raise ValueError(
        "this Nanosurf .nid file holds scan images, not force curves or a thermal tune; "
        "Quantized does not read images, open it in FermiViewer"
    )
