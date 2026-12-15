"""Side by side against overlaid for a grouped multi-column histogram (ledger F-1130).

Origin draws the plots of a histogram layer that form a plot GROUP (plot head record byte 6 &
0x30 = 0x20 on the head, 0x10 on the members) either overlaid or clustered (side by side, each bin
split among the columns). Byte 27 of the head record and the template name do not decide it
(F-889); the PAGE record does: the record that starts with the page name (two zero bytes, the name,
a NUL; 195 or 199 bytes) holds, at byte 177, a bit ``0x80`` that the ``Hist`` template writes and a
``HistStack`` / plain ``plotxy`` histogram does not. Specimen-proven both ways in an owned
``Origin.Application`` (the page object of a clustered specimen put into an overlaid one and back
flips the picture; setting / clearing only that bit moves all 9 projects as the rule says, the
corpus' SOP_meas Graph7 / 8 / 16 among them), the bit is clear on every one of the 18 grouped
multi-column histogram pages of the 359-file corpus and set on none.

So a layer is CLUSTERED when it is grouped, the page bit is clear and the layer is not stacked
(layer byte 104 bit 0x20, F-824); it is OVERLAID when its plots are not a group (SOP_meas Graph9:
the picture is the same as Graph7 with the group removed) or the bit is set. A page whose records
cannot be read as exactly the layer's plots answers ``None``: nothing is claimed.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_page_titles import page_span

__all__ = ["page_hist_layout"]

_PAGE_LENGTHS = (195, 199)
_PAGE_BYTE = 177
_OVERLAY_BIT = 0x80
_PLOT_LENGTH = 519
_PLOT_TYPE_OFF = 76
_HISTOGRAM = 0xDB  # 219
_ROLE_OFF = 6
_ROLE_MASK = 0x30
_ROLE_HEAD = 0x20
_ROLE_MEMBER = 0x10


def _objects(b: bytes, start: int, end: int) -> list[tuple[int, bytes]]:
    """Every ``80 <clen: LEB128> <tokens>`` object of ``b[start:end]`` that expands exactly."""
    out: list[tuple[int, bytes]] = []
    p = start
    while p < end - 3:
        if b[p] != 0x80:
            p += 1
            continue
        q = p + 1
        clen = b[q] & 0x7F
        if b[q] & 0x80:
            clen |= b[q + 1] << 7
            q += 2
        else:
            q += 1
        got = rle_expand(b, q, clen) if 8 <= clen <= 4000 else None
        if got is not None and len(got) >= 16:
            out.append((p, got))
            p = q + clen
        else:
            p += 1
    return out


def page_hist_layout(b: bytes, name: str, plots: int) -> str | None:
    """``"side"`` or ``"overlaid"`` for the multi-column histogram layer of the one-layer page
    ``name`` whose ``plots`` curves are its row-less histogram plots; ``None`` when the page record
    or the plot records cannot be read (module docstring)."""
    span = page_span(b, name)
    if span is None or plots < 2:
        return None
    nb = name.encode("utf-8")
    near = _objects(b, max(0, span[0] - 400), min(len(b), span[0] + 400))
    pages = [
        o
        for _p, o in near
        if len(o) in _PAGE_LENGTHS and o[2 : 2 + len(nb)] == nb and o[2 + len(nb)] == 0
    ]
    recs = [
        o
        for _p, o in _objects(b, span[0], span[1])
        if len(o) == _PLOT_LENGTH and o[_PLOT_TYPE_OFF] == _HISTOGRAM
    ]
    if len(pages) != 1 or len(recs) != plots:
        return None
    roles = [o[_ROLE_OFF] & _ROLE_MASK for o in recs]
    if roles[0] == _ROLE_HEAD and all(r == _ROLE_MEMBER for r in roles[1:]):
        return "overlaid" if pages[0][_PAGE_BYTE] & _OVERLAY_BIT else "side"
    return "overlaid" if not any(roles) else None
