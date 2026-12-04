"""Where do the named LZ4 objects of an ``.opju`` live? Is ``_LGS2`` a graph layer's group record?

Wave 49 (``group-record`` lane). The LZ4 census found ``_LGS2`` (1,298 to 1,612 bytes unpacked) in
1,812 layers of 252 projects and its name read like "layer group settings". The test of that claim
is placement and content, over EVERY block of the corpus:

* which page holds it (a worksheet page, a graph page, an embedded graph);
* whether any graph LAYER window (anchor to the next anchor, ``LayerPages`` as the figure decoder
  scopes it) holds one;
* whether its unpacked bytes read like a plot group (they read like a worksheet: the grid-line
  theme strings ``Grid``, ``Current Cell``, ``Thick`` ...).

    uv run python tools/plot_corpus/group_record_probe.py [--name _LGS2] [--corpus DIR] [--limit N]

Read-only. Prints counts; nothing derived from the corpus is written anywhere.
"""

from __future__ import annotations

import argparse
import collections
import sys
from bisect import bisect_right
from collections.abc import Iterator
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402

from quantized.io.origin_project.opju_blocks import lz4_block  # noqa: E402
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages  # noqa: E402
from quantized.io.origin_project.opju_layer_pages import LayerPages  # noqa: E402
from quantized.io.origin_project.opju_map_plots import map_ids  # noqa: E402

ANCHORS = (bytes.fromhex("0300001f"), bytes.fromhex("0300005f"))
SHEET_STRINGS = (b"Grid", b"Current Cell", b"Thick")  # the worksheet's grid-line theme list
_NAME_SPAN = 60  # bytes after the name in which the two size varints are looked for
_MAX_UNPACKED = 400_000


def _varint(b: bytes, p: int) -> tuple[int | None, int]:
    v = shift = 0
    for _ in range(4):
        if p >= len(b):
            return None, p
        c = b[p]
        p += 1
        v |= (c & 0x7F) << shift
        shift += 7
        if not c & 0x80:
            return v, p
    return None, p


def named_blocks(
    b: bytes, name: bytes, lo: int = 0, hi: int | None = None
) -> Iterator[tuple[int, bytes | None]]:
    """``(offset of the name, unpacked bytes)`` of every ``<name> <header> <unpacked varint>
    <packed varint> <LZ4 block>`` object in ``b[lo:hi]``; the bytes are ``None`` when no LZ4
    block follows the name that unpacks to exactly its stated size."""
    end = len(b) if hi is None else hi
    at = b.find(name, lo, end)
    while at >= 0:
        first = at + len(name)
        got: bytes | None = None
        for q in range(first, min(first + _NAME_SPAN, len(b) - 8)):
            size, r = _varint(b, q)
            if size is None or not 60 <= size <= _MAX_UNPACKED:
                continue
            packed, t = _varint(b, r)
            if packed is None or not 24 <= packed < size or t + packed > len(b):
                continue
            got = lz4_block(b[t : t + packed], size)
            if got is not None:
                break
        yield at, got
        at = b.find(name, at + 1, end)


def _all(b: bytes, pat: bytes) -> list[int]:
    out, i = [], b.find(pat)
    while i >= 0:
        out.append(i)
        i = b.find(pat, i + 1)
    return out


def page_kinds(b: bytes) -> tuple[list[int], list[str], list[str]]:
    """``(page starts, page names, page kinds)``: ``book`` (owns columns in the id table),
    ``sparkline`` (an embedded graph) or ``other`` (a graph, layout or table page)."""
    pages = opju_pages(b)
    table = column_id_table(b, pages)
    kinds = [
        "book" if n in table.book_pages else "sparkline" if n.startswith("sparkline") else "other"
        for _o, n in pages
    ]
    return [o for o, _n in pages], [n for _o, n in pages], kinds


def graph_layer_windows(b: bytes) -> list[tuple[int, int]]:
    """``(anchor, window end)`` of every layer of a GRAPH page, scoped as ``figures_opju`` does."""
    pages = opju_pages(b)
    table = column_id_table(b, pages)
    maps = map_ids(b, pages)
    legacy = not table.ids and not maps.matrix
    lp = LayerPages(b, pages, table.book_pages, maps.pages, legacy)
    kept, _dropped = lp.kept_anchors(sorted(_all(b, ANCHORS[0]) + _all(b, ANCHORS[1])))
    out = []
    for i, (anchor, pi) in enumerate(kept):
        if not lp.is_graph_page(pi):
            continue
        nxt = kept[i + 1][0] if i + 1 < len(kept) else len(b)
        out.append((anchor, min(nxt, lp.end_of(pi) if pi >= 0 else len(b))))
    return out


def probe_file(b: bytes, name: bytes) -> collections.Counter[str]:
    """Counts for one project: blocks by page kind, unpack failures, blocks with the worksheet
    strings, graph layers that hold the object, graph layers seen."""
    n: collections.Counter[str] = collections.Counter()
    blocks = list(named_blocks(b, name))
    if blocks:
        starts, _names, kinds = page_kinds(b)
        for at, unpacked in blocks:
            i = bisect_right(starts, at) - 1
            n["kind:" + (kinds[i] if i >= 0 else "none")] += 1
            if unpacked is None:
                n["not unpacked"] += 1
            elif all(s in unpacked for s in SHEET_STRINGS):
                n["worksheet strings"] += 1
    for lo, hi in graph_layer_windows(b):
        n["graph layers"] += 1
        n["graph layers holding it"] += b.find(name, lo, hi) >= 0
    return n


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--name", default="_LGS2")
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args(argv)
    root = args.corpus or find_corpus()
    total: collections.Counter[str] = collections.Counter()
    files = sorted(root.rglob("*.opju"))
    files = [f for f in files if "generated" not in f.parts and "_exports" not in f.parts]
    for f in files[: args.limit or None]:
        if f.stat().st_size > 40_000_000:
            continue
        try:
            total.update(probe_file(f.read_bytes(), args.name.encode()))
        except Exception as exc:  # noqa: BLE001
            total["failed: " + type(exc).__name__] += 1
    print(f"{args.name}: {dict(sorted(total.items()))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
