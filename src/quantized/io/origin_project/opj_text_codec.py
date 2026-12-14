"""Decode the bytes of an ``.opj`` text object.

Origin writes the text in the machine's ANSI code page. The corpus holds three
forms: UTF-8 (newer files), a single-byte Western page (``\xb0`` for a degree
sign, ``\xb5`` for micro) and the Simplified Chinese page 936 (the Tsui
template set: "2theta (degree)" is ``2 \xa6\xc8 ( \xa1\xe3 )``, theta and degree
as two-byte pairs). Read as Western, a 936 text prints as ``2\xa6\xc8(\xa1\xe3)``
(ledger F-1062).

A double-byte pair has BOTH bytes above 0x7f. A Western text puts one high byte
beside ASCII (``5 \xb5m``, ``\xb0C``), so two adjacent high bytes that form a
valid page-936 character are the signal; anything else stays Western.
"""

from __future__ import annotations

__all__ = ["decode_object_text"]


def _has_high_pair(raw: bytes) -> bool:
    return any(a >= 0x81 and b >= 0x81 for a, b in zip(raw, raw[1:], strict=False))


def decode_object_text(raw: bytes) -> str:
    """UTF-8, else page 936 when a high-byte pair decodes as one, else latin-1."""
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        pass
    if _has_high_pair(raw):
        try:
            return raw.decode("gbk")
        except UnicodeDecodeError:
            pass
    return raw.decode("latin1")
