"""Read where a box / violin page takes its tick labels, groups and box spacing FROM ORIGIN.

Wave 45 (``stat-page-text``). Per graph page of one corpus ``.opju`` it records, from Origin's own
format trees (``qz_tree.c``) and LabTalk:

* the category axis' tick-label settings (``Axes/X/Labels/BottomLabels``: ``Prefix``,
  ``ColumnLabelType``, ``LevelCount``, ``Table``; ``Axes/X/Labels/All/Type``),
* the plot group's sub-grouping and spacing (``Groups/All/Subgrouping``, ``Groups/All/Spacing``),
* the layer's x range, the plot count, and each plotted column's label rows
  (long name, units, comments) from the worksheet,
* with ``--gaps``: the same page again after the box spacing is changed in a COPY, so the effect of
  ``SubgroupGap`` / ``Gap`` on the x range is read, not guessed.

Safety (``origin_session``'s, plus): a COPY of the project is loaded from the output folder; nothing
is saved; the corpus file is never opened for writing; the instance is killed by its exact PID.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/stat_label_oracle.py --src <project.opju> --out <folder> \
        [--pages A,B] [--gaps]
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from origin_session import OriginSession  # noqa: E402
from variant_build import dump_tree  # noqa: E402

LAYER = "Page/Layers/All"
LABELS = f"/{LAYER}/Axes/X/Labels/BottomLabels"
GROUPS = f"/{LAYER}/Groups/All"
KEYS = {
    "labels_type": f"/{LAYER}/Axes/X/Labels/All/Type",
    "prefix": f"{LABELS}/Prefix",
    "suffix": f"{LABELS}/Suffix",
    "column_label_type": f"{LABELS}/ColumnLabelType",
    "level_count": f"{LABELS}/LevelCount",
    "table": f"{LABELS}/Table",
    "hide_row": f"{LABELS}/Levels/All/HideRow",
    "subgroup_size": f"{GROUPS}/Subgrouping/SubgroupSize",
    "subgroup_col_label": f"{GROUPS}/Subgrouping/SubgroupColLabel",
    "subgroup_gap": f"{GROUPS}/Spacing/SubgroupGap",
    "gap": f"{GROUPS}/Spacing/Gap",
    "width": f"{GROUPS}/Spacing/Width",
}


def read_tree_keys(tree: dict[str, str]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, path in KEYS.items():
        raw = tree.get(path)
        out[key] = None if raw is None else raw.split("|")[0]
    return out


def read_page(s: Any, page: str, tmp: Path, tag: str) -> dict[str, Any]:
    s.lt(f"win -a {page}; page.active = 1;")
    n_plots = int(s.ltn(f'qz_nplots("{page}", 0)') or 0)
    rec: dict[str, Any] = {
        "n_plots": n_plots,
        "x_from": s.ltn("layer.x.from"),
        "x_to": s.ltn("layer.x.to"),
        "x_inc": s.ltn("layer.x.inc"),
        # LabTalk's own view of the bottom labels: present even where the tree has no node
        "lt_label_type": s.ltn("layer.x.label.type"),
        "lt_col_label": s.ltn("layer.x.label.colLabel"),
    }
    layer = dump_tree(s, page, "-1", tmp / f"{tag}_layer.txt")
    plot = dump_tree(s, page, "0", tmp / f"{tag}_plot.txt") if n_plots else {}
    rec["layer"] = read_tree_keys(layer)
    rec["group"] = read_tree_keys(plot)
    return rec


def read_columns(s: Any, book: str, n_cols: int) -> list[dict[str, str]]:
    s.lt(f"win -a {book};")
    return [
        {
            "name": s.lts(f"wks.col{ci}.name$"),
            "long": s.lts(f"col({ci})[L]$"),
            "units": s.lts(f"col({ci})[U]$"),
            "comment": s.lts(f"col({ci})[C]$"),
        }
        for ci in range(1, n_cols + 1)
    ]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--src", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--pages", default="")
    ap.add_argument("--books", default="", help="page=book pairs, e.g. Graph1BC=Book1BC")
    ap.add_argument("--gaps", action="store_true")
    args = ap.parse_args(argv)
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    tmp = out / "_tmp"
    tmp.mkdir(exist_ok=True)
    books = dict(p.split("=") for p in args.books.split(",") if p)
    only = [p for p in args.pages.split(",") if p]
    result: dict[str, Any] = {}
    with OriginSession(out / "origin.pid") as s:
        s.load_oc(HERE / "qz_tree.c", out / "_oc")
        s.load_oc(HERE / "qz_oracle.c", out / "_oc")
        with s.deadline(900):
            dst = tmp / "copy.opju"
            shutil.copyfile(args.src, dst)
            s.app.NewProject()
            if not s.app.Load(str(dst.resolve())):
                raise SystemExit("Load failed")
            s.lt('string __acc$ = ""; doc -e P { __acc$ = __acc$ + "%H" + "|"; }')
            names = [n for n in str(s.app.LTStr("__acc$")).split("|") if n]
            for page in names:
                if only and page not in only:
                    continue
                result[page] = read_page(s, page, tmp, page)
                if page in books:
                    result[page]["columns"] = read_columns(s, books[page], 16)
                if args.gaps and result[page]["n_plots"]:
                    for node, val in (("Spacing/SubgroupGap", 50), ("Spacing/Gap", 60)):
                        code = s.ltn(
                            f'qz_fmt_set("{page}", 0, 0, "{GROUPS[1:]}/{node}", {float(val)!r}, "")'
                        )
                        rec = read_page(s, page, tmp, f"{page}_{node.replace('/', '_')}")
                        result[page][f"after_{node}={val}"] = {
                            "set_code": code,
                            "x_from": rec["x_from"],
                            "x_to": rec["x_to"],
                        }
        s.app.NewProject()
    (out / "stat_label_oracle.json").write_text(json.dumps(result, indent=1), encoding="utf-8")
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"{len(result)} pages -> {out / 'stat_label_oracle.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
