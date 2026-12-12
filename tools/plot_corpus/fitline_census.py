"""Census of every ``FitLine`` layer Origin lists: what the import opens, and why not (F-990).

Origin's read-back (``fitline_oracle.py``: pages, layers, plots, ``layer.x/y.from / to``) is the
reference. Each layer is judged on the import as stored (the figure pipeline over the file's own
bytes) and on the import as shipped (``origin_figures_and_fidelity``, which also opens the fit pages
the file keeps in an LZ4 attachment, ``opju_packed_fit_pages``), and given ONE state:

* ``stored``: the figure was there before the splice (the anchor was a literal run in the file);
* ``added``: opened by the splice; ``added_partial`` when the page draws fewer plots than Origin
  lists (the others are omitted with a named reason, never drawn wrong);
* a reason code when it still opens nothing: ``not_an_attachment_page`` (no attachment holds a page
  of that name with one layer anchor), ``record_not_decoded`` (the second run has no figure for it:
  its layer record, the axis ranges, did not parse), ``no_curve`` / ``curve_not_drawable:<why>``
  (a figure that draws nothing, or a curve the books cannot draw).

Every drawn layer's axis ranges and plot bindings are compared with Origin's. Structure and counts
only, never values:

    uv run python tools/plot_corpus/fitline_census.py \
        --oracle C:/Users/patri/origin_fitline2/fitline_oracle/fitline.json [--json OUT]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from import_compare import parse_x_dataset  # noqa: E402
from score_import import drop_empty_library_books, read_origin_project_all  # noqa: E402

from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity  # noqa: E402
from quantized.io.origin_project.opju_curve_sheets import (  # noqa: E402
    _book_columns,
    _unbound_reason,
)
from quantized.io.origin_project.opju_figure_pipeline import opju_figures  # noqa: E402
from quantized.io.origin_project.opju_lz4_objects import unpack_objects  # noqa: E402
from quantized.io.origin_project.opju_memo import import_scope  # noqa: E402
from quantized.io.origin_project.opju_packed_fit_pages import packed_fit_pages  # noqa: E402

AXES = ("x_from", "x_to", "y_from", "y_to")


def dataset_key(ds: str) -> tuple[str, str]:
    """``Book1_E@42`` -> ``("book1@42", "E")``: the curve's ``book`` and ``y``."""
    base, _, col = ds.rpartition("_")
    col, _, sheet = col.partition("@")
    return (base + (f"@{sheet}" if sheet else "")).lower(), col


def wanted_bindings(layer: dict[str, Any]) -> list[tuple[tuple[str, str], str | None]]:
    return sorted(
        (dataset_key(p["dataset"]), parse_x_dataset(p.get("x_dataset"))) for p in layer["plots"]
    )


def got_bindings(fig: dict[str, Any]) -> list[tuple[tuple[str, str], str | None]]:
    return sorted(((str(c["book"]).lower(), c["y"]), c.get("x")) for c in fig["curves"])


def close(a: Any, b: Any) -> bool:
    return a is not None and b is not None and abs(a - b) <= 1e-9 * max(1.0, abs(b))


def by_layer(figs: list[dict[str, Any]]) -> dict[tuple[str, int], dict[str, Any]]:
    return {(str(f["name"]), int(f["layer"]) - 1): f for f in figs}


def why_not(
    raw: bytes, name: str, spliced: dict[tuple[str, int], dict[str, Any]], cols: Any
) -> str:
    """The reason a layer the splice could have opened is not opened."""
    if name not in packed_fit_pages(raw):
        return "not_an_attachment_page"
    fig = spliced.get((name, 0))
    if fig is None:
        return "record_not_decoded"
    if not fig["curves"]:
        return "no_curve"
    bad = sorted({r for c in fig["curves"] if (r := _unbound_reason(c, cols))})
    return "curve_not_drawable:" + "+".join(bad) if bad else "refused"


def judge_file(path: Path, row: dict[str, Any], tally: Counter[str], detail: list[str]) -> None:
    raw = path.read_bytes()
    primary, all_books = read_origin_project_all(path, raw=raw)
    books = drop_empty_library_books(all_books)
    with import_scope():
        stored = by_layer(opju_figures(raw, books, primary)[0])
        shipped = by_layer(origin_figures_and_fidelity(raw, ".opju", books, primary=primary)[0])
        spliced = by_layer(opju_figures(unpack_objects(raw), books, primary)[0])
        cols = _book_columns(books)
        for page in row["pages"]:
            for layer in page["layers"]:
                key = (page["name"], layer["index"])
                fig = shipped.get(key)
                if fig is None or not (fig["curves"] or fig.get("curve_sheet_omitted")):
                    state = why_not(raw, page["name"], spliced, cols)
                elif key in stored and stored[key]["curves"]:
                    state = "stored"
                elif not fig["curves"]:
                    state = "stored_empty" if key in stored else "added_empty"
                else:
                    state = "added"
                if fig is not None and fig["curves"]:
                    equal = wanted_bindings(layer) == got_bindings(fig)
                    axes = all(close(fig[a], layer["axes"][a]) for a in AXES)
                    state += "" if equal else "_partial"
                    tally["axes_equal" if axes else "axes_DIFFERENT"] += 1
                    if not axes:
                        detail.append(f"{path.name} {key} axes")
                tally[state] += 1
        listed = {(p["name"], layer["index"]) for p in row["pages"] for layer in p["layers"]}
        extra = [k for k, f in shipped.items() if k[0].startswith("FitLine") and k not in listed]
        tally["not_listed_by_origin_and_drawn"] += sum(1 for k in extra if shipped[k]["curves"])
        tally["not_listed_by_origin_total"] += len(extra)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--oracle", type=Path, required=True)
    ap.add_argument("--json", type=Path, default=None)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    data = json.loads(args.oracle.read_text(encoding="utf-8"))
    root = find_corpus()
    total: Counter[str] = Counter()
    per_file: dict[str, dict[str, int]] = defaultdict(dict)
    detail: list[str] = []
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or not row.get("pages"):
            continue
        tally: Counter[str] = Counter()
        judge_file(root / rel, row, tally, detail)
        per_file[rel] = dict(tally)
        total.update(tally)
        print(f"{rel[-60:]:60s} {dict(tally)}")
    print("TOTAL", dict(sorted(total.items())))
    for line in detail:
        print("DETAIL", line)
    if args.json:
        args.json.write_text(json.dumps({"total": total, "files": per_file}, indent=1), "utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
