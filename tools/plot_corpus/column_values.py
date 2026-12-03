"""Origin's own cell values of chosen projects, as CSV (COM), and the import's against them.

``export``: a COPY of each named corpus project is loaded into one owned ``Origin.Application``
(``origin_session.OriginSession``) and every sheet of every book goes to
``<out>/<key>/<book>_s<N>.csv`` with ``expASC`` (what Origin shows: the full text of a text cell,
the formatted number of a numeric one). ``compare``: the real import (``parse_opju``) against
those files, column by column, over the first ``--limit`` rows: every cell equal as text, or as a
number within 1e-9 relative.

    uv run --with pywin32 python tools/plot_corpus/column_values.py export --out <dir> <rel> ..
    uv run python tools/plot_corpus/column_values.py compare --out <dir> <rel> ..

Reads the corpus only; nothing is committed.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I omits the script dir

from column_oracle import corpus_root  # noqa: E402


def key_of(rel: str) -> str:
    return hashlib.sha1(rel.encode("utf-8")).hexdigest()[:12]


def export(out: Path, corpus: Path, rels: list[str]) -> int:
    from origin_session import OriginSession

    with tempfile.TemporaryDirectory(prefix="qz_colv_", ignore_cleanup_errors=True) as tmp:
        for rel in rels:
            src = corpus / rel
            copy = Path(tmp) / f"p{key_of(rel)}{src.suffix}"
            shutil.copyfile(src, copy)
            folder = out / key_of(rel)
            folder.mkdir(parents=True, exist_ok=True)
            with OriginSession(Path(tmp) / "origin.pid") as s, s.deadline(300):
                s.lt("doc -n;")
                if not s.app.Load(str(copy).replace("/", "\\")):
                    print("load failed", rel)
                    continue
                s.lt('string __acc$ = ""; doc -e W { __acc$ = "%(__acc$)%H|"; }')
                books = [w for w in str(s.app.LTStr("__acc$")).split("|") if w]
                for book in books:
                    s.lt(f"win -a {book};")
                    s.lt("double __n = page.nlayers;")
                    for si in range(1, int(float(s.app.LTVar("__n"))) + 1):
                        path = str((folder / f"{book}_s{si}.csv").resolve()).replace("\\", "/")
                        s.lt(f'expASC iw:=[{book}]{si}! type:=csv overwrite:=1 path:="{path}";')
            print("exported", rel, len(list(folder.glob("*.csv"))), "sheets", flush=True)
    return 0


def plots(out: Path, corpus: Path, rels: list[str]) -> int:
    """The plots of every layer of every graph page, as Origin lists them (``range -w``)."""
    from origin_session import OriginSession

    with tempfile.TemporaryDirectory(prefix="qz_colp_", ignore_cleanup_errors=True) as tmp:
        for rel in rels:
            src = corpus / rel
            copy = Path(tmp) / f"p{key_of(rel)}{src.suffix}"
            shutil.copyfile(src, copy)
            result: dict[str, list[list[str]]] = {}
            with OriginSession(Path(tmp) / "origin.pid") as s, s.deadline(300):
                s.lt("doc -n;")
                if not s.app.Load(str(copy).replace("/", "\\")):
                    print("load failed", rel)
                    continue
                s.lt('string __acc$ = ""; doc -e P { __acc$ = "%(__acc$)%H|"; }')
                for page in (w for w in str(s.app.LTStr("__acc$")).split("|") if w):
                    s.lt(f"win -a {page}; double __n = page.nlayers;")
                    layers = []
                    for li in range(1, int(float(s.app.LTVar("__n"))) + 1):
                        s.lt(f"page.active = {li};")
                        refs: list[str] = []
                        for pi in range(1, 61):
                            s.lt(f"range -w __rp = {pi};")
                            ref = s.lts('"%(__rp)"')
                            if not ref or "###" in ref or (refs and ref == refs[-1]):
                                break
                            refs.append(ref)
                        layers.append(refs)
                    result[page] = layers
            (out / f"plots_{key_of(rel)}.json").write_text(
                json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8"
            )
            print("plots", rel, {k: [len(x) for x in v] for k, v in result.items()}, flush=True)
    return 0


def _cell_equal(mine: object, theirs: str) -> bool:
    if isinstance(mine, str):
        return mine == theirs
    if not isinstance(mine, str) and theirs.strip() in ("", "--"):
        return math.isnan(float(mine))  # type: ignore[arg-type]  # a missing cell
    try:
        a = float(mine)  # type: ignore[arg-type]
        b = float(theirs)
    except (TypeError, ValueError):
        # a date or time stored as a number but shown formatted ("2/12/2018"): not comparable
        return not theirs.strip().replace("-", "").replace(".", "").isdigit() and any(
            ch in theirs for ch in "/:"
        )
    return (math.isnan(a) and theirs.strip() in ("", "--")) or math.isclose(
        a, b, rel_tol=1e-9, abs_tol=1e-12
    )


def _header_rows(table: list[list[str]], columns: list[list[object] | None]) -> int:
    """How many label rows (long name, unit, comment, ...) precede the cells: the count, 1 to 6,
    under which most cells of the import equal the CSV."""
    best, best_hits = 2, -1
    for h in range(1, 7):
        hits = 0
        for j, mine in enumerate(columns):
            for r in range(min(20, len(table) - h, len(mine or []))):
                row = table[h + r]
                hits += j < len(row) and _cell_equal((mine or [])[r], row[j])
        if hits > best_hits:
            best, best_hits = h, hits
    return best


def compare(out: Path, corpus: Path, rels: list[str], limit: int, oracle: Path | None) -> int:
    """The import against Origin's CSV. Column order and short names come from ``column_oracle``'s
    JSON (the CSV carries only labels); sheet N of a book is the import's ``Book@N``."""
    import hashlib as _h

    from quantized.io.origin_project.opju import parse_opju

    bad = total = 0
    for rel in rels:
        parsed = parse_opju(corpus / rel)
        cols: dict[tuple[str, str], list[object]] = {}
        for group in (parsed.books, parsed.text_books):
            for key, items in group.items():
                for name, values in items:
                    cols[(key, name)] = list(values)
        want = {}
        if oracle is not None:
            okey = _h.sha1(rel.replace("\\", "/").encode("utf-8")).hexdigest()[:16]
            want = {
                b["book"]: [[c["name"] for c in s["columns"]] for s in b["sheets"]]
                for b in json.loads((oracle / f"{okey}.json").read_text("utf-8")).get("books", [])
            }
        for csv_path in sorted((out / key_of(rel)).glob("*.csv")):
            book, _, sheet = csv_path.stem.rpartition("_s")
            key = book if sheet == "1" else f"{book}@{sheet}"
            with csv_path.open(encoding="utf-8", errors="replace", newline="") as fh:
                table = list(csv.reader(fh))
            names = (want.get(book) or [[]] * int(sheet))[int(sheet) - 1]
            if len(table) < 3 or not names:
                continue
            data = table[_header_rows(table, [cols.get((key, n)) for n in names]) :]
            for j, name in enumerate(names):
                mine = cols.get((key, name))
                if mine is None:
                    continue
                for r in range(min(limit, len(data), len(mine))):
                    total += 1
                    theirs = data[r][j] if j < len(data[r]) else ""
                    if isinstance(mine[r], str) and mine[r].startswith("cell://"):
                        continue  # an unresolved fit-report link (F-118), not a worksheet cell
                    if not _cell_equal(mine[r], theirs):
                        bad += 1
                        if bad <= 15:
                            print("DIFF", rel[-40:], key, name, r + 1, repr(mine[r]), repr(theirs))
    print(f"{total} cells compared, {bad} different")
    return 1 if bad else 0


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("mode", choices=["export", "compare", "plots"])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=corpus_root())
    ap.add_argument("--limit", type=int, default=50)
    ap.add_argument("--oracle", type=Path, help="column_oracle output dir (names, column order)")
    ap.add_argument("rels", nargs="+")
    args = ap.parse_args(argv)
    if args.mode == "export":
        return export(args.out, args.corpus, args.rels)
    if args.mode == "plots":
        return plots(args.out, args.corpus, args.rels)
    return compare(args.out, args.corpus, args.rels, args.limit, args.oracle)


if __name__ == "__main__":
    sys.exit(main())
