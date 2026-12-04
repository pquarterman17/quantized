"""Read Origin's own box NUMBERS (data, percentiles, statistics) of every corpus box plot.

Wave 49 (``box-rules`` lane). ``box_settings_oracle.py`` records how a box plot is SET (whisker,
quantile method); this records the numbers Origin computes from the plot's own data, so the app's
box statistics (``calc.statplots.box_stats`` / ``lib/statstage.boxStatsClient`` under the rule the
import seeds) can be judged against Origin's, never against pixels. Per plot of a type-206 layer
(``qz_boxdata.c``): the finite Y values, ``ocmath_percentiles`` under each of Origin's five methods
at 1, 5, 10, 25, 50, 75, 90, 95 and 99 percent, and Origin's mean, SD, SEM, min and max.

Safety is ``box_settings_oracle``'s: ``Origin.Application`` only (via ``OriginSession``), a COPY of
each project is loaded and deleted, nothing is saved, 120 s per file, ``--stop-file`` ends the run
between files::

    <out>/box_numbers_oracle/box_numbers.json     keyed by corpus-relative path

    uv run python tools/plot_corpus/box_numbers_oracle.py \
        --out C:/Users/patri/origin_specimens_w35 --stop-file C:/Users/patri/br.stop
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

from axis_title_oracle import DEADLINE, corpus_files, find_corpus  # noqa: E402
from legend_oracle import start_session  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

BOX_PLOT_TYPE = 206
PERCENTS = (1, 5, 10, 25, 50, 75, 90, 95, 99)
METHOD = (
    "app.Load of a copy in an owned Origin.Application session; per graph page and type-206 layer "
    "qz_boxdata.c qz_bxd_file: the plot's finite Y values (DataPlot.GetDataPoints), "
    "ocmath_percentiles methods 0..4 at 1/5/10/25/50/75/90/95/99, "
    "ocmath_basic_summary_stats, min, max."
)


def parse_plots(path: Path) -> list[dict[str, Any]]:
    """The blocks of a ``qz_bxd_file`` dump as ``{index, n, stats, pct, values}``."""
    out: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        head, _, rest = line.partition(" ")
        if head == "#plot":
            idx, n = rest.split()[:2]
            cur = {"index": int(idx), "n": int(float(n)), "stats": None, "pct": {}, "values": []}
            out.append(cur)
        elif cur is None:
            continue
        elif head == "S":
            keys = ("mean", "sd", "sem", "min", "max")
            cur["stats"] = dict(zip(keys, (float(x) for x in rest.split()), strict=True))
        elif head.startswith("P") and head[1:].isdigit():
            vals = [float(x) for x in rest.split()]
            if len(vals) == len(PERCENTS):
                cur["pct"][head[1:]] = dict(zip(map(str, PERCENTS), vals, strict=True))
        elif head == "V":
            cur["values"] = [float(x) for x in rest.split()]
    return out


def read_layer(s: Any, page: str, li: int, tmp: Path) -> list[dict[str, Any]]:
    s.lt(f"win -a {page}; page.active = {li + 1}; layer -c;")
    fwd = str((tmp / "num.txt").resolve()).replace("\\", "/")
    n = int(s.ltn(f'qz_bxd_file("{page}", {li}, "{fwd}")') or 0)
    return parse_plots(tmp / "num.txt") if n > 0 else []


def read_project(s: Any, tmp: Path, boxes: dict[str, Any]) -> list[dict[str, Any]]:
    """Only the layers ``box_settings.json`` lists as holding a type-206 plot are read."""
    pages: list[dict[str, Any]] = []
    for page in boxes["pages"]:
        s.lt(f"win -a {page['name']};")
        layers = []
        for layer in page["layers"]:
            plots = read_layer(s, page["name"], layer["index"], tmp)
            layers.append({"index": layer["index"], "plots": plots})
        pages.append({"name": page["name"], "layers": layers})
    return pages


def one_file(s: Any, src: Path, tmp: Path, boxes: dict[str, Any]) -> dict[str, Any]:
    dst = tmp / ("copy" + src.suffix.lower())
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        return {"status": "ok", "pages": read_project(s, tmp, boxes)}
    finally:
        try:
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def new_session(odir: Path) -> OriginSession:
    s = start_session(odir)
    if not s.load_oc(HERE / "qz_boxdata.c", odir / "_oc"):
        s.close()
        raise RuntimeError("qz_boxdata.c failed to compile")
    return s


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", action="append", default=[], help="substring of the relative path")
    ap.add_argument("--resume", action="store_true", help="skip files already recorded ok")
    ap.add_argument("--stop-file", type=Path, default=None, help="end the run between files")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    settings = json.loads(
        (args.out / "box_settings_oracle" / "box_settings.json").read_text(encoding="utf-8")
    )
    odir = args.out / "box_numbers_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    target = odir / ("box_numbers_partial.json" if args.only else "box_numbers.json")
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [
        p
        for p in corpus_files(root)
        if p.relative_to(root).as_posix() in settings
        and settings[p.relative_to(root).as_posix()].get("status") == "ok"
        and settings[p.relative_to(root).as_posix()].get("pages")
        and (not args.only or any(o in p.relative_to(root).as_posix() for o in args.only))
    ]

    def write(complete: bool) -> None:
        data["_meta"] = {
            "method": METHOD,
            "date": datetime.date.today().isoformat(),
            "complete": complete,
        }
        target.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

    session: OriginSession | None = None
    stopped = False
    try:
        for i, src in enumerate(files, 1):
            if args.stop_file is not None and args.stop_file.exists():
                print("stop file seen: ending between files", flush=True)
                stopped = True
                break
            rel = src.relative_to(root).as_posix()
            if args.resume and data.get(rel, {}).get("status") == "ok":
                continue
            t0 = time.monotonic()
            try:
                if session is None:
                    session = new_session(odir)
                    print(f"origin pid {session.owned.pid if session.owned else '?'}", flush=True)
                with session.deadline(args.deadline):
                    row = one_file(session, src, tmp, settings[rel])
            except Exception as exc:  # noqa: BLE001 - record, then start a fresh session
                timed_out = bool(session and session.timed_out)
                if session is not None:
                    session.close()
                session = None
                row = {"status": "timeout" if timed_out else "failed", "reason": repr(exc)[:300]}
            if row["status"] != "ok" and session is not None:
                session.close()
                session = None
            row["seconds"] = round(time.monotonic() - t0, 2)
            data[rel] = row
            write(False)
            plots = sum(len(layer["plots"]) for p in row.get("pages", []) for layer in p["layers"])
            print(f"[{i}/{len(files)}] {row['status']} {plots} plots", flush=True)
        write(not args.only and not stopped)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
