"""Print the DataHeight node-block bytes of every histogram layer head in saved ``.opju`` files.

No COM. Wave 36, round 4 (``hist-a8-specimen``): for each ``0a f4 01 01 02 a0 0f 15 00`` head
(``opju_layer_hist_bins._HEAD``) the 24 bytes that follow, so a specimen's entry after the count
shape ``2f 01 00 01 00 2a`` can be classified:

    count   ``2f 01 00 01 00 2a 24 14 40``                  (the default)
    a8      ``2f 01 00 01 00 2a 04 a8 00 20 14 40``         (the unexplained entry)
    height  ``04 3d 00 2f V 00 01 00 22 24 14 40``          (DataHeight V)
    both    any other shape, printed in full

    python tools/plot_corpus/hist_a8_bytes.py <opju> [<opju> ...]
"""

from __future__ import annotations

import sys
from pathlib import Path

from quantized.io.origin_project.opju_layer_hist_bins import _HEAD, data_height

COUNT = bytes.fromhex("2f010001002a241440")
A8 = bytes.fromhex("2f010001002a04a800201440")


def classify(b: bytes, head: int) -> str:
    at = head + len(_HEAD)
    if b.startswith(COUNT, at):
        return "count"
    if b.startswith(A8, at):
        return "a8"
    h = data_height(b, at - len(_HEAD))
    return f"height={h}" if h is not None else "other"


def heads(b: bytes) -> list[int]:
    out, pos = [], 0
    while (i := b.find(_HEAD, pos)) >= 0:
        out.append(i)
        pos = i + 1
    return out


def main(argv: list[str] | None = None) -> int:
    for arg in argv if argv is not None else sys.argv[1:]:
        b = Path(arg).read_bytes()
        for i in heads(b):
            tail = b[i + len(_HEAD) : i + len(_HEAD) + 40].hex(" ")
            print(f"{Path(arg).parent.name}/{Path(arg).name} @{i}: {classify(b, i)}  {tail}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
