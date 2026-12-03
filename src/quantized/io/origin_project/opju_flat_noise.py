"""The text noise of a ``.opju`` graph window's flat scrape (split out of ``figures_opju``).

A graph window's embedded PNG thumbnail decodes as junk "text", and Origin's internal storage /
style markers leak into the scan: ``clean_flat_annotations`` removes both. Pure library.
"""

from __future__ import annotations

from quantized.io.origin_project.annotation_marks import _clean_annotations as _drop_internal_noise

__all__ = ["clean_flat_annotations"]

# A graph window's embedded PNG thumbnail decodes as junk "text": these chunk
# names open that blob, so they mark where real annotation text ends.
_PNG_MARKERS = (
    "IHDR",
    "IDAT",
    "IEND",
    "PLTE",
    "pHYs",
    "tEXt",
    "zTXt",
    "iTXt",
    "sRGB",
    "gAMA",
    "cHRM",
    "bKGD",
)


def clean_flat_annotations(titles: list[str]) -> list[str]:
    """Drop non-title noise from a layer's recovered text.

    Two kinds of junk pollute the raw scan: (1) the embedded-PNG thumbnail's image
    bytes decoded as text, and (2) internal Origin storage/style markers. Truncate
    at the first PNG chunk marker (image bytes are a contiguous trailing blob) --
    a concern ``.opj`` doesn't have, so this truncation stays local -- then drop
    internal markers and bare sheet references via ``figures.py``'s shared
    ``_clean_annotations`` (``.opj``'s own scan needs the exact same internal-
    marker filter, see its module docstring's 2026-07-05 note; imported here as
    ``_drop_internal_noise`` rather than duplicated). What remains is the real
    graph title(s) — so a figure labels as e.g. "dR/dB", not "SYSTEM".
    """
    truncated: list[str] = []
    for t in titles:
        if any(t.strip().startswith(m) for m in _PNG_MARKERS):
            break  # PNG image data begins here; the rest of the list is binary junk
        truncated.append(t)
    return _drop_internal_noise(truncated)
