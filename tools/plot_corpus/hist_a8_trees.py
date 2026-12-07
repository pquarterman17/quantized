"""Dump the full layer tree, plot-0 tree and Histogram node of chosen corpus histogram layers.

Wave 36, round 4 (``hist-a8-specimen`` lane). Layers whose saved DataHeight node block holds the
unexplained ``04 a8 00`` entry ("carriers") are dumped beside AutoBin-on layers that do not
("non-carriers") and AutoBin-off controls, so ``hist_a8_diff.py`` (no COM) can list every node
that separates them. Output, per layer::

    <out>/hist_a8/<group>__<page>_L<layer>/{layer,plot0,hist}.txt     "path=string|number" lines

Safety is ``origin_session``'s (``Origin.Application`` only, refuses to start beside another
Origin, exact-PID kill, per-file deadline); a COPY of each project is loaded from
``<out>/hist_a8/_tmp``, nothing is saved, ``plottreemapm`` is never called.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/hist_a8_trees.py --out C:/Users/patri/origin_specimens_w35
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from origin_session import OriginSession  # noqa: E402
from variant_hist import dump_hist  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

SOP = "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
FIG = "public/MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju"
#: (corpus-relative file, group, [(page, 0-based layer)])
TARGETS: tuple[tuple[str, str, tuple[tuple[str, int], ...]], ...] = (
    (
        SOP,
        "carrier",
        (("Graph3", 1), ("Graph35", 1), ("Graph36", 1), ("Graph44", 0), ("Graph9", 0)),
    ),
    (
        SOP,
        "noncarrier",
        (("fig_SOPvsHPPC_A123", 1), ("Graph32", 1), ("Graph7", 0)),
    ),
    (SOP, "autobin0", (("Graph37", 0), ("Graph8", 0), ("Graph16", 0))),
    (FIG, "noncarrier", (("Graph62", 0),)),
)
DEADLINE = 150.0


def dump_layer(s: Any, page: str, layer: int, dest: Path, scratch: Path) -> dict[str, int]:
    dest.mkdir(parents=True, exist_ok=True)
    codes: dict[str, int] = {}
    for name, ip in (("layer", -1), ("plot0", 0)):
        fwd = str((dest / f"{name}.txt").resolve()).replace("\\", "/")
        code = s.ltn(f'qz_fmt_file("{page}", {layer}, {ip}, "", "{fwd}")')
        codes[name] = int(code if code is not None else -99)
    lines = dump_hist(s, page, layer, scratch / "h.txt")
    (dest / "hist.txt").write_text(
        "\n".join(f"{k}={v}" for k, v in lines.items()), encoding="utf-8"
    )
    codes["hist_nodes"] = len(lines)
    return codes


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--deadline", type=float, default=DEADLINE)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    root = find_corpus()
    odir = args.out / "hist_a8"
    tmp = odir / "_tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    session: OriginSession | None = None
    try:
        for rel, group, layers in TARGETS:
            src = root / rel
            if not src.exists():
                print(f"missing {rel}")
                continue
            dst = tmp / "copy.opju"
            shutil.copyfile(src, dst)
            session = OriginSession(odir / "origin.pid").start()
            print(f"started Origin PID {session.owned.pid if session.owned else '?'}", flush=True)
            try:
                for name in ("qz_oracle.c", "qz_tree.c", "qz_hist.c"):
                    if not session.load_oc(HERE / name, odir / "_oc"):
                        raise RuntimeError(f"{name} failed to compile")
                with session.deadline(args.deadline):
                    session.app.NewProject()
                    if not session.app.Load(str(dst.resolve())):
                        raise RuntimeError("Load returned false")
                    for page, layer in layers:
                        session.lt(f"win -a {page};")
                        codes = dump_layer(
                            session, page, layer, odir / f"{group}__{page}_L{layer}", tmp
                        )
                        print(group, page, layer, codes, flush=True)
            finally:
                try:
                    session.app.NewProject()
                except Exception:  # noqa: BLE001
                    pass
                session.close()
                session = None
                dst.unlink(missing_ok=True)
    finally:
        if session is not None:
            session.close()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
