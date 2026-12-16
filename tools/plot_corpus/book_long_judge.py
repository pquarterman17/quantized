"""Judge ``opju_book_long.book_long_name`` against Origin's ``page.longname$`` (F-1308).

``<longnames.json>`` maps a corpus-relative path to ``[[short, long], ...]`` as read from a loaded
copy (``doc -e W { page.longname$ }`` in ``Origin.Application``). ``equal`` = the decoder's text is
Origin's; ``missed`` = Origin has a long name the decoder does not read (allowed: fails closed);
``WRONG`` must be 0 (a different text, or a text where Origin has none).

    uv run python tools/plot_corpus/book_long_judge.py <longnames.json> [<corpus root>]
"""

from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))

from quantized.io.origin_project.opju_book_long import book_long_name  # noqa: E402


def judge(
    data: dict[str, list[list[str]]], root: Path
) -> tuple[collections.Counter[str], list[str]]:
    count: collections.Counter[str] = collections.Counter()
    notes: list[str] = []
    for rel, books in data.items():
        raw = (root / rel).read_bytes()
        for short, long in books:
            want = long if long and long != short else None
            got = book_long_name(raw, short)
            if want is None:
                key = "none: equal" if got is None else "none: WRONG"
            elif got is None:
                key = "missed"
            else:
                key = "equal" if got == want else "WRONG"
            count[key] += 1
            if key.endswith("WRONG"):
                notes.append(f"{rel} {short}: {got!r} vs {want!r}")
    return count, notes


def main(argv: list[str]) -> int:
    data = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    root = Path(argv[1]) if len(argv) > 1 else next(
        p / "test-data" / "origin" for p in Path(__file__).resolve().parents
        if (p / "test-data" / "origin").is_dir()
    )
    count, notes = judge(data, root)
    for key in sorted(count):
        print(f"{key:14s} {count[key]}")
    for n in notes[:20]:
        print("  ", n)
    return 1 if any(k.endswith("WRONG") for k in count) else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
