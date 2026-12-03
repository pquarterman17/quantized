"""Origin's own list of books, sheets and columns of every corpus project (COM oracle).

For each project: a COPY is loaded (never the corpus file, never saved) into ONE owned
``Origin.Application`` instance (``origin_session.OriginSession``: refuses to start beside a foreign
Origin, records and kills only its own PID, per-file deadline). Per book: short name, long name; per
sheet: name, long name, rows; per column: short name, long name, unit, comment, designation
(``wks.col.type``), used rows. Written one JSON per project under ``--out`` (outside the repo);
``--resume`` skips projects already listed (a ``timeout`` is recorded with its size and not tried
again). One session serves many projects (renewed after a failed load, a timeout or 25 files).
Stop a run by creating ``<out>/STOP`` (checked between two files) or with ``--max-files``; never by
killing it.

    uv run --with pywin32 python tools/plot_corpus/column_oracle.py --out <dir> [--only <substring>]

The judge is ``column_judge.py``; nothing of the corpus is committed.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import tempfile
import time
from collections import Counter
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I omits the script dir

from origin_session import OriginBusyError, OriginSession  # noqa: E402

SKIP_PARTS = {"generated", "_exports", "_baselines", "ground_truth_public", "probes", "_probe"}
# Files Origin cannot load by design: test fixtures made by a project's own tests and files our own
# writer made. They are LISTED by folder (``--list-skipped``), never loaded.
FAKE_PARTS = {"fixtures", "synthetic"}
FAKE_PREFIX = ("mock_", "synthetic")


def is_fake(root: Path, p: Path) -> bool:
    parts = p.relative_to(root).parts
    return bool(FAKE_PARTS & {x.lower() for x in parts[:-1]}) or parts[-1].lower().startswith(
        FAKE_PREFIX
    )


def corpus_root() -> Path:
    for parent in Path(__file__).resolve().parents:
        if (parent / "test-data" / "origin").is_dir():
            return parent / "test-data" / "origin"
    return Path("test-data/origin")


BROKEN_BELOW = 100 * 1024  # the smallest files are the broken ones: they come last


def deadline_for(size: int) -> float:
    """60 s up to 5 MB, 120 s up to 15 MB, 300 s above."""
    return 60.0 if size <= 5 << 20 else 120.0 if size <= 15 << 20 else 300.0


def projects(root: Path) -> tuple[list[Path], list[Path]]:
    """``(to load, fake)``: every ``.opju`` / ``.opj`` outside the generated and export folders.
    The public corpus comes first, then the owner corpus; within each, files from 100 KB up
    first (smaller ones, mostly broken, last), ``.opju`` before ``.opj``, smallest first."""
    found = [
        p
        for ext in ("*.opju", "*.opj")
        for p in root.rglob(ext)
        if not SKIP_PARTS & set(p.relative_to(root).parts)
    ]
    fake = sorted(p for p in found if is_fake(root, p))
    real = [p for p in found if not is_fake(root, p)]
    real.sort(
        key=lambda p: (
            p.relative_to(root).parts[0] != "public",
            p.stat().st_size < BROKEN_BELOW,
            p.suffix.lower() != ".opju",
            p.stat().st_size,
            str(p),
        )
    )
    return real, fake


def key_of(root: Path, src: Path) -> str:
    rel = str(src.relative_to(root)).replace("\\", "/")
    return hashlib.sha1(rel.encode("utf-8")).hexdigest()[:16]


def _cell(s: OriginSession, row: int, col: int) -> float | None:
    """One numeric cell of the active sheet (``None`` for a text or empty cell); pairs a sheet with
    the import's by what it HOLDS when names and row counts tie."""
    value = s.ltn(f"cell({row},{col})")
    return None if value is None or value != value or abs(value) < 1e-299 else float(f"{value:.9g}")


def read_project(s: OriginSession) -> dict[str, Any]:
    """The books of the loaded project, by LabTalk."""

    def num(expr: str) -> float:
        s.lt(f"double __n = {expr};")
        return float(s.app.LTVar("__n"))

    s.lt('string __acc$ = "";')
    s.lt('doc -e W { __acc$ = "%(__acc$)%H|"; }')
    out: list[dict[str, Any]] = []
    for book in (w for w in str(s.app.LTStr("__acc$")).split("|") if w):
        s.lt(f"win -a {book};")
        info: dict[str, Any] = {"book": book, "long_name": s.lts("page.longname$"), "sheets": []}
        for si in range(1, int(num("page.nlayers")) + 1):
            s.lt(f"page.active = {si};")
            cols = []
            for j in range(1, int(num("wks.ncols")) + 1):
                s.lt(f"range __rc = [{book}]{si}!col({j});")
                cols.append(
                    {
                        "name": s.lts("__rc.name$"),
                        "long_name": s.lts("__rc.lname$"),
                        "unit": s.lts("__rc.unit$"),
                        "comment": s.lts("__rc.comment$"),
                        "type": int(num("__rc.type")),
                        "rows": int(num("__rc.nRows")),
                        "head": [_cell(s, r, j) for r in (1, 2, 3)],
                    }
                )
            info["sheets"].append(
                {
                    "sheet": s.lts("layer.name$"),
                    "long_name": s.lts("layer.longname$"),
                    "rows": int(num("wks.nrows")),
                    "columns": cols,
                }
            )
        out.append(info)
    return {"books": out}


