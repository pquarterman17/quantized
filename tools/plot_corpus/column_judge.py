"""Judge the import's books, sheets and columns against Origin's own list (``column_oracle.py``).

Per oracle project the REAL parse (``parse_opju`` / ``parse_opj``) is compared column by column.
Origin's sheet 1 of ``Book`` is the import's key ``Book``; sheet N is ``Book@N``. Verdicts:

* ``missing`` -- Origin has the column, the import does not (``missing, empty`` when Origin holds no
  rows in it: nothing to lose; ``missing, data`` when it holds rows);
* ``extra``   -- the import has a column Origin does not list;
* ``designation`` -- both have it, the plot designation differs;
* ``rows``    -- both have it, the used row counts differ;
* ``label``   -- long name, unit or comment differs (``label missing`` when Origin has text and the
  import none);
* ``book not read`` / ``sheet not read`` -- the import lists no such book or sheet at all.

A column present on both sides with every field equal is ``equal``. Prints the table and writes the
per-column rows to ``--rows`` (outside the repo). Corpus text is never committed.

    uv run python tools/plot_corpus/column_judge.py --oracle <dir> [--rows <out.json>]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from multiprocessing import Pool
from pathlib import Path
from typing import Any

import numpy as np

LT_TYPE = {
    1: "Y",
    2: "disregard",
    3: "Y-error",
    4: "X",
    5: "label",
    6: "Z",
    7: "X-error",
    8: "group",
    9: "subject",
}


def corpus_root() -> Path:
    for parent in Path(__file__).resolve().parents:
        if (parent / "test-data" / "origin").is_dir():
            return parent / "test-data" / "origin"
    return Path("test-data/origin")


def sheet_key(book: str, index: int) -> str:
    return book if index == 0 else f"{book}@{index + 1}"


def imported(path: Path) -> dict[str, dict[str, dict[str, Any]]]:
    """``{key: {column: {rows, designation, long_name, unit, comment}}}`` of the real parse."""
    if path.suffix.lower() == ".opju":
        from quantized.io.origin_project.opju import parse_opju as parse
    else:
        from quantized.io.origin_project.opj import parse_opj as parse
    r = parse(path)
    out: dict[str, dict[str, dict[str, Any]]] = {}
    for group in (r.books, r.text_books, r.report_books):
        for key, cols in group.items():
            for name, values in cols:
                head = [
                    float(f"{float(v):.9g}") if isinstance(v, int | float | np.floating) else None
                    for v in list(values)[:3]
                ]
                out.setdefault(key, {})[name] = {
                    "rows": len(values),
                    "head": head,
                    "report": group is r.report_books and key not in r.books,
                }
    for key, kinds in r.losses.items():  # the columns the import SAYS it lost, per sheet key
        for dataset in kinds.get("undecoded", []):  # (other kinds keep the column: a caveat)
            col = dataset.rpartition("_")[2].partition("@")[0]
            if col not in out.get(key, {}):
                out.setdefault(key, {})[col] = {"rows": 0, "head": [], "said": True}
    for key, meta in r.books_meta.items():
        for name, cm in meta.columns.items():
            if name in out.get(key, {}):
                out[key][name].update(
                    designation=cm.designation,
                    long_name=cm.long_name,
                    unit=cm.unit,
                    comment=cm.comment,
                )
    return out


def match_sheets(
    sheets: list[dict[str, Any]],
    keys: dict[str, dict[str, dict[str, Any]]],
    book_name: str = "",
) -> dict[int, str]:
    """Pair each Origin sheet with the import key holding it. The import's ``Book@N`` suffix is the
    dataset's own serial, not the sheet's position (a deleted or moved sheet shifts it), so sheets
    are matched by what they hold: shared column names, then equal row counts, best pair first."""
    scored = []
    for i, sheet in enumerate(sheets):
        for key, mine in keys.items():
            common = [c for c in sheet["columns"] if c["name"] in mine]
            same = sum(1 for c in common if mine[c["name"]]["rows"] == c["rows"])
            held = sum(
                1
                for c in common
                for a, b in zip(
                    c.get("head") or [], mine[c["name"]].get("head") or [], strict=False
                )
                if a is not None and a == b
            )
            if common:  # what a sheet HOLDS outweighs its names and row counts
                place = 2 if key == sheet_key(book_name, i) else 0  # ties: the same position
                scored.append((len(common) + same + 4 * held + place, -i, key, i))
    pairs: dict[int, str] = {}
    for _score, _neg, key, i in sorted(scored, reverse=True):
        if i not in pairs and key not in pairs.values():
            pairs[i] = key
    return pairs


def judge_project(args: tuple[str, str, dict[str, Any]]) -> tuple[str, list[list[Any]], str]:
    rel, src, oracle = args
    rows: list[list[Any]] = []
    try:
        got = imported(Path(src))
    except Exception as exc:  # noqa: BLE001 - an unreadable project is one row, not a crash
        return rel, [], f"import failed: {type(exc).__name__}"
    for book in oracle["books"]:
        name = book["book"]
        # Origin compares names without case: a book renamed only in case keeps its datasets' old
        # spelling (window ``CuSCH3vac`` owns the datasets of ``Cusch3vac``)
        folded = name.casefold()
        keys = {
            k: v
            for k, v in got.items()
            if k.casefold() in (folded, *(f"{folded}@{n}" for n in range(1, 400)))
        }
        pairs = match_sheets(book["sheets"], keys, name)
        for i, sheet in enumerate(book["sheets"]):
            key = pairs.get(i)
            label = sheet_key(name, i)
            if key is None:
                nonempty = sum(1 for c in sheet["columns"] if c["rows"] > 0)
                if nonempty:
                    rows.append([rel, label, "", "sheet not read", f"{nonempty} columns with rows"])
                continue
            mine = keys[key]
            report = " (report sheet)" if any(c.get("report") for c in mine.values()) else ""
            for col in sheet["columns"]:
                have = mine.get(col["name"])
                if have is None or have.get("said"):
                    kind = "missing, data" if col["rows"] > 0 else "missing, empty"
                    kind += ", said" if have else ", SILENT"  # does the import name the loss?
                    kind += report
                    rows.append([rel, label, col["name"], kind, col["long_name"]])
                    continue
                want_type = LT_TYPE.get(col["type"], str(col["type"]))
                if have.get("designation") and have["designation"] != want_type:
                    detail = f"{have['designation']}!={want_type}"
                    rows.append([rel, label, col["name"], "designation", detail])
                if have["rows"] != col["rows"]:
                    rows.append(
                        [rel, label, col["name"], "rows" + report, f"{have['rows']}!={col['rows']}"]
                    )
                for field in ("long_name", "unit", "comment"):
                    want = str(col[field]).replace("\r\n", "\n")
                    mine_text = have.get(field)
                    if mine_text is None:
                        continue  # the import carries no labels for this sheet at all
                    if want and not mine_text:
                        rows.append(
                            [rel, label, col["name"], "label missing" + report, f"{field}:{want!r}"]
                        )
                    elif want != mine_text:
                        rows.append(
                            [
                                rel,
                                label,
                                col["name"],
                                "label different" + report,
                                f"{field}:{want!r}!={mine_text!r}",
                            ]
                        )
            names = {c["name"] for c in sheet["columns"]}
            for cname in mine:
                if cname not in names and not mine[cname].get("said"):
                    rows.append([rel, label, cname, "extra", ""])
        for key in keys:
            if key not in pairs.values():
                rows.append([rel, key, "", "extra sheet", f"{len(keys[key])} columns"])
    return rel, rows, "ok"


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument(
        "--oracle", type=Path, required=True, nargs="+", help="oracle dirs; a later one wins"
    )
    ap.add_argument("--corpus", type=Path, default=corpus_root())
    ap.add_argument("--rows", type=Path)
    ap.add_argument("--only", default="")
    args = ap.parse_args(argv)
    index: dict[str, Path] = {}
    for folder in args.oracle:
        for rel, key in json.loads((folder / "index.json").read_text("utf-8")).items():
            path = folder / f"{key}.json"
            if rel in index and json.loads(path.read_text("utf-8")).get("status") != "ok":
                continue  # a later run that failed or timed out does not replace a good one
            index[rel] = path
    jobs = []
    status: Counter[str] = Counter()
    for rel, path in sorted(index.items()):
        if args.only not in rel:
            continue
        data = json.loads(path.read_text("utf-8"))
        status["oracle " + str(data.get("status"))] += 1
        if data.get("status") == "ok":
            jobs.append((rel, str(args.corpus / rel), data))
    table: Counter[str] = Counter()
    files: dict[str, Counter[str]] = {}
    all_rows: list[list[Any]] = []
    with Pool(4) as pool:
        for rel, rows, st in pool.imap_unordered(judge_project, jobs, chunksize=2):
            status["import " + st.split(":")[0]] += 1
            for r in rows:
                table[r[3]] += 1
                files.setdefault(r[3], Counter())[rel] += 1
            all_rows += rows
    for k, v in sorted(status.items()):
        print(f"{v:7d}  {k}")
    print("-- verdicts over every column of every project Origin listed")
    for k, v in sorted(table.items(), key=lambda kv: -kv[1]):
        print(f"{v:7d}  {k:18s} in {len(files[k])} projects")
    if args.rows:
        args.rows.write_text(json.dumps(all_rows, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
