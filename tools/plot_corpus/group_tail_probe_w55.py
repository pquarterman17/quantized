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

sys.path.insert(0, str(HERE.parents[1] / "src"))

from axis_title_oracle import find_corpus  # noqa: E402

from quantized.io.origin_project.opju_figure_curves import opju_pages  # noqa: E402
from quantized.io.origin_project.opju_group_tail import (  # noqa: E402,F401
    SIG,
    arrays_in,
    bind_pages,
    expand,
    tail_blocks,
)


def file_arrays(
    b: bytes,
) -> list[tuple[int, tuple[int, ...], int, tuple[int, ...], tuple[int, ...]]]:
    """Unique ``(raw offset, Nester, sep, Stretch, Subgroup)`` reached from ``SIG``."""
    return [(g.offset, g.nester, g.sep, g.stretch, g.subgroup) for g in tail_blocks(b)]


_GROUP = "/Page/Layers/All/Groups/All/Increment/"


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


def bind_report(path: Path, root: Path) -> dict[str, int]:
    """F-1140 against Origin's read-back: per project, the grouped layers of the graph pages in
    FILE order must equal ``bind_pages``' own blocks; negative control: the same with the own
    blocks of the first two grouped pages swapped (counted where the two differ)."""
    data = json.loads(path.read_text(encoding="utf-8"))
    want = oracle_layers(path)
    n: dict[str, int] = collections.Counter()
    for rel, row in sorted(data.items()):
        f = root / rel
        if not isinstance(row, dict) or f.suffix != ".opju" or not f.exists():
            continue
        b = f.read_bytes()
        pos = {name: off for off, name in opju_pages(b)}
        graphs = (pg for pg in row.get("pages", []) if pg["name"] in pos)
        pages = sorted(graphs, key=lambda g: pos[g["name"]])
        own = {(r[0], r[1]): r[2:] for r in want.get(rel, [])}
        if not pages or not own:
            n["projects_without_groups_or_pages"] += 1
            continue
        got = bind_pages(tail_blocks(b), [(pg["name"], 0) in own for pg in pages])
        if got is None:
            n["projects_refused"] += 1
            continue
        n["projects_bound"] += 1
        trip = [own.get((pg["name"], 0)) for pg in pages]
        for t, g in zip(trip, got, strict=True):
            if t is None:
                n["ungrouped_pages"] += 1
                assert g is None
                continue
            n["layers_equal" if g is not None and g.triple == t else "layers_different"] += 1
            n["layers_nondefault"] += t != ((0,), (1, 0, 0), (0, 0, 0))
        idx = [i for i, t in enumerate(trip) if t is not None]
        if len(idx) >= 2 and trip[idx[0]] != trip[idx[1]]:
            n["swap_control_projects"] += 1
            n["swap_control_detected"] += (
                got[idx[1]] is not None and got[idx[1]].triple != trip[idx[0]]  # type: ignore[union-attr]
            )
    return dict(n)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("file", nargs="?", type=Path)
    ap.add_argument("--oracle", type=Path)
    ap.add_argument("--corpus", type=Path)
    ap.add_argument("--bind", type=Path, help="MEMBERS.json: check the page binding (F-1140)")
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    if args.file:
        for raw, nester, sep, stretch, sub in file_arrays(args.file.read_bytes()):
            print(raw, "Nester", nester, "sep", sep, "Stretch", stretch, "Subgroup", sub)
    if args.bind:
        print(bind_report(args.bind, args.corpus or find_corpus()))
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
