"""Build controlled variant specimens: a base graph plus variants that each change ONE property.

Wave 35 (``origin-specimens35`` lane). Three decoder lanes diff the saved bytes of
these projects, so every family starts every variant from the same data and
records Origin's OWN read-back of the property it changed. For each variant::

    <out>/<family>/<variant>/specimen.opju   app.Save
    <out>/<family>/<variant>/specimen.png    expGraph
    <out>/<family>/<variant>/oracle.json     LabTalk sent, read-back, plot types, status
    <out>/<family>/<variant>/tree_*.txt      the layer / plot-0 format tree
    <out>/<family>/manifest.json             written as each family finishes

A variant Origin will not set is recorded (``failed``/``timeout``/``not_exercised``),
never faked and never skipped silently. Process safety is ``origin_session``'s
(``Origin.Application`` only, refuses to start beside another Origin, kills the
exact PID it recorded). ``--out`` inside the repo or ``../test-data`` is refused.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/variant_specimens.py --out C:/Users/patri/origin_specimens_w35
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from origin_session import OriginSession  # noqa: E402
from variant_build import build_variant  # noqa: E402
from variant_recipes import FAMILIES_A  # noqa: E402
from variant_recipes_bar_label_looks import FAMILIES_N  # noqa: E402
from variant_recipes_box import FAMILIES_D  # noqa: E402
from variant_recipes_box_alpha import FAMILIES_K  # noqa: E402
from variant_recipes_box_cap import FAMILIES_CAP  # noqa: E402
from variant_recipes_box_cap2 import FAMILIES_CAP2  # noqa: E402
from variant_recipes_box_colours import FAMILIES_H  # noqa: E402
from variant_recipes_box_connect import FAMILIES_M  # noqa: E402
from variant_recipes_box_extreme import FAMILIES_J  # noqa: E402
from variant_recipes_box_gap import FAMILIES_GAP  # noqa: E402
from variant_recipes_box_mean import FAMILIES_L  # noqa: E402
from variant_recipes_box_outliers import FAMILIES_G  # noqa: E402
from variant_recipes_box_subsize import FAMILIES_SUBSIZE  # noqa: E402
from variant_recipes_hist import FAMILIES_C  # noqa: E402
from variant_recipes_looks import FAMILIES_F  # noqa: E402
from variant_recipes_o4 import FAMILIES_O4  # noqa: E402
from variant_recipes_o35 import FAMILIES_O35  # noqa: E402
from variant_recipes_pareto_text import FAMILIES_I  # noqa: E402
from variant_recipes_stat import FAMILIES_B  # noqa: E402
from variant_recipes_strips import FAMILIES_E  # noqa: E402
from variant_recipes_symbol_fill import FAMILIES_SYMBOL_FILL  # noqa: E402
from variant_types import Family  # noqa: E402

ALL_FAMILIES: tuple[Family, ...] = (
    FAMILIES_A
    + FAMILIES_B
    + FAMILIES_C
    + FAMILIES_D
    + FAMILIES_E
    + FAMILIES_F
    + FAMILIES_G
    + FAMILIES_H
    + FAMILIES_I
    + FAMILIES_J
    + FAMILIES_K
    + FAMILIES_L
    + FAMILIES_M
    + FAMILIES_N
    + FAMILIES_O4
    + FAMILIES_O35
    + FAMILIES_CAP
    + FAMILIES_CAP2
    + FAMILIES_GAP
    + FAMILIES_SUBSIZE
    + FAMILIES_SYMBOL_FILL
)
DEFAULT_TIMEOUT = 90.0
TOOLS_C = ("qz_oracle.c", "qz_tree.c", "qz_hist.c", "qz_box.c")


def refuse_out(out: Path) -> None:
    """Exit unless ``out`` is outside this repo and the private ``test-data`` corpus."""
    out = out.resolve()
    repo = HERE.parents[1]
    forbidden = [repo] + [p / "test-data" for p in repo.parents if (p / "test-data").exists()]
    for bad in forbidden:
        if out == bad or bad in out.parents:
            raise SystemExit(f"refusing --out {out}: inside {bad}")


def start(out: Path) -> OriginSession:
    session = OriginSession(out / "origin.pid").start()
    for name in TOOLS_C:
        if not session.load_oc(HERE / name, out / "_oc"):
            session.close()
            raise RuntimeError(f"{name} failed to compile")
    return session


def run_family(
    fam: Family,
    out: Path,
    timeout: float,
    session: OriginSession | None,
    only: frozenset[str] = frozenset(),
) -> OriginSession | None:
    """Build the family. ``only`` names the variants to (re)build; the control (the first
    variant) is then built into ``_control`` instead, so an earlier specimen is never rewritten."""
    manifest: dict[str, Any] = {"family": fam.name, "note": fam.note, "variants": {}}
    base_tree: dict[str, dict[str, str]] = {}
    for var in fam.variants:
        if only and var.name not in only and var is not fam.variants[0]:
            continue
        dest = out / fam.name / (var.name if not only or var.name in only else "_control")
        t0 = time.monotonic()
        try:
            if session is None and not var.not_exercised:
                session = start(out)
            with session.deadline(timeout) if session else _null():
                row = build_variant(session, fam, var, dest, base_tree)  # type: ignore[arg-type]
        except Exception as exc:  # noqa: BLE001 - record and continue
            timed_out = bool(session and session.timed_out)
            if session is not None:
                session.close()
            session = None
            row = {
                "family": fam.name,
                "variant": var.name,
                "note": var.note,
                "status": "timeout" if timed_out else "failed",
                "reason": repr(exc)[:300],
            }
        row["seconds"] = round(time.monotonic() - t0, 2)
        dest.mkdir(parents=True, exist_ok=True)
        (dest / "oracle.json").write_text(
            json.dumps(row, indent=1, ensure_ascii=False, default=str), encoding="utf-8"
        )
        manifest["variants"][var.name] = {
            k: row.get(k)
            for k in (
                "status",
                "reason",
                "plot_types",
                "readback",
                "asked",
                "readback_matches_ask",
                "png_differs_from_control",
                "seconds",
            )
        }
        (out / fam.name / ("manifest_partial.json" if only else "manifest.json")).write_text(
            json.dumps(manifest, indent=1, default=str), encoding="utf-8"
        )
        print(
            f"{fam.name}/{var.name}: {row['status']} {row.get('plot_types', '')} "
            f"{row.get('reason', '')}",
            flush=True,
        )
    return session


class _null:
    def __enter__(self) -> None:
        return None

    def __exit__(self, *exc: object) -> None:
        return None


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--family", action="append", choices=[f.name for f in ALL_FAMILIES])
    ap.add_argument("--variant", action="append", help="build only this variant (repeatable)")
    ap.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    session: OriginSession | None = None
    try:
        for fam in ALL_FAMILIES:
            if args.family and fam.name not in args.family:
                continue
            session = run_family(
                fam, args.out, args.timeout, session, frozenset(args.variant or ())
            )
    finally:
        if session is not None:
            session.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
