"""NEGATIVE patch test: the head plot record style bytes do not decide the layout (F-1130)

The ``Hist`` template's head record differs from a ``HistStack`` one at byte 85 (0x91 / 0x81), byte
286 (0x80 / 0x4d) and the float at 47 (0.05 / 25.0). This tool patches those bytes in COPIES of
saved specimens, has an owned ``Origin.Application`` load each copy and export the page: the
picture recolours (transparent fill) but its layout does not move, in either direction. The layout
is the page record (``hist_swap_w61.py`` found it, ``hist_page_bit_w61.py`` is the matrix).
Nothing under ``test-data`` or the repo is touched.

    uv run --no-project --with pywin32 --with numpy --with pillow python \\
        tools/plot_corpus/hist_style_patch_w61.py [--src-a DIR] [--src-b DIR] [--out DIR]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from hist_side_patch import head_record, patch_byte  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_A = Path.home() / "origin_specimens_w61" / "exp5"
DEFAULT_B = Path.home() / "origin_specimens_w35" / "hist_layout"
DEFAULT_OUT = Path.home() / "origin_specimens_w61" / "patch"
STYLE = 85
HALF = 286
# the head's float32 at 47: 0.05 on a Hist-template plot, 25.0 on a HistStack one
F47_25 = [(47, 0x00), (48, 0x00), (49, 0xC8), (50, 0x41)]
F47_005 = [(47, 0xCD), (48, 0xCC), (49, 0x4C), (50, 0x3D)]


def median_run(png: Path) -> dict[str, Any]:
    """Median width (px) of the constant-colour bar runs along the row just above the baseline:
    clustered bars are ~1/N of a bin wide, an overlay is a whole bin."""
    import numpy as np
    from PIL import Image

    im = np.asarray(Image.open(png).convert("RGB")).astype(int)
    sat = im.max(axis=2) - im.min(axis=2)
    rows = np.where((sat > 40).sum(axis=1) > 0)[0]
    base = int(rows.max()) - 3 if rows.size else 0
    line, sl = im[base], sat[base]
    runs: list[int] = []
    cur, prev = 0, None
    for x in range(line.shape[0]):
        key = tuple((line[x] // 24).tolist()) if sl[x] > 40 else None
        if key is not None and key == prev:
            cur += 1
        else:
            if cur >= 3:
                runs.append(cur)
            cur = 1 if key is not None else 0
        prev = key
    if cur >= 3:
        runs.append(cur)
    runs.sort()
    return {"runs": len(runs), "median": runs[len(runs) // 2] if runs else 0}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--src-a", type=Path, default=DEFAULT_A)
    ap.add_argument("--src-b", type=Path, default=DEFAULT_B)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    # name -> (source file, [(byte, value)]); expected picture in the comment
    cases: dict[str, tuple[Path, list[tuple[int, int]]]] = {
        "hist_ctl": (args.src_a / "A_hist.opju", []),  # overlaid
        "hist_f47": (args.src_a / "A_hist.opju", F47_25),
        "hist_all": (args.src_a / "A_hist.opju", F47_25 + [(STYLE, 0x81), (HALF, 0x4D)]),
        "hs_ctl": (args.src_a / "B_hs_off0.opju", []),  # clustered
        "hs_f47": (args.src_a / "B_hs_off0.opju", F47_005),
        "hs_all": (args.src_a / "B_hs_off0.opju", F47_005 + [(STYLE, 0x91), (HALF, 0x80)]),
    }
    rows: dict[str, Any] = {}
    with OriginSession(args.out / "origin.pid") as s:
        for name, (src, patches) in cases.items():
            raw = src.read_bytes()
            for at, val in patches:
                raw = patch_byte(raw, at, val)
            dst = args.out / f"{name}.opju"
            dst.write_bytes(raw)
            rec = head_record(raw)[1]
            row: dict[str, Any] = {
                "role": hex(rec[6]),
                "b85": hex(rec[STYLE]),
                "b286": hex(rec[HALF]),
            }
            with s.deadline(180):
                s.app.NewProject()
                row["loaded"] = bool(s.app.Load(str(dst.resolve())))
                if row["loaded"]:
                    page = s.lts('"%H"')
                    s.lt(f"win -a {page}; page.active = 1;")
                    d = str(args.out).replace(chr(92), "/")
                    s.lt(
                        f'expGraph type:=png path:="{d}" filename:="{name}" overwrite:=replace '
                        f"tr1.unit:=2 tr1.width:=800;"
                    )
                    if (args.out / f"{name}.png").exists():
                        row.update(median_run(args.out / f"{name}.png"))
            rows[name] = row
            print(name, row, flush=True)
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
