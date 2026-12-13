"""The plot-group increment arrays in the tail tree stream (ledger F-1020, pure reader)."""

from __future__ import annotations

import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools" / "plot_corpus"))

import group_tail_probe_w55 as probe  # noqa: E402


def _tokens(words: list[int]) -> bytes:
    """Sparse tokens (literals and zero runs) of big-endian words: what Origin writes."""
    raw = struct.pack(f">{len(words)}I", *words)
    out, i = bytearray(), 0
    while i < len(raw):
        if raw[i] == 0:
            n = 0
            while i + n < len(raw) and raw[i + n] == 0 and n < 66:
                n += 1
            if n >= 3:
                out.append(0x80 + n - 3)
                i += n
                continue
        j = i
        while j < len(raw) and j - i < 0x7F and not (raw[j] == 0 and raw[j : j + 3] == b"\0\0\0"):
            j += 1
        j = max(j, i + 1)
        out += bytes([j - i]) + raw[i:j]
        i = j
    return bytes(out)


def test_tokens_expand_back_to_the_words() -> None:
    words = [0, 1, 2, 12, 0x7F, 0x1234, 0]
    e, where = probe.expand(_tokens(words), 0)
    assert struct.unpack(f">{len(words)}I", e) == tuple(words)
    assert len(where) == len(e)


def test_the_specimen_layout_gives_nester_stretch_and_subgroup() -> None:
    # <18> 0..5, then Nester [0], the separator 5, Stretch [2, 0, 0], Subgroup [0, 0, 0]
    words = [24, 0, 1, 2, 3, 4, 5, 4, 0, 5, 12, 2, 0, 0, 12, 0, 0, 0, 7]
    found = probe.arrays_in(words)
    assert [(n, sep, s, g) for _i, n, sep, s, g in found] == [([0], 5, [2, 0, 0], [0, 0, 0])]


def test_an_empty_nester_and_a_longer_one_are_read_from_their_own_length_word() -> None:
    two = [8, 3, 4, 3, 36] + [0, 0, 0, 1, 1, 0, 0, 0, 0] + [36] + [0] * 9 + [7]
    (_i, nester, sep, stretch, sub), *rest = probe.arrays_in(two)
    assert (nester, sep, stretch[3:5], len(sub)) == ([3, 4], 3, [1, 1], 9)
    assert not rest  # the inner ``4 0`` of a Nester [4, 0] is not read as a second one
    none = probe.arrays_in([0, 5, 4, 1, 4, 0, 7])
    assert [(n, s, g) for _i, n, _sep, s, g in none] == [([], [1], [0])]


def test_the_anchor_that_finds_the_stream_is_the_start_of_the_colour_list() -> None:
    e, _where = probe.expand(probe.SIG, 0)
    assert struct.unpack(f">{len(e) // 4}I", e) == (96, *range(11))
