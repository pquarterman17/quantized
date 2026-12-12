"""Read every ``FitLine`` page of the corpus FROM ORIGIN, with Origin's own picture of it (F-940).

A fit report's ``FitLine`` page is one LZ4 ``_SEPD`` attachment (F-583); the import reads its curves
(F-811, F-916) and, since F-940, its axis titles, legend presence and plot styles from the unpacked
window. This records Origin's side per page and layer: the axis title objects ``xb`` / ``yl`` /
``yr`` / ``xt`` (``exist``, ``show``, raw ``text$``), the ``Legend`` object, the plots (data
reference, plot type, colour, line style, width, symbol shape and size: ``curve_style_oracle``'s
read), and a PNG of the page (``expGraph``) beside the JSON.

Safety is ``curve_style_oracle``'s: ``Origin.Application`` only (``OriginSession``: refuses to
start beside another Origin, kills its exact PID), a COPY of each project is loaded and deleted,
nothing is saved, 120 s per file. ``--out`` inside the repo or ``../test-data`` is refused.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/fitline_oracle.py --out C:/Users/patri/origin_fitline
"""

from __future__ import annotations

import argparse
import datetime
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import DEADLINE, OBJECTS, corpus_files, find_corpus, read_object  # noqa: E402
from curve_style_oracle import new_session, read_layer  # noqa: E402
from legend_oracle import read_legend  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

METHOD = (
    "app.Load of a copy in an owned Origin.Application session; every graph page whose short name "
    "starts with FitLine: per layer exist / show / raw text$ of xb, yl, yr, xt, the Legend object, "
    "curve_style_oracle's plot read, layer.x/y from / to / type / inc (F-990, F-993), every page "
    "of the COM GraphPages collection (F-994), and expGraph PNG (the page's own size and "
    "resolution)."
)


def read_page(s: Any, name: str, tmp: Path, png_dir: Path, stem: str) -> dict[str, Any]:
    s.lt(f"win -a {name};")
    n_layers = int(s.ltn("page.nlayers") or 0)
    page: dict[str, Any] = {"name": name, "long_name": s.lts("page.longname$"), "layers": []}
    for li in range(n_layers):
        s.lt(f"win -a {name}; page.active = {li + 1};")
        layer = read_layer(s, name, li, tmp)
        s.lt(f"win -a {name}; page.active = {li + 1};")
        layer["axes"] = {  # the stored ranges and scale types (F-990: the census judges them)
            f"{ax}_{f}": s.ltn(f"layer.{ax}.{f}")
            for ax in ("x", "y")
            for f in ("from", "to", "type", "inc")
        }
        layer["objects"] = {o: read_object(s, o) for o in OBJECTS}
        layer["legend"] = read_legend(s)
        page["layers"].append(layer)
    pw = s.ltn("page.width")
    if pw and pw > 0:
        dest = png_dir / f"{name}.png"
        scratch = png_dir / "_x"  # Origin names the file after the long name: one page at a time
        scratch.mkdir(exist_ok=True)
        for old in scratch.glob("*.png"):  # an existing file pops a dialog that hangs Origin
            old.unlink()
        page["png"] = None
        if s.lt(f'expGraph type:=PNG path:="{scratch}\\";'):
            made = sorted(scratch.glob("*.png"))
            if len(made) == 1:
                made[0].replace(dest)
                page["png"] = dest.name
    page["png_stem"] = stem
    return page


def read_project(s: Any, tmp: Path, png_dir: Path, stem: str) -> list[dict[str, Any]]:
    # the COM collection, not a LabTalk string built in `doc -e P`: that string stops at its
    # length limit (656 of Hc2's 981 pages) and the later pages were silently not listed (F-994)
    pages = s.app.GraphPages
    names = [n for n in (pages.Item(i).Name for i in range(pages.Count)) if n.startswith("FitLine")]
    png_dir.mkdir(parents=True, exist_ok=True)
    return [read_page(s, n, tmp, png_dir, stem) for n in names]


def one_file(s: Any, src: Path, tmp: Path, png_dir: Path, stem: str) -> dict[str, Any]:
    dst = tmp / "copy.opju"
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        return {"status": "ok", "pages": read_project(s, tmp, png_dir, stem)}
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def fitline_files(root: Path, census: dict[str, Any]) -> list[Path]:
    """The corpus ``.opju`` files that hold a FitLine page: Origin's own census (the axis-title
    oracle's page list) when given, else a byte search for the name."""
    if census:
        keep = {
            rel
            for rel, row in census.items()
            if rel != "_meta"
            and any(str(p.get("name", "")).startswith("FitLine") for p in row.get("pages", []))
        }
        return [p for p in corpus_files(root) if p.relative_to(root).as_posix() in keep]
    return [p for p in corpus_files(root) if b"FitLine" in p.read_bytes()]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--census", type=Path, default=None, help="axis_titles.json (page list)")
    ap.add_argument("--only", default="", help="substring filter on the relative path")
    ap.add_argument("--deadline", type=float, default=max(DEADLINE, 1500.0))
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    odir = args.out / "fitline_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    census = json.loads(args.census.read_text(encoding="utf-8")) if args.census else {}
    files = [p for p in fitline_files(root, census) if args.only in p.relative_to(root).as_posix()]
    data: dict[str, Any] = {}
    session: OriginSession | None = None
    try:
        for i, src in enumerate(files, 1):
            rel = src.relative_to(root).as_posix()
            stem = f"p{i:02d}"
            t0 = time.monotonic()
            try:
                if session is None:
                    session = new_session(odir)
                    print(f"origin pid {session.owned.pid if session.owned else '?'}", flush=True)
                with session.deadline(args.deadline):
                    row = one_file(session, src, tmp, odir / "png" / stem, stem)
            except Exception as exc:  # noqa: BLE001 - record, then start a fresh session
                timed_out = bool(session and session.timed_out)
                if session is not None:
                    session.close()
                session = None
                row = {"status": "timeout" if timed_out else "failed", "reason": repr(exc)[:300]}
            row["seconds"] = round(time.monotonic() - t0, 2)
            data[rel] = row
            print(f"[{i}/{len(files)}] {row['status']} {len(row.get('pages', []))} pages {rel}")
            meta = {"method": METHOD, "date": datetime.date.today().isoformat()}
            if session is not None:
                meta["origin_version"] = session.ltn("@V")
            data["_meta"] = meta
            (odir / "fitline.json").write_text(
                json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8"
            )
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
