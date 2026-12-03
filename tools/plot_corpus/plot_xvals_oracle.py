"""Read the X values of chosen plots FROM ORIGIN (dead-pages lane, F-483: row numbers).

A COPY of each project is loaded in an owned ``Origin.Application`` session (``OriginSession``;
never ``ApplicationSI``); per ``<path substring>:<page>`` spec, every plot of every layer of the
page is read with ``qz_xvals.c`` (the point count and the first, second and last X the plot draws,
and its first Y) beside LabTalk's ``xof(%C)``. Nothing is saved; 120 s per file::

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/plot_xvals_oracle.py \
        --out C:/Users/patri/origin_specimens_w46 --page SOP_meas.opju:6C_CC
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, corpus_files, find_corpus  # noqa: E402
from curve_style_oracle import new_session  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402


def read_page(s: Any, page: str, tmp: Path) -> list[dict[str, Any]]:
    s.lt(f"win -a {page};")
    out: list[dict[str, Any]] = []
    fwd = str((tmp / "xv.txt").resolve()).replace(chr(92), "/")
    dump = str((tmp / "tree.txt").resolve()).replace(chr(92), "/")
    for li in range(int(s.ltn("page.nlayers") or 0)):
        s.lt(f"win -a {page}; page.active = {li + 1}; layer -c;")
        n = int(s.ltn(f'qz_cs_file("{page}", {li}, "{dump}")') or 0)  # the plot count
        for pi in range(max(n, 0)):
            s.lt(f"layer.plot = {pi + 1};")
            rec: dict[str, Any] = {"layer": li, "plot": pi, "dataset": s.lts('"%C"')}
            s.lt("%A = xof(%C);")
            rec["xof"] = s.lts('"%A"')
            got = s.ltn(f'qz_xv_file("{page}", {li}, {pi}, "{fwd}")')
            rec["points"] = got
            if got is not None and got > 0:
                for line in (tmp / "xv.txt").read_text(encoding="utf-8").splitlines():
                    k, _, v = line.partition("=")
                    rec[k] = v
            out.append(rec)
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--page", action="append", required=True, help="<path substring>:<page name>")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    root = find_corpus()
    odir = args.out / "plot_xvals"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    files = corpus_files(root)
    s = new_session(odir)
    s.load_oc(HERE / "qz_xvals.c", odir / "_oc")
    target = odir / "plot_xvals.json"
    # a run ADDS to what earlier runs read (keyed by spec)
    result: dict[str, Any] = {}
    if target.exists():
        result = json.loads(target.read_text(encoding="utf-8"))
    try:
        by_file: dict[Path, list[tuple[str, str]]] = {}
        for spec in args.page:
            part, _, page = spec.rpartition(":")
            hits = [p for p in files if part in p.relative_to(root).as_posix()]
            if len(hits) != 1:
                print(f"{spec}: {len(hits)} files match; skipped")
                continue
            by_file.setdefault(hits[0], []).append((spec, page))
        for src, specs in by_file.items():  # a project is loaded ONCE for all its pages
            dst = tmp / "copy.opju"
            shutil.copyfile(src, dst)
            with s.deadline(args.deadline):
                s.app.NewProject()
                ok = bool(s.app.Load(str(dst.resolve())))
                for spec, page in specs:
                    result[spec] = read_page(s, page, tmp) if ok else "Load failed"
                s.app.NewProject()
            dst.unlink(missing_ok=True)
    finally:
        s.close()
        shutil.rmtree(tmp, ignore_errors=True)
    target.write_text(json.dumps(result, indent=1), encoding="utf-8")
    print(json.dumps(result, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
