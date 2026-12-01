"""Read every corpus ``.opju``'s axis-title objects FROM ORIGIN into one JSON oracle.

Wave 35 (``origin-specimens35`` lane, part 2). For each graph page and layer of
each project it records the RAW text (``%(...)`` and ``\\b(...)`` escapes as
stored) of ``xb`` / ``yl`` / ``yr`` / ``xt`` with whether the object exists
(``exist(obj, 16)``) and its ``<obj>.show``, plus ``page.longname$`` and the
layer count. Output, written after EVERY file (``_meta.complete`` is false
until the last)::

    <out>/axis_title_oracle/axis_titles.json     keyed by corpus-relative path

Safety, beyond ``origin_session``'s (``Origin.Application`` only, refuses to
start beside another Origin, exact-PID kill, per-file deadline):

* a COPY of each project is loaded from ``<out>/axis_title_oracle/_tmp`` and
  deleted afterwards, so the corpus file is never opened for writing; nothing is
  ever saved, and no ``doc -s`` is sent (its effect on a loaded file was not
  verified): the next file starts with ``NewProject`` instead;
* a timeout or failed Load closes the session and the next file gets a fresh one;
* the three huge projects go last.

Skipped: ``generated/``, synthetic sets and tool probe directories.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/axis_title_oracle.py --out C:/Users/patri/origin_specimens_w35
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

from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

OBJECTS = ("xb", "yl", "yr", "xt")
SKIP_DIRS = frozenset(
    {
        "generated",
        "_probe",
        "_folder_probe",
        "converted",
        "synthetic",
        "_baselines",
        "analysis_oracle",
        "_exports",
        "probes",
    }
)
HUGE_MARKERS = ("SOP_meas", "PerceivedRiskandPrediction")
DEADLINE = 120.0
METHOD = (
    "app.Load of a copy in an owned Origin.Application session; per graph page "
    "(doc -e P) and layer (page.active): exist(obj,16), obj.show, obj.text$ (raw) "
    "for xb, yl, yr, xt; page.longname$, page.nlayers. No displayed form: LabTalk "
    "gives none for a title object, so none is recorded."
)


def find_corpus() -> Path:
    for parent in HERE.parents:
        cand = parent / "test-data" / "origin"
        if cand.is_dir():
            return cand
    raise SystemExit("../test-data/origin not found")


def corpus_files(root: Path) -> list[Path]:
    files = [
        p for p in root.rglob("*.opju") if not (SKIP_DIRS & set(p.relative_to(root).parts[:-1]))
    ]

    def huge(p: Path) -> bool:
        return any(m in p.name for m in HUGE_MARKERS) or p.stat().st_size > 20_000_000

    return sorted(files, key=lambda p: (huge(p), p.relative_to(root).as_posix()))


def read_object(s: Any, name: str) -> dict[str, Any]:
    exists = s.ltn(f"exist({name}, 16)")
    rec: dict[str, Any] = {"exists": bool(exists)}
    if exists:
        rec["show"] = s.ltn(f"{name}.show")
        rec["text"] = s.lts(f"{name}.text$")
    return rec


def read_project(s: Any) -> list[dict[str, Any]]:
    s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
    names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
    pages: list[dict[str, Any]] = []
    skipped = 0
    for name in names:
        if name.startswith("sparkline"):  # worksheet-embedded sparklines, not figures
            skipped += 1
            continue
        s.lt(f"win -a {name};")
        n_layers = int(s.ltn("page.nlayers") or 0)
        page: dict[str, Any] = {
            "name": name,
            "long_name": s.lts("page.longname$"),
            "n_layers": n_layers,
            "layers": [],
        }
        for li in range(1, n_layers + 1):
            s.lt(f"page.active = {li};")
            page["layers"].append({"index": li - 1, **{o: read_object(s, o) for o in OBJECTS}})
        pages.append(page)
    if skipped:
        pages.append({"skipped_sparklines": skipped})
    return pages


def one_file(s: Any, src: Path, tmp: Path) -> dict[str, Any]:
    dst = tmp / "copy.opju"
    shutil.copyfile(src, dst)
    try:
        s.app.NewProject()
        if not s.app.Load(str(dst.resolve())):
            return {"status": "failed", "reason": "Load returned false"}
        t_load = time.monotonic()
        pages = read_project(s)
        return {"status": "ok", "pages": pages, "read_seconds": round(time.monotonic() - t_load, 2)}
    finally:
        try:  # Origin may still hold the copy open; the end-of-run rmtree gets it
            s.app.NewProject()
            dst.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


def meta(s: Any | None, complete: bool, prior: dict[str, Any]) -> dict[str, Any]:
    out = dict(prior)
    out.update({"method": METHOD, "date": datetime.date.today().isoformat(), "complete": complete})
    if s is not None:
        out["origin_version"] = s.ltn("@V")
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", default="", help="substring filter on the relative path (smoke test)")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true", help="skip files already recorded ok")
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]  # non-ASCII corpus paths
    root = args.corpus or find_corpus()
    odir = args.out / "axis_title_oracle"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    target = odir / (
        "axis_titles.json" if not args.only and not args.limit else "axis_titles_partial.json"
    )
    data: dict[str, Any] = {}
    if args.resume and target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    files = [p for p in corpus_files(root) if args.only in p.relative_to(root).as_posix()]
    if args.limit:
        files = files[: args.limit]

    def write(complete: bool, s: Any | None) -> None:
        data["_meta"] = meta(s, complete, data.get("_meta", {}))
        target.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")

    session: OriginSession | None = None
    try:
        for i, src in enumerate(files, 1):
            rel = src.relative_to(root).as_posix()
            if args.resume and data.get(rel, {}).get("status") == "ok":
                continue
            t0 = time.monotonic()
            try:
                if session is None:
                    session = OriginSession(odir / "origin.pid").start()
                with session.deadline(args.deadline):
                    row = one_file(session, src, tmp)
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
            write(False, session)
            n_p = len(row.get("pages", []))
            print(f"[{i}/{len(files)}] {row['status']} {n_p} pages {rel}", flush=True)
        write(not (args.only or args.limit), session)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
