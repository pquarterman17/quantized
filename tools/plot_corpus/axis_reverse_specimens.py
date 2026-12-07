"""Build controlled specimens where ONLY the axis direction changes (wave 42, ``reversed-axes``).

Origin draws an axis right to left when ``layer.x.reverse`` is set, or when ``from > to``
is stored by hand. Each variant starts from the same one-layer line graph with explicit
ranges and changes one thing, on a linear and a log axis::

    ctl_<s>          nothing (the control)
    xrev_<s>         layer.x.reverse = 1
    yrev_<s>         layer.y.reverse = 1
    xyrev_<s>        both
    xswap_<s>        layer.x.from > layer.x.to set by hand, reverse stays 0
    xrev_swap_<s>    layer.x.reverse = 1 AND from > to (do the two cancel?)

with ``<s>`` = ``lin`` or ``log``. Per variant: ``specimen.opju`` (app.Save), ``specimen.png``
and ``oracle.json`` (what was sent, Origin's read-back of reverse / from / to / type).
Output goes under ``--out`` (default ``C:/Users/patri/origin_specimens_w35/axis_reverse``),
never into the repo or ``../test-data``. ``Origin.Application`` only, via ``OriginSession``.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/axis_reverse_specimens.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from origin_session import OriginSession  # noqa: E402
from variant_data import DataSpec, build_sheet  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path("C:/Users/patri/origin_specimens_w35/axis_reverse")
RANGES = {"lin": (2.0, 10.0, 0.5, 6.0), "log": (1.0, 100.0, 0.1, 100.0)}
LOG_TYPE = 2  # LabTalk layer.x.type: 1 linear, 2 log10


def variants() -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for scale in ("lin", "log"):
        xf, xt, yf, yt = RANGES[scale]
        base = {"scale": scale, "xf": xf, "xt": xt, "yf": yf, "yt": yt, "xrev": 0, "yrev": 0}
        out[f"ctl_{scale}"] = dict(base)
        out[f"xrev_{scale}"] = {**base, "xrev": 1}
        out[f"yrev_{scale}"] = {**base, "yrev": 1}
        out[f"xyrev_{scale}"] = {**base, "xrev": 1, "yrev": 1}
        out[f"xswap_{scale}"] = {**base, "xf": xt, "xt": xf}
        out[f"xrev_swap_{scale}"] = {**base, "xf": xt, "xt": xf, "xrev": 1}
    return out


def commands(v: dict[str, Any]) -> list[str]:
    cmds = (
        ["layer.x.type = 1; layer.y.type = 1;"]
        if v["scale"] == "lin"
        else [f"layer.x.type = {LOG_TYPE}; layer.y.type = {LOG_TYPE};"]
    )
    # reverse FIRST, then the range, so a from > to set by hand is not rewritten by the switch
    cmds += [f"layer.x.reverse = {v['xrev']}; layer.y.reverse = {v['yrev']};"]
    cmds += [f"layer.x.from = {v['xf']}; layer.x.to = {v['xt']};"]
    cmds += [f"layer.y.from = {v['yf']}; layer.y.to = {v['yt']};"]
    return cmds


def readback(s: OriginSession) -> dict[str, float | None]:
    return {
        f"{ax}_{f}": s.ltn(f"layer.{ax}.{f}")
        for ax in ("x", "y")
        for f in ("reverse", "from", "to", "type")
    }


def build(s: OriginSession, name: str, v: dict[str, Any], dest: Path) -> dict[str, Any]:
    dest.mkdir(parents=True, exist_ok=True)
    s.app.NewProject()
    book = build_sheet(s, DataSpec("uniform", 1))
    s.lt("worksheet -p 200 line;")
    page = s.lts('"%H"')
    if page == book:
        return {"variant": name, "status": "failed", "reason": "no graph"}
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    sent = [{"sent": c, "ok": s.lt(c)} for c in commands(v)]
    row: dict[str, Any] = {"variant": name, "page": page, "asked": v, "sent": sent}
    row["readback"] = readback(s)
    s.lt(f"win -a {page};")
    fwd = str(dest.resolve()).replace("\\", "/")
    s.lt(f'expGraph type:=png path:="{fwd}" filename:="specimen" overwrite:=replace;')
    row["saved"] = bool(s.app.Save(str((dest / "specimen.opju").resolve())))
    row["png"] = (dest / "specimen.png").exists()
    row["status"] = "ok" if row["saved"] else "failed"
    return row


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--deadline", type=float, default=90.0)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, Any] = {}
    with OriginSession(args.out / "origin.pid") as s:
        print(f"origin pid {s.owned.pid if s.owned else '?'}", flush=True)
        for name, v in variants().items():
            with s.deadline(args.deadline):
                row = build(s, name, v, args.out / name)
            (args.out / name / "oracle.json").write_text(
                json.dumps(row, indent=1), encoding="utf-8"
            )
            manifest[name] = row["status"]
            print(name, row["status"], row.get("readback"), flush=True)
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
