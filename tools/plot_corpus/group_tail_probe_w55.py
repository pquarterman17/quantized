"""Where a plot group's increment arrays live in an ``.opju``, and how many layers they match.

Wave 55 (``plot-groups`` lane, ledger F-1020 to F-1024). The group's ``Increment/Nester``,
``Stretch`` and ``Subgroup`` are NOT in the curve record, the layer record or a named LZ4 object
(F-626). They are in the file's TAIL TREE STREAM: a pure sparse-token stream (the grammar of
``opju_layer_record.expand_sparse``: ``01..7f`` that many literals, ``80..bf`` zero runs,
``c0..ff`` + byte repeats) of BIG-ENDIAN int32 words, one tree-node value after the other as
``<byte length> <data>``. The arrays sit as::

    <4k> <Nester: k words> <sep> <4m> <Stretch: m words> <4m> <Subgroup: m words>

(``sep`` is 5 on every specimen, 3 or 5 in the corpus; what it counts is not known). Every
object of this stream was found by decoding from each ``80 01 60 84 01 01 80 01 02 ...`` (the
24-entry colour list ``0..23``, ``SIG``) forward.

    uv run python tools/plot_corpus/group_tail_probe_w55.py FILE.opju            # list the arrays
    uv run python tools/plot_corpus/group_tail_probe_w55.py --oracle MEMBERS.json [--corpus DIR]

Read-only; prints counts. Nothing derived from the corpus is written anywhere.
"""

from __future__ import annotations

import argparse
import base64
import collections
import json
import struct
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402

SIG = bytes.fromhex("80016084010180010280010380010480010580010680010780010880010980010a")
_WINDOW = 6000  # expanded bytes read after one anchor
_GROUP = "/Page/Layers/All/Groups/All/Increment/"


def expand(b: bytes, p: int, limit: int = _WINDOW) -> tuple[bytes, list[int]]:
    """Sparse tokens from ``p``: ``(expanded bytes, raw offset of each expanded byte)``."""
    out, where = bytearray(), []
    while len(out) < limit and p < len(b):
        t = b[p]
        if t == 0:
            break
        if t < 0x80:
            if p + 1 + t > len(b):
                break
            out += b[p + 1 : p + 1 + t]
            where += [p] * t
            p += 1 + t
        elif t < 0xC0:
            out += bytes(t - 0x80 + 3)
            where += [p] * (t - 0x80 + 3)
            p += 1
        else:
            if p + 2 > len(b):
                break
            n = t - 0xC0 + 3
            out += bytes([b[p + 1]]) * n
            where += [p] * n
            p += 2
    return bytes(out), where


def arrays_in(words: list[int]) -> list[tuple[int, list[int], int, list[int], list[int]]]:
    """``(word index, Nester, sep, Stretch, Subgroup)`` of every place the layout above fits; of
    overlapping matches (a shorter Nester read inside a longer one) the earliest wins."""
    n = len(words)
    found: dict[int, tuple[int, list[int], int, list[int], list[int]]] = {}
    for i in range(n):
        k4 = words[i]
        if k4 % 4 or not 0 <= k4 <= 96:
            continue
        k = k4 // 4
        j = i + 1 + k
        if j + 1 >= n or words[j] > 64:
            continue
        m4 = words[j + 1]
        if m4 % 4 or not 4 <= m4 <= 256:
            continue
        m = m4 // 4
        g = j + 2 + m
        if g + 1 + m >= n or words[g] != m4:
            continue
        found.setdefault(
            g, (i, words[i + 1 : i + 1 + k], words[j], words[j + 2 : g], words[g + 1 : g + 1 + m])
        )
    return sorted(found.values())


def file_arrays(
    b: bytes,
) -> list[tuple[int, tuple[int, ...], int, tuple[int, ...], tuple[int, ...]]]:
    """Unique ``(raw offset, Nester, sep, Stretch, Subgroup)`` reached from ``SIG``."""
    seen: dict[tuple[int, tuple[int, ...], int, tuple[int, ...], tuple[int, ...]], None] = {}
    i = b.find(SIG)
    while i >= 0:
        e, where = expand(b, i)
        words = list(struct.unpack(f">{len(e) // 4}I", e[: len(e) // 4 * 4]))
        for wi, nester, sep, stretch, sub in arrays_in(words):
            seen.setdefault((where[wi * 4], tuple(nester), sep, tuple(stretch), tuple(sub)), None)
        i = b.find(SIG, i + 1)
    return sorted(seen)


def _words(b64: str | None) -> tuple[int, ...] | None:
    if b64 is None:
        return None
    raw = base64.b64decode(b64)
    return tuple(struct.unpack(f"<{len(raw) // 4}i", raw)) if len(raw) % 4 == 0 else None


def oracle_layers(path: Path) -> dict[str, list[tuple[Any, ...]]]:
    """Per project the grouped layers Origin read back (page, layer, Nester, Stretch, Subgroup)."""
    out: dict[str, list[tuple[Any, ...]]] = collections.defaultdict(list)
    data = json.loads(path.read_text(encoding="utf-8"))
    for rel, row in data.items():
        for page in row.get("pages", []) if isinstance(row, dict) else []:
            for layer in page.get("layers", []):
                plots = layer.get("plots", [])
                if plots and plots[0].get("group"):
                    tree = plots[0]["tree"]
                    out[rel].append(
                        (page["name"], layer["index"])
                        + tuple(
                            _words(tree.get(_GROUP + k)) for k in ("Nester", "Stretch", "Subgroup")
                        )
                    )
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("file", nargs="?", type=Path)
    ap.add_argument("--oracle", type=Path)
    ap.add_argument("--corpus", type=Path)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    if args.file:
        for raw, nester, sep, stretch, sub in file_arrays(args.file.read_bytes()):
            print(raw, "Nester", nester, "sep", sep, "Stretch", stretch, "Subgroup", sub)
    if args.oracle:
        root = args.corpus or find_corpus()
        layers = oracle_layers(args.oracle)
        total = hit = files = 0
        for rel, rows in layers.items():
            p = root / rel
            if not p.exists():
                continue
            files += 1
            have = {(n, s, g) for _r, n, _sp, s, g in file_arrays(p.read_bytes())}
            for _page, _li, nester, stretch, sub in rows:
                total += 1
                hit += (nester, stretch, sub) in have
        print(
            f"{files} projects, {total} grouped layers read back by Origin, {hit} found in the tail"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
