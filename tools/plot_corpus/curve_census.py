"""Hold the app to Origin, curve by curve, over the whole local corpus (step 2 of the curve census).

``curve_census_oracle.py`` wrote what Origin draws. ``dump`` writes every project's import with each
cell replaced by a number naming its book, column and row; ``app`` opens every page of them through
the real store (``frontend/src/test/plotCorpus/curveCensus.harness.test.ts``) and writes what the
screen and the export request draw; ``judge`` matches the two and counts each curve Origin shows as
drawn, said to be missing, missing in silence, drawn from other columns, or hidden under a panel::

    uv run --no-sync python tools/plot_corpus/curve_census.py dump|app|judge --com DIR --out DIR

The folders hold file and book names, so they stay outside the repository.
"""

from __future__ import annotations

import argparse
import collections
import json
import math
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from curve_census_oracle import key_of  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

FRONTEND = HERE.parents[1] / "frontend"
HARNESS = "src/test/plotCorpus/curveCensus.harness.test.ts"
FEW_ROWS = 900  # enough for masks; a page with a plot range keeps the rows it needs
BOOK, COLUMN = 10**10, 10**6  # a stamp is book * BOOK + column * COLUMN + row
ERROR_TYPES = {231, 233}  # Origin's Y and X error-bar plot types
DATASET = re.compile(r"(.+)_([A-Z]+[0-9]*)(?:@\d+)?$")
EMBEDDED = re.compile(r"(sparkline|Residual|FitLine|ResIndp)\d*$")
MARKS = (205, 206, 207, 208, 216, 218)  # floating columns and vectors, drawn as marks of the layer
HISTOGRAM = 219  # drawn from the bins sheet Origin keeps, as columns
PIE = 225
FUNCTION = re.compile(r"F\d+$")  # y = f(x), computed by Origin: no column
FUNCTIONS = 10**14  # the stamps of function plots: FUNCTIONS + number * COLUMN + row
XY_TYPES = {200, 201, 202, 203, 204, *ERROR_TYPES}
RANGE = re.compile(r"(\w+)=\[([^\]]*)\]([^;]*)!([^;]*);")


def stamped(book: dict[str, Any], index: int, rows: int) -> dict[str, Any]:
    """``book`` cut to a few rows; a finite cell is ``(index + 1) * BOOK + column * COLUMN + row``.

    The first ``rows`` rows, then two rows of every column that has no number in them.
    """

    def finite(value: Any) -> bool:
        return isinstance(value, (int, float)) and math.isfinite(value)

    def cell(value: Any, column: int, row: int) -> Any:
        return (index + 1) * BOOK + column * COLUMN + row if finite(value) else None

    cells = [[t, *row] for t, row in zip(book["time"], book["values"], strict=False)]
    kept = cells[:rows]
    at = list(range(len(kept)))  # each kept row's place on the sheet
    waiting = {c for c in range(len(cells[0]) if cells else 0)}
    waiting -= {c for row in kept for c, v in enumerate(row) if finite(v)}
    seen: collections.Counter[int] = collections.Counter()
    for place, row in enumerate(cells[rows:], rows):
        if not waiting or len(kept) >= rows + 90:
            break
        new = [c for c in waiting if finite(row[c])]
        if new:
            kept.append(row)
            at.append(place)
            seen.update(new)
            waiting -= {c for c in new if seen[c] > 1}
    time = [cell(row[0], 0, r) for r, row in enumerate(kept)]
    values = [[cell(v, c + 1, r) for c, v in enumerate(row[1:])] for r, row in enumerate(kept)]
    meta = dict(book["metadata"])
    # the app holds a mask only while its cell still has the recorded value: the stamp, here
    letters, masks = meta.get("origin_column_names") or [], meta.get("origin_masked_cells") or {}
    meta["origin_masked_cells"] = {
        name: [
            values[r][letters.index(name)]
            if place < len(cells_of)
            and finite(v := cells_of[place])
            and v == kept[r][letters.index(name) + 1]
            else ""
            for r, place in enumerate(at)
        ]
        for name, cells_of in masks.items()
        if name in letters
    }
    return {
        "time": time,
        "values": values,
        **{k: book[k] for k in ("labels", "units")},
        "metadata": meta,
    }


