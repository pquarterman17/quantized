"""Plot-group increment blocks of the ``.opju`` tail and their page binding (F-1020, F-1140)."""

from __future__ import annotations

import struct

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_group_tail import (
    SIG,
    GroupBlock,
    bind_pages,
    tail_blocks,
)


def _tokens(raw: bytes) -> bytes:
    """Sparse tokens (literals and zero runs of 3 to 66) of ``raw``: what Origin writes."""
    out, i = bytearray(), 0
    while i < len(raw):
        n = 0
        while i + n < len(raw) and raw[i + n] == 0 and n < 66:
            n += 1
        if n >= 3:
            out.append(0x80 + n - 3)
            i += n
            continue
        j = i + 1
        while j < len(raw) and j - i < 0x7F and raw[j : j + 3] != b"\0\0\0":
            j += 1
        out += bytes([j - i]) + raw[i:j]
        i = j
    return bytes(out)


def _block(nester: list[int], stretch: list[int], sub: list[int]) -> bytes:
    """One block as the file holds it: the colour list ``SIG`` (12 words), the rest of it, then
    ``<4k> Nester <sep> <4m> Stretch <4m> Subgroup`` and a ``7 <auto>`` tail, then ``00``."""
    words = [*range(11, 24), 9]
    words += [4 * len(nester), *nester, 5, 4 * len(stretch), *stretch, 4 * len(sub), *sub, 7]
    return SIG + _tokens(struct.pack(f">{len(words)}I", *words)) + b"\x00"


DEFAULT = ([0], [1, 0, 0], [0, 0, 0])


def _file(*triples: tuple[list[int], list[int], list[int]]) -> bytes:
    return b"HEAD" + b"".join(_block(*t) for t in triples)


def test_the_blocks_of_a_file_are_read_in_file_order() -> None:
    own = ([0, 2], [3, 0, 0], [7, 0, 0])
    got = tail_blocks(_file(DEFAULT, own, DEFAULT))
    assert [g.triple for g in got] == [
        ((0,), (1, 0, 0), (0, 0, 0)),
        ((0, 2), (3, 0, 0), (7, 0, 0)),
        ((0,), (1, 0, 0), (0, 0, 0)),
    ]
    assert got[1].sep == 5
    assert [g.offset for g in got] == sorted(g.offset for g in got)


def _blk(tag: int) -> GroupBlock:
    return GroupBlock(tag, (0,), 5, (1, 0, 0), (tag, 0, 0))


def test_each_page_has_a_default_block_and_a_grouped_page_an_own_one() -> None:
    blocks = [_blk(1), _blk(2), _blk(3), _blk(4), _blk(5)]
    # pages: grouped, ungrouped, grouped -> d o | d | d o
    got = bind_pages(blocks, [True, False, True])
    assert got is not None
    assert [g.subgroup[0] if g else None for g in got] == [2, None, 5]


def test_a_block_count_the_rule_does_not_predict_binds_nothing() -> None:
    blocks = [_blk(i) for i in range(5)]
    assert bind_pages(blocks, [True, True]) is None  # one block too many (another window kind)
    assert bind_pages(blocks[:3], [True, True]) is None  # one too few
    assert bind_pages([], []) == []
    assert bind_pages([_blk(1)], [False]) == [None]


def test_the_binding_follows_the_order_the_caller_gives_the_pages() -> None:
    # the file order of the pages decides, not the page names: the caller passes file order
    blocks = [_blk(1), _blk(102), _blk(3), _blk(103)]
    got = bind_pages(blocks, [True, True])
    assert got is not None and [g.subgroup[0] for g in got if g] == [102, 103]


@pytest.mark.realdata
def test_corpus_blocks_have_the_array_shape() -> None:
    root = origin_corpus_dir()
    files = sorted(p for p in root.rglob("*.opju") if has_project(p) and "generated" not in p.parts)
    if not files:
        pytest.skip("no Origin corpus")
    seen = 0
    for f in files:
        b = f.read_bytes()
        blocks = tail_blocks(b)
        seen += bool(blocks)
        for g in blocks:
            assert len(g.stretch) == len(g.subgroup)
            assert all(0 <= v < 32 for v in g.nester)
        # the rule either binds exactly the blocks it counts or refuses; it never invents a page
        pages = [n for _o, n in opju_pages(b) if n.startswith("Graph")]
        for flags in ([False] * len(pages), [True] * len(pages)):
            got = bind_pages(blocks, flags)
            assert got is None or len(got) == len(pages)
    assert seen >= 20  # the corpus holds well over a hundred projects with blocks
