"""Export Origin's OWN picture of chosen corpus graph pages (the visual oracle).

Wave 46 (``dead-pages`` lane). A COPY of each project is loaded in an owned ``Origin.Application``
session (``OriginSession``; never ``ApplicationSI``), the page is exported with ``expGraph`` to
``<out>/page_png/<file stem>__<page>.png`` and nothing is saved. 120 s per file; a timeout or a
failed Load starts a fresh session::

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/page_png_oracle.py \
        --out C:/Users/patri/origin_specimens_w46 --page Figure_20.opju:Graph3
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, corpus_files, find_corpus  # noqa: E402
from legend_oracle import start_session  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402


def export_page(s: Any, src: Path, page: str, dest: Path, tmp: Path) -> bool:
    dst = tmp / ("copy" + src.suffix.lower())
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return False
        s.lt(f"win -a {page};")
        fwd = str(dest.parent.resolve()).replace("\\", "/")
        s.lt(
            f'expGraph type:=png path:="{fwd}" filename:="{dest.stem}" overwrite:=replace;'
        )
        return dest.exists()
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--page", action="append", required=True, help="<path substring>:<page name>")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    root = find_corpus()
    odir = args.out / "page_png"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    files = corpus_files(root)
    session = None
    try:
        for spec in args.page:
            part, _, page = spec.rpartition(":")
            hits = [p for p in files if part in p.relative_to(root).as_posix()]
            if len(hits) != 1:
                print(f"{spec}: {len(hits)} files match; skipped")
                continue
            src = hits[0]
            dest = odir / f"{src.stem}__{page}.png"
            try:
                if session is None:
                    session = start_session(odir)
                    print(f"origin pid {session.owned.pid if session.owned else '?'}", flush=True)
                with session.deadline(args.deadline):
                    ok = export_page(session, src, page, dest, tmp)
            except Exception as exc:  # noqa: BLE001
                ok = False
                print("error", repr(exc)[:200])
                if session is not None:
                    session.close()
                session = None
            print(f"{'ok' if ok else 'FAILED'} {dest.name}", flush=True)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