def twins(book: dict[str, Any]) -> dict[str, str]:
    """Column letter -> the first column of ``book`` holding the very same numbers. Both halves of a
    symmetric error bar are often stored twice, and so is an X column; the app keeps one."""
    first: dict[str, str] = {}
    out: dict[str, str] = {}
    letters = book["metadata"].get("origin_column_names") or []
    columns = [(n, [row[c] for row in book["values"]]) for c, n in enumerate(letters)]
    for name, values in [(book["metadata"].get("x_column_name"), book["time"]), *columns]:
        cells = json.dumps(values, default=str)
        if first.setdefault(cells, name) != name:
            out[name] = first[cells]
    return out


def _dump_one(job: tuple[int, str, str, str]) -> str:
    from quantized.routes._originimport import origin_import_payload

    i, root, rel, out = job
    target = Path(out) / f"{i:04d}-{key_of(rel)}.json"
    try:
        payload = origin_import_payload(Path(root) / rel, full_books=True)
    except Exception as exc:  # noqa: BLE001 - a refused project is counted, not fatal
        return f"{rel}: {type(exc).__name__}"
    figures = payload.get("figures") or []
    if not figures:
        return f"{rel}: no graph"
    for f in figures:  # a worksheet filter reads real values, which the stamps are not
        for c in f.get("curves") or []:
            c.pop("rowFilter", None)
            if fn := c.get("function"):
                base = FUNCTIONS + int(c["y"][1:]) * COLUMN
                fn["y"] = [None if v is None else base + n for n, v in enumerate(fn["y"])]
    books = payload.get("books") or [payload]
    need: dict[str, int] = {}  # book -> the last row a plot range of the project reaches
    for f in figures:
        end = int(f["row_range"]["to"]) + 2 if f.get("row_range") else 0
        for c in f.get("curves") or []:
            last = max(end, int((c.get("rows") or {}).get("to", 0)) + 2)
            need[c.get("book", "")] = max(last, need.get(c.get("book", ""), 0))

    def rows(book: dict[str, Any]) -> int:
        return max(FEW_ROWS, need.get(str(book["metadata"].get("origin_book") or ""), 0))

    dump = {
        "path": rel,
        "twins": [twins(b) for b in books],
        "figures": figures,
        "books": [stamped(b, n, rows(b)) for n, b in enumerate(books)],
    }
    target.write_text(json.dumps(dump, default=str), encoding="utf-8")
    return ""


def dump(com: Path, out: Path, workers: int) -> None:
    index = json.loads((com / "index.json").read_text(encoding="utf-8"))
    root = str(find_corpus())
    jobs = [(i, root, rel, str(out)) for i, rel in enumerate(sorted(index.values()))]
    with ProcessPoolExecutor(workers) as pool:
        notes = [n for n in pool.map(_dump_one, jobs, chunksize=4) if n]
    (out / "undumped.txt").write_text("\n".join(notes), encoding="utf-8")
    print(len(jobs) - len(notes), "projects dumped,", len(notes), "without a graph or refused")


def app(out: Path, workers: int) -> int:
    npx = shutil.which("npx")
    assert npx, "needs node"
    runs = []
    for n in range(workers):
        env = {
            **os.environ,
            "QZ_CURVE_CENSUS": str(out.resolve()),
            "QZ_CURVE_CENSUS_SHARD": f"{n}/{workers}",
        }
        log = (out / f"app{n}.log").open("w", encoding="utf-8")
        cmd = [npx, "vitest", "run", "--maxWorkers=1", HARNESS]
        runs.append(subprocess.Popen(cmd, cwd=FRONTEND, env=env, stdout=log, stderr=log))
    return max(r.wait() for r in runs)


