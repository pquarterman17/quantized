"""Judge the frame and fill decode of ``opju_note_look`` against Origin's own read-back (wave 53).

For every corpus ``.opju`` that holds a note with a stored frame colour, frame width or fill colour
(found by the decoder's own record reader), a COPY of the project is loaded in one owned
``Origin.Application`` session (``variant_specimens.start``; never ``ApplicationSI``), every
non-furniture text object of every layer is read back (``showframe``, ``fillcolor``,
``bordercolor``,
``linewidth``, ``transparency``) and compared, per file, with the decoder as MULTISETS of
``(name, frame drawn, fill colour index, width, transparency)``: the pairing by page and layer is
not needed to prove the field, and a difference names the file. Nothing is saved, nothing of the
corpus is written, 120 s per file.

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/note_look_oracle.py \
        --out C:/Users/patri/origin_specimens_w53
"""

from __future__ import annotations

import argparse
import collections
import json
import shutil
import struct
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[1] / "src"))

from axis_title_oracle import DEADLINE, corpus_files, find_corpus  # noqa: E402
from legend_oracle import FURNITURE  # noqa: E402
from variant_specimens import refuse_out, start  # noqa: E402

from quantized.io.origin_project.opju_text_records import text_records  # noqa: E402

NONE = 0xFFFFFFFC
OPAQUE_KINDS = (0,)  # the palette-index form compares exactly; direct RGB is counted apart


def decoded(path: Path) -> collections.Counter[tuple[Any, ...]]:
    """Per visible note: ``(name, frame, fill index or -4, width pt, transparency)``."""
    b = path.read_bytes()
    out: collections.Counter[tuple[Any, ...]] = collections.Counter()
    for r in text_records(b, 0, len(b)):
        if r.hidden or FURNITURE.match(r.name) or r.name == "Legend" or r.text is None:
            continue
        fill = struct.unpack_from("<I", r.body, 26)[0]
        width = struct.unpack_from("<H", r.body, 40)[0]
        line = struct.unpack_from("<I", r.body, 42)[0]
        idx = -4 if fill == NONE else (fill + 1 if fill >> 24 == 0 else -9)
        frame = int(line != NONE and width > 0)
        out[
            (
                r.name,
                frame,
                idx,
                round(width / 500, 2) if frame else 0.0,
                r.shade if idx != -4 else 0,
            )
        ] += 1
    return out


def has_look(path: Path) -> bool:
    b = path.read_bytes()
    for r in text_records(b, 0, len(b)):
        if r.hidden or FURNITURE.match(r.name) or r.text is None:
            continue
        if (
            struct.unpack_from("<I", r.body, 26)[0] != NONE
            or struct.unpack_from("<I", r.body, 42)[0] != NONE
        ):
            return True
    return False


def read_back(s: Any) -> collections.Counter[tuple[Any, ...]]:
    out: collections.Counter[tuple[Any, ...]] = collections.Counter()
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    for page in [
        n for n in str(s.app.LTStr("__acc$")).split("|") if n and not n.startswith("sparkline")
    ]:
        s.lt(f"win -a {page};")
        for li in range(int(s.ltn("page.nlayers") or 0)):
            s.lt(f'string __o$ = ""; __o$ = qz_objects("{page}", {li})$;')
            raw = str(s.app.LTStr("__o$"))
            s.lt(f"win -a {page}; page.active = {li + 1};")
            for n in [n for n in raw.split(";") if n and n != "Legend" and not FURNITURE.match(n)]:
                if not s.ltn(f"exist({n}, 16)") or not s.ltn(f"{n}.show"):
                    continue
                if s.lts(f"{n}.text$") == "" and s.ltn(f"{n}.fsize") is None:
                    continue
                frame = int(bool(s.ltn(f"{n}.showframe")) and (s.ltn(f"{n}.linewidth") or 0) > 0)
                fill = int(s.ltn(f"{n}.fillcolor") or -4)
                t = int(s.ltn(f"{n}.transparency") or 0)
                w = round(s.ltn(f"{n}.linewidth") or 0.0, 2) if frame else 0.0
                out[(n, frame, fill, w, t if fill != -4 else 0)] += 1
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--only", nargs="*", default=[], help="substrings of the files to read")
    args = ap.parse_args()
    refuse_out(args.out)
    root = find_corpus()
    files = [
        f
        for f in corpus_files(root)
        if f.suffix == ".opju"
        and (not args.only or any(o in f.name for o in args.only))
        and has_look(f)
    ][: args.limit]
    print(len(files), "files with a stored frame or fill", flush=True)
    work = args.out / "note_look_oracle"
    work.mkdir(parents=True, exist_ok=True)
    s = start(args.out)
    res: dict[str, Any] = {}
    for f in files:
        rel = f.relative_to(root).as_posix()
        copy = work / "copy.opju"
        shutil.copyfile(f, copy)
        t0 = time.monotonic()
        try:
            with s.deadline(DEADLINE):
                ok = bool(s.app.Load(str(copy.resolve())))
                got = read_back(s) if ok else collections.Counter()
        except Exception as e:  # noqa: BLE001 - recorded, the session restarts
            res[rel] = {"error": str(e)[:200]}
            s.close()
            s = start(args.out)
            continue
        want = decoded(f)
        res[rel] = {
            "ok": ok,
            "decoded": sum(want.values()),
            "read": sum(got.values()),
            "only_decoded": [[list(k), v] for k, v in (want - got).items()],
            "only_origin": [[list(k), v] for k, v in (got - want).items()],
            "seconds": round(time.monotonic() - t0, 1),
        }
        print(
            rel,
            res[rel]["decoded"],
            res[rel]["read"],
            len(res[rel]["only_decoded"]),
            len(res[rel]["only_origin"]),
            flush=True,
        )
        s.app.NewProject()
    s.close()
    (work / "note_look.json").write_text(json.dumps(res, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