class Runner:
    """One owned session for many projects; renewed after a failed load, a timeout, an error or
    every ``RENEW_EVERY`` projects. Only ``OriginSession`` ever starts or kills Origin."""

    RENEW_EVERY = 25

    def __init__(self, work: Path) -> None:
        self.work = work
        self.session: OriginSession | None = None
        self.loaded = 0
        self.count = 0

    def close(self) -> None:
        if self.session is not None:
            self.session.close()
        self.session, self.loaded = None, 0

    def _sweep(self, keep: Path) -> None:
        """Delete the copies of earlier projects (the one just read stays: Origin holds it)."""
        for old in self.work.glob("project*"):
            if old != keep:
                try:
                    old.unlink()
                except OSError:
                    pass

    def run_one(self, src: Path, out_json: Path, seconds: float, size: int = 0) -> str:
        """Oracle ``src`` into ``out_json``: ``ok``, ``load_failed``, ``timeout`` or ``error``."""
        self.count += 1
        copy = self.work / f"project{self.count}{src.suffix}"  # a new name: Origin locks the last
        shutil.copyfile(src, copy)  # the corpus file itself is never opened
        result: dict[str, Any]
        try:
            if self.session is None:
                self.session = OriginSession(self.work / "origin.pid").start()
            s = self.session
            with s.deadline(seconds):
                s.lt("doc -n;")  # a fresh, empty project: the previous one is closed unsaved
                if not s.app.Load(str(copy).replace("/", "\\")):
                    result = {"status": "load_failed"}
                else:
                    result = {"status": "ok", **read_project(s)}
            if s.timed_out:
                result = {"status": "timeout", "bytes": size}
        except OriginBusyError:
            self.close()
            raise  # a foreign Origin: stop the whole run, touch nothing
        except Exception as exc:  # noqa: BLE001 - one project's failure is its own row
            if self.session is not None and self.session.timed_out:
                result = {"status": "timeout", "bytes": size}  # the deadline killed the COM call
            else:
                result = {"status": "error", "error": f"{type(exc).__name__}: {str(exc)[:160]}"}
        self.loaded += 1
        self._sweep(copy)
        if result["status"] != "ok" or self.loaded >= self.RENEW_EVERY:
            self.close()
        out_json.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
        return str(result["status"])


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]  # CJK project names
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=corpus_root())
    ap.add_argument("--only", default="", help="substring of the corpus-relative path")
    ap.add_argument("--paths-from", type=Path, help="file with one corpus-relative path per line")
    ap.add_argument("--list-skipped", action="store_true")
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--max-files", type=int, default=0, help="stop after this many projects")
    args = ap.parse_args(argv)
    args.out.mkdir(parents=True, exist_ok=True)
    stop_file = args.out / "STOP"  # create it to stop between two files; never kill the run
    index_path = args.out / "index.json"
    index: dict[str, str] = json.loads(index_path.read_text("utf-8")) if index_path.exists() else {}
    real, fake = projects(args.corpus)
    if args.list_skipped:
        for folder, n in sorted(
            Counter(str(p.parent.relative_to(args.corpus)) for p in fake).items()
        ):
            print(f"{n:4d} not loaded (fake or synthetic)  {folder}")
        return 0
    wanted = set(args.paths_from.read_text("utf-8").splitlines()) if args.paths_from else None
    done = 0
    with tempfile.TemporaryDirectory(prefix="qz_colora_", ignore_cleanup_errors=True) as tmp:
        runner = Runner(Path(tmp))
        try:
            for src in real:
                rel = str(src.relative_to(args.corpus)).replace("\\", "/")
                if args.only not in rel or (wanted is not None and rel not in wanted):
                    continue
                out_json = args.out / f"{key_of(args.corpus, src)}.json"
                if args.resume and out_json.exists() and rel in index:
                    continue
                if stop_file.exists() or (args.max_files and done >= args.max_files):
                    print("stopped between two files", flush=True)
                    break
                t0 = time.time()
                size = src.stat().st_size
                status = runner.run_one(src, out_json, deadline_for(size), size)
                index[rel] = key_of(args.corpus, src)
                index_path.write_text(json.dumps(index, indent=0), encoding="utf-8")
                done += 1
                print(f"{status:12s} {time.time() - t0:6.1f}s  {rel}", flush=True)
        finally:
            runner.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