def read_com(path: Path) -> dict[str, dict[int, dict[str, Any]]]:
    """page -> layer (1-based) -> {shown, lims, plots} of one project."""
    pages: dict[str, dict[int, dict[str, Any]]] = {}
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        f = line.split("\t")
        if f[0] == "@L":
            layer = {"shown": f[3] != "0", "lims": [_num(v) for v in f[4:8]], "plots": []}
            pages.setdefault(f[1], {})[int(f[2]) + 1] = layer
        elif f[0] == "@P":
            plot = {
                "plot": int(f[3]) + 1,
                "type": int(f[4]),
                "shown": f[5] != "0",
                "data": f[6],
                "points": int(f[7]),
                "inside": int(f[8]),
                "roles": {m[1]: (m[2], m[3], m[4].strip("\"'")) for m in RANGE.finditer(f[13])},
            }
            own = DATASET.match(f[6])
            if own and (not plot["roles"].get("Y") or plot["type"] in ERROR_TYPES):
                # no range from Origin, or a bar's own column: the dataset name tells the column
                sheet = plot["roles"].get("Y", ("", "", ""))[1] if "@" not in f[6] else ""
                plot["roles"]["Y"] = (own[1], sheet, own[2])
            if plot["type"] == 200 and FUNCTION.match(f[6]):
                plot["roles"]["Y"] = ("function", "", f[6])
            pages[f[1]][int(f[2]) + 1]["plots"].append(plot)
    return pages


def _num(text: str) -> float | None:
    try:
        return float(text)
    except ValueError:
        return None


Column = tuple[str, str, str] | None


