"""Judge the fill-between decode against Origin's own read-back on corpus projects (F-950).

Per project one copy is loaded in an owned ``Origin.Application`` (``OriginSession``); every graph
page, layer and data plot's format tree gives ``LineFillArea`` (9 = fill to the next plot),
``FillToNextOffset``, the above / below colours and the transparency. The import side is the
unpacked curve record (``opju_style_record``): fill between = byte 84 bit 0x10 with byte 28 not 0,
above colour dword 194, below colour dword 222, transparency byte 286. Plot order of a page need
not match the record order, so the sides are compared as multisets per project: how many plots
fill between, and the sorted (above, below) colour pairs.

    uv run --with pywin32 python tools/plot_corpus/fill_between_corpus_w35.py \
        --out ~/origin_specimens_w35/fill_between/corpus [--negatives 20]

Nothing derived from the corpus is committed; only the counts go into the ledger.
"""

from __future__ import annotations

import argparse
import json
import shutil
import struct
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[1] / "tests"))

from names_w52 import fwd, start  # noqa: E402
from opju_unpack_diff import objects  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

from origin_corpus import origin_corpus_dir  # noqa: E402
from quantized.io.origin_project.opju_figure_curves import CURVE_TOKEN  # noqa: E402
from quantized.io.origin_project.opju_style_record import opju_style_record  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w35" / "fill_between" / "corpus"
POSITIVES = (
    "origin_scientific_colors.opju",
    "fig01_line_ci_fmri.opju",
    "heatbudget.opju",
    "XPS_non_in_situ.opju",
    "fig02_grouped_scatter_iris.opju",
)
T = "/Page/Layers/All/Curves/All/"
MARK = bytes.fromhex("41000000fcfffffffcffffffe2e2e201d00700009a99993e")  # the fill-to object


def record_side(raw: bytes) -> dict[str, Any]:
    """Fill-between plots by the record bytes: count, (above, below) dwords, transparency."""
    pairs: list[tuple[int, int, int]] = []
    offsets: list[int] = []
    total = 0
    starts = [m.start() for m in CURVE_TOKEN.finditer(raw)]
    for k, st in enumerate(starts):
        rec = opju_style_record(raw, st + 3)
        if rec is None:
            continue
        total += 1
        if rec[84] & 0x10 and rec[28] != 0:
            above = struct.unpack_from("<I", rec, 194)[0]
            below = struct.unpack_from("<I", rec, 222)[0]
            # the fill's own transparency (byte 173 bit 1: "not following the line") else the line's
            tr = rec[286] if rec[173] & 2 else rec[156]
            pairs.append((above, below, round(tr * 100 / 255)))
            end = starts[k + 1] if k + 1 < len(starts) else st + 4000
            off = 0
            for _p, obj in objects(raw[st:end]):
                at = obj.find(MARK)
                if 0 <= at and len(obj) > at + 42 and obj[:8] == bytes(8) or at == 12:
                    off = obj[at + 42]
                    break
            offsets.append(off)
    return {
        "records": total,
        "between": len(pairs),
        "pairs": sorted(pairs),
        "offsets": sorted(offsets),
    }


def origin_side(s: Any, path: Path, work: Path) -> dict[str, Any]:
    s.app.NewProject()
    if not s.app.Load(fwd(path)):
        return {"error": "load failed"}
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    pages = [p for p in str(s.app.LTStr("__acc$")).split("|") if p]
    pairs: list[tuple[int, int, int]] = []
    offsets: list[int] = []
    modes: Counter[str] = Counter()
    total = 0
    for page in pages:
        nl = int(s.ltn(f'qz_nlayers("{page}")') or 0)
        for li in range(max(nl, 0)):
            npl = int(s.ltn(f'qz_nplots("{page}", {li})') or 0)
            for ip in range(max(npl, 0)):
                total += 1
                f = work / "_tree.txt"
                if s.ltn(f'qz_nm_dump("{page}", {li}, {ip}, "", "{fwd(f)}")') != 1:
                    continue
                t = dict(
                    ln.partition("=")[::2]
                    for ln in f.read_text(encoding="utf-8", errors="replace").splitlines()
                )
                lfa = t.get(T + "Line/LineFillArea", "0")
                modes[lfa] += 1
                if lfa == "9":
                    offsets.append(int(float(t.get(T + "Line/FillToNextOffset", "0"))))
                    follow = t.get(T + "Patterns/All/FollowLineTransparency", "1") == "1"
                    key = "/Global/LineTransparency" if follow else T + "Patterns/All/Transparency"
                    tr = t.get(key, "0")
                    pairs.append(
                        (
                            int(float(t.get(T + "Patterns/Above/Fill/FillColor", "-1"))),
                            int(float(t.get(T + "Patterns/Below/Fill/FillColor", "-1"))),
                            int(float(tr)),
                        )
                    )
    return {
        "pages": len(pages),
        "plots": total,
        "between": len(pairs),
        "pairs": sorted(pairs),
        "offsets": sorted(offsets),
        "lfa_modes": dict(modes),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--negatives", type=int, default=20)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    root = origin_corpus_dir()
    skip = {"generated", "_baselines"}
    found = {p.name: p for p in root.rglob("*.opju") if not skip & set(p.parts)}
    chosen = [found[n] for n in POSITIVES if n in found]
    others = sorted(
        (p for n, p in found.items() if n not in POSITIVES and p.stat().st_size < 3_000_000),
        key=lambda p: p.name,
    )
    step = max(1, len(others) // max(args.negatives, 1))
    chosen += others[::step][: args.negatives]
    rows: dict[str, Any] = {}
    s = start(args.out)
    try:
        for oc in ("qz_oracle.c", "qz_names.c"):
            if not s.load_oc(HERE / oc, args.out / f"_oc_{oc}"):
                raise RuntimeError(f"{oc} failed to compile")
        for p in chosen:
            copy = args.out / "copy.opju"
            shutil.copyfile(p, copy)
            with s.deadline(240):
                rec = record_side(p.read_bytes())
                ori = origin_side(s, copy, args.out)
            same = (
                ori.get("between") == rec["between"]
                and [x[2] for x in ori.get("pairs", [])] == [x[2] for x in rec["pairs"]]
                and ori.get("offsets") == rec["offsets"]
            )
            rows[p.name] = {"record": rec, "origin": ori, "equal": same}
            verdict = "EQUAL" if same else "DIFFERENT"
            print(p.name, rec["between"], ori.get("between"), verdict, flush=True)
            s.app.NewProject()  # releases the loaded copy
            copy.unlink(missing_ok=True)
    finally:
        s.close()
    (args.out / "corpus_readback.json").write_text(json.dumps(rows, indent=1), "utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
