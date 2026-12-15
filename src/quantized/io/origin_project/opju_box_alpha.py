"""The TRANSPARENCY of a box plot's outlier and Extreme symbols (ledger F-1160, F-1161).

Both nodes keep a ``Transparency`` (0 to 100 %) and an ``AutoAlpha`` flag in the same 62-byte
record of the plot's type-``0x75`` chunk that ``opju_box_outliers`` reads: byte ``+14`` is the
outlier node's transparency and ``+30`` the Extreme node's, each as ``round(255 x percent / 100)``
(25 % is 64, 50 % is 128, 75 % is 191, 100 % is 255, and 30 % / 60 % are 77 / 153: specimens
``box_alpha/*``, read back through the format tree), and the flags u16 at chunk byte 44 holds the
AutoAlpha bits, ``0x08`` for the outlier node and ``0x20`` for the Extreme node.

Meaning (Origin 2026b pictures; the page is white, so a solid red ``220,30,30`` symbol at
transparency ``t`` has the pixel colour ``220 x (1 - t) + 255 x t``):

* The outlier node's transparency counts ONLY while its AutoAlpha is 0, whatever its AutoSymbol:
  ``sub_t50`` (AutoAlpha 1, 128 stored) is opaque red, ``sub_alpha0_t50`` is ``238,143,143``,
  ``sub_alpha0_t75`` ``246,199,199``, and the automatic diamond turns grey at 50 %
  (``sub_auto_symbol_t50``).
* The Extreme node: AutoAlpha 0 = its own transparency, on its own or on the outlier's symbol
  (``ext_alpha0_t50``, ``ext_auto_symbol_alpha0_t60_sub_alpha0_t30``: the extreme point 60 %, the
  mild one 30 %); AutoAlpha 1 = the OUTLIER node's alpha (``sub_alpha0_t50``,
  ``sub_alpha0_t50_ext_own_auto_alpha``: both points ``238,143,143``).
* A group: the HEAD's alpha is drawn on every box (``group_head_alpha0_t50``,
  ``group_ext_alpha0_t60``), as for the symbols (F-925). A member is read only when it states the
  default (both AutoAlpha bits set) or the head's own bytes; anything else reads NOTHING.

CORPUS: every plot of the public and owner corpus has both AutoAlpha bits set and zero
transparency bytes (the F-1010 census), so no corpus page changes; the evidence is the specimens.

Pure library: bytes in, numbers out.
"""

from __future__ import annotations

from collections.abc import Sequence

__all__ = ["ALPHA_BITS", "ALPHA_BYTES", "box_alphas", "default_alpha"]

_SUB_AUTO, _EXT_AUTO = 0x08, 0x20
ALPHA_BITS = _SUB_AUTO | _EXT_AUTO
_SUB_AT, _EXT_AT = 14, 30
ALPHA_BYTES = (_SUB_AT, _EXT_AT)


def _opacity(byte: int) -> float | None:
    """The opacity for a stored transparency byte; ``None`` when fully opaque."""
    return None if byte == 0 else round(1.0 - byte / 255.0, 3)


def _own(flags: int, rec: bytes) -> tuple[bool, int, bool, int]:
    return bool(flags & _SUB_AUTO), rec[_SUB_AT], bool(flags & _EXT_AUTO), rec[_EXT_AT]


def box_alphas(
    pairs: Sequence[tuple[int, bytes] | None],
) -> tuple[float | None, float | None, bool]:
    """``(outlier opacity, extreme opacity, readable)`` of a box layer; an opacity is ``None``
    where the symbol is opaque. ``readable`` is False when a member states an alpha of its own
    that is not the head's (then neither mark may be drawn: the picture would be wrong)."""
    if not pairs or any(p is None for p in pairs):
        return None, None, False
    head = _own(*pairs[0])  # type: ignore[misc]
    for flags, rec in pairs[1:]:  # type: ignore[misc]
        state = _own(flags, rec)
        if state[0] and state[2]:
            continue  # the default: Origin draws the head's alpha on this box too
        if state != head:
            return None, None, False
    sub_auto, sub_byte, ext_auto, ext_byte = head
    outlier = 0 if sub_auto else sub_byte
    extreme = outlier if ext_auto else ext_byte
    return _opacity(outlier), _opacity(extreme), True


def default_alpha(pairs: Sequence[tuple[int, bytes] | None]) -> bool:
    """True when every plot states the pre-F-1160 default: both AutoAlpha bits set and zero
    transparency bytes (what every symbol reader required before alpha was read)."""
    return bool(pairs) and all(
        p is not None
        and p[0] & ALPHA_BITS == ALPHA_BITS
        and not p[1][_SUB_AT]
        and not p[1][_EXT_AT]
        for p in pairs
    )