class Books:
    """The imported books: a stamp to its (book, sheet, column letter)."""

    def __init__(self, books: list[dict[str, Any]]) -> None:
        self.books = books

    def column(self, stamp: float | None) -> tuple[str, str, str] | None:
        if stamp is None or stamp < BOOK:
            return None
        if stamp >= FUNCTIONS:
            return "function", "", f"F{int((stamp - FUNCTIONS) // COLUMN)}"
        if stamp >= (len(self.books) + 1) * BOOK:
            return None  # no stamp: a value the app moved to another scale
        book = self.books[int(stamp // BOOK) - 1]
        n = int(stamp % BOOK // COLUMN)
        cols = book.get("cols") or []
        letter = book.get("x") if n == 0 else (cols[n - 1] if n <= len(cols) else None)
        name = str(book.get("book") or "").split("@")[0]
        return name, str(book.get("sheet") or ""), str(letter)


def same(a: Column, b: Column) -> bool:
    """One column? A book the import gave no sheet name is held on book and letter alone."""
    if a is None or b is None:
        return False
    first = a[2].split(":")[0]  # Origin writes "B" or, for a virtual matrix, "B:D"
    if a[0].casefold() != b[0].casefold() or first != b[2]:
        return False
    return not a[1] or not b[1] or a[1] == b[1]


def equal(a: Column, b: Column, books: Books) -> bool:
    """``same``, or two columns of one sheet that hold the very same numbers. Only for an X or an
    error column: a Y curve drawn from a copy would hide that its twin is missing."""
    if same(a, b):
        return True
    if a is None or b is None:
        return False
    for book in books.books:
        name, sheet = str(book.get("book") or "").split("@")[0], str(book.get("sheet") or "")
        first = [book["twins"].get(c[2], c[2]) for c in (a, b)]
        if first[0] == first[1] and same((*a[:2], ""), (name, sheet, "")):
            if same((*b[:2], ""), (name, sheet, "")):
                return True
    return False


def covered(page: dict[str, Any], opened: dict[str, Any]) -> set[int]:
    """Panels hidden under a later panel that stands on the same frame."""
    layers = {entry["id"]: entry for entry in page["layers"]}
    of = [[layers[i] for i in p.get("layers") or [] if i in layers] for p in opened["panels"]]
    hidden = set()
    for i, below in enumerate(of):
        if opened["panels"][i].get("clear"):  # the later panel draws with no face of its own
            continue
        above = {entry["layer"] for later in of[i + 1 :] for entry in later}
        if below and all(above & set(entry["over"]) for entry in below):
            hidden.add(i)
    return hidden


def own_view(plot: dict[str, Any], kind: str, entry: dict[str, Any], bound: bool) -> str:
    """The view that draws this plot when it is no XY curve ('' = none does)."""
    if kind == "stat" and bound:
        return "drawn (stat view)"
    if plot["type"] == PIE and "pie" in entry["special"]:
        return "drawn (pie window)"
    if plot["type"] in MARKS and "data_marks" in entry["special"]:
        return "drawn (marks)"
    if plot["type"] == HISTOGRAM and any(c.get("plotType") == "column" for c in entry["curves"]):
        return "drawn (bars of its bins)"
    if kind == "map" and "map" in entry["special"] and plot["type"] not in XY_TYPES:
        return "drawn (map)"
    return ""


def told(number: int, page: dict[str, Any], opened: dict[str, Any]) -> str:
    """Where the app says that layer ``number`` is not drawn ('' = nowhere)."""
    ids = {e["id"] for e in page["layers"] if e["layer"] == number}
    if any(p.get("note") and ids & set(p.get("layers") or []) for p in opened["panels"]):
        return "note in its frame"
    for text in opened["said"]:
        for names in re.findall(r"[Ll]ayers? (\d+(?:(?:, | and )\d+)*)", text):
            if str(number) in re.findall(r"\d+", names):
                return "notice"
    if any("was not opened" in t or "drawn empty, not guessed" in t for t in opened["said"]):
        return "notice"  # the whole page is refused, with its reason
    if any("off_page" in e["special"] for e in page["layers"] if e["layer"] == number):
        return "off the page in Origin too"
    return ""


def on_x(x: tuple[str, str, str], stamp: float | None, books: Books) -> bool:
    """Is a curve drawn against ``x``? Category places (a text X) carry no stamp or no letter."""
    column = books.column(stamp)
    return column is None or column[2] in ("", "None") or equal(x, column, books)


def with_limits(
    drawn: list[dict[str, Any]], page: dict[str, Any], panels: list[dict[str, Any]], number: int
) -> list[dict[str, Any]]:
    """``drawn`` with ``ok``: False = the panel of layer ``number`` has other limits than Origin."""
    entry = next((e for e in page["layers"] if e["layer"] == number), None)
    if not entry:
        return drawn
    pair = "second_y_pair"
    halves = [e for e in page["layers"] if pair in entry["special"] and pair in e["special"]]
    wants = [[sorted(e["lims"][:2]), sorted(e["lims"][2:4])] for e in halves or [entry]]

    def near(got: Any, lims: list[float]) -> bool:
        if not isinstance(got, list) or None in got or None in lims:
            return True  # an automatic range is another question
        span = max(abs(lims[1] - lims[0]), 1e-300)
        return all(abs(a - b) < 1e-3 * span for a, b in zip(sorted(got), lims, strict=True))

    out = []
    for d in drawn:
        own = not panels or "layers" not in panels[d["panel"]]
        own = own or entry["id"] in (panels[d["panel"]].get("layers") or [])
        if own:  # a hosted or top-X curve is drawn on another axis by an exact map (``mapped``)
            ok = bool(d.get("mapped")) or any(
                near(d["xLim"], x) and (bool(d.get("err")) or near(d["yLim"], y)) for x, y in wants
            )  # a layer with a second Y axis is two halves; a bar stands on its curve's axis
            out.append({**d, "ok": ok})
    return out


def judge_plot(plot: dict[str, Any], drawn: list[dict[str, Any]], books: Books) -> str:
    """'drawn', 'other x', or 'absent' for one Origin plot among the ``drawn`` curves."""
    y, x = plot["roles"].get("Y"), plot["roles"].get("X")
    bar = plot["type"] in ERROR_TYPES
    drawn = [d for d in drawn if bool(d.get("err")) == bar] or drawn
    cols = [(d, books.column(d["cy"])) for d in drawn]
    hits = [d for d, c in cols if (equal(y, c, books) if bar else same(y, c))]
    if not hits:
        return "absent"
    if x is not None:
        hits = [d for d in hits if on_x(x, d["cx"], books)]
    if not hits:
        return "other x"
    return "drawn" if any(d.get("ok", True) for d in hits) else "other limits"


def judge_page(
    layers: dict[int, dict[str, Any]], page: dict[str, Any] | None, books: Books
) -> list[dict[str, Any]]:
    """One row per curve Origin draws on the page: its verdict on screen and in the export."""
    rows = []
    opened = page["opened"][str(page["first"])] if page else None
    for number, layer in sorted(layers.items()):
        if not layer["shown"]:
            continue
        for plot in layer["plots"]:
            if not plot["shown"] or not plot["points"]:
                continue
            row = {"layer": number, **{k: plot[k] for k in ("plot", "type", "data", "inside")}}
            row["error"] = plot["type"] in ERROR_TYPES
            rows.append(row)
            if page is None or opened is None:
                row.update(screen="page not imported", export="page not imported", why="")
                continue
            entry = next((e for e in page["layers"] if e["layer"] == number), None)
            for d in (*opened["drawn"], *(opened.get("export") or {}).get("drawn", [])):
                if (d["cx"] or 0) >= (len(books.books) + 1) * BOOK:  # an X on the top axis
                    d["mapped"] = True
            y = plot["roles"].get("Y")
            notes = (entry or {}).get("left", [])
            left = [o for o in notes if y and o.get("y") == y[2]]
            left = left or [o for o in notes if not o.get("y") or y is None]
            row["why"] = left[0]["reason"] if left else told(number, page, opened)
            row["function"] = plot["type"] == 200 and FUNCTION.match(plot["data"]) is not None
            row["special"] = entry["special"] if entry else ["layer not imported"]
            row["kind"], row["said"] = opened["kind"], opened["said"]
            row["bound"] = bool(entry and y and any(c["y"] == y[2] for c in entry["curves"]))
            view = own_view(plot, opened["kind"], entry, row["bound"]) if entry else ""
            if view:
                row.update(screen=view, export=view)
                continue
            under_later = covered(page, opened)
            all_drawn = with_limits(opened["drawn"], page, opened["panels"], number)
            seen = [d for d in all_drawn if d["n"] and d["panel"] not in under_later]
            row["screen"] = judge_plot(plot, seen, books)
            if row["screen"] == "absent" and len(seen) < len(all_drawn):
                under = judge_plot(plot, [d for d in all_drawn if d["n"]], books)
                row["screen"] = "covered" if under != "absent" else "absent"
            file = opened.get("export") or {"drawn": [], "refused": "not asked"}
            sent = opened["panels"] if len(file.get("rects") or []) == len(opened["panels"]) else []
            row["export"] = (
                "refused"
                if file.get("refused")
                else judge_plot(
                    plot,
                    [d for d in with_limits(file["drawn"], page, sent, number) if d["n"]],
                    books,
                )
            )
            if row["screen"] == "covered" and row["export"] == "drawn":
                row["export"] = "covered"
    return rows


def judge(com: Path, out: Path) -> None:
    index = json.loads((com / "index.json").read_text(encoding="utf-8"))
    apps = {p.stem.split("-")[1]: p for p in (out / "app").glob("*.json")}
    rows = []
    for key, rel in index.items():
        source = com / f"{key}.txt"
        if not source.exists():
            continue
        dump = json.loads(apps[key].read_text(encoding="utf-8")) if key in apps else None
        source_books = dump["books"] if dump else []
        for b, same_as in zip(source_books, dump["twins"] if dump else [], strict=True):
            b["twins"] = same_as
        books = Books(source_books)
        pages = {p["name"]: p for p in dump["pages"]} if dump else {}
        for name, layers in read_com(source).items():
            found = judge_page(layers, pages.get(name), books)
            rows += [{"file": rel, "page": name, **r} for r in found]
    (out / "rows.json").write_text(json.dumps(rows, indent=0), encoding="utf-8")
    report(rows)


def report(rows: list[dict[str, Any]]) -> None:
    for title, part in (
        ("curves", [r for r in rows if not r["error"]]),
        ("error bars", [r for r in rows if r["error"]]),
    ):
        print(f"== {title}: {len(part)} on {len({(r['file'], r['page']) for r in part})} graphs")
        for where in ("screen", "export"):
            count: collections.Counter[str] = collections.Counter()
            graphs = collections.defaultdict(set)
            for r in part:
                verdict = r[where]
                if verdict == "page not imported" and EMBEDDED.match(r["page"]):
                    verdict = "graph embedded in a sheet, not a graph window"
                if verdict == "absent":
                    kind = "function" if r["function"] else ",".join(r["special"]) or "plain"
                    verdict = f"absent, {r['why'] or 'SILENT'} ({kind}"
                    verdict += f", {r['kind']})"
                count[verdict] += 1
                graphs[verdict].add((r["file"], r["page"]))
            print(f"-- {where}")
            for verdict, n in count.most_common():
                print(f"   {n:6d} curves {len(graphs[verdict]):5d} graphs  {verdict}")


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("step", choices=("dump", "app", "judge"))
    ap.add_argument("--com", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--workers", type=int, default=3)
    args = ap.parse_args()
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    args.out.mkdir(parents=True, exist_ok=True)
    if args.step == "dump":
        dump(args.com, args.out, args.workers)
    elif args.step == "app":
        return app(args.out, args.workers)
    else:
        judge(args.com, args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
