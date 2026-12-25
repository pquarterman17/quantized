"""Every curve Origin draws, for every graph page of the local corpus (step 1 of the curve census).

Per project a COPY is loaded in an owned ``Origin.Application`` (``OriginSession``, never
``ApplicationSI``) and ``qz_curves.c`` writes one line per layer and plot: type, shown or hidden,
dataset, the columns it reads, how many points it draws and how many lie inside the layer's limits.
``curve_census.py`` holds the app to it. Resumable: a project with a result is not read again.
The output holds file and book names, so it stays outside the repository::

    uv run --no-sync --with pywin32 python tools/plot_corpus/curve_census_oracle.py --out DIR
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

SKIP = {"generated", "_baselines", "_exports"}


def census_files(root: Path) -> list[Path]:
    """Every project of the corpus except the built specimens and saved results."""
    return sorted(
        p
        for p in root.rglob("*.op*")
        if p.suffix.lower() in (".opj", ".opju") and not SKIP & set(p.relative_to(root).parts[:-1])
    )


def key_of(rel: str) -> str:
    return hashlib.sha1(rel.encode()).hexdigest()[:12]


def read_one(session: OriginSession, source: Path, copy: Path, target: Path, limit: float) -> bool:
    shutil.copy(source, copy)
    win = str(target.resolve()).replace("/", "\\")
    try:
        with session.deadline(limit):
            session.lt("doc -s; doc -n;")
            loaded = session.app.Load(str(copy.resolve()).replace("/", "\\"))
            pages = session.ltn(f'qz_curves_all("{win}")') if loaded else None
            session.lt("doc -s;")
            return pages is not None and pages >= 0
    except Exception as exc:  # noqa: BLE001 - one bad project must not end the sweep
        print("ERR", type(exc).__name__, flush=True)
        return False
    finally:
        try:
            copy.unlink(missing_ok=True)
        except PermissionError:  # Origin still holds it; the next run overwrites it
            pass


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--seconds", type=float, default=1500, help="stop after this long; run again")
    ap.add_argument("--file-seconds", type=float, default=240)
    args = ap.parse_args()
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "copy").mkdir(exist_ok=True)
    index = {key_of(r): r for r in (p.relative_to(root).as_posix() for p in census_files(root))}
    (args.out / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")
    todo = [k for k in index if not any((args.out / f"{k}{s}").exists() for s in (".txt", ".fail"))]
    print(len(index), "projects,", len(todo), "to read", flush=True)
    end = time.monotonic() + args.seconds
    while todo and time.monotonic() < end:
        with OriginSession(args.out / "origin.pid") as session:
            with session.deadline(120):
                if not session.load_oc(HERE / "qz_curves.c", args.out / "_oc"):
                    raise RuntimeError("qz_curves.c did not compile")
            while todo and time.monotonic() < end:
                key = todo.pop(0)
                rel, out = index[key], args.out / f"{key}.txt"
                copy = args.out / "copy" / (key + Path(rel).suffix)
                if read_one(session, root / rel, copy, out, args.file_seconds):
                    continue
                out.unlink(missing_ok=True)
                (args.out / f"{key}.fail").write_text(rel, encoding="utf-8")
                print("FAIL", rel, flush=True)
                break  # a fresh instance: this one may be stuck or gone
    print(len(todo), "left", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
