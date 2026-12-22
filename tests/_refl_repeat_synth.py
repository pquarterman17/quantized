"""Shared builders for the repeat-block tests: a parameter list and its written-out twin."""

from __future__ import annotations

from typing import Any

import numpy as np

# One layer: thickness A, sld A^-2, isld (positive = absorption), roughness above A.
A = (30.0, 4e-6, 0.0, 3.0)
B = (15.0, 1e-6, 0.0, 2.0)
SUB = (2.07e-6, 3.0)


def P(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def layer_params(i: int, d: float, sld: float, isld: float, sig: float, **kw: Any
                 ) -> list[dict[str, Any]]:
    return [P(f"L{i}.thickness", d, **kw.get("t", {})), P(f"L{i}.sld", sld),
            P(f"L{i}.isld", isld), P(f"L{i}.roughness", sig, **kw.get("s", {}))]


def block_model(period: list[tuple[float, ...]], count: int, *, cap: bool = False,
                top: float | None = None, free: bool = False
                ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """``(parameters, repeats)``: ``period`` layers repeated ``count`` times on silicon."""
    tv = {"vary": True, "min": 1.0, "max": 400.0} if free else {}
    sv = {"vary": True, "min": 0.0, "max": 20.0} if free else {}
    ps = [P("L0.sld", 0.0)]
    i = 1
    if cap:
        ps += layer_params(i, 40.0, 4.5e-6, 0.0, 4.0)
        i += 1
    first = i
    for d, sld, isld, sig in period:
        ps += layer_params(i, d, sld, isld, sig, t=tv, s=sv)
        i += 1
    ps += [P(f"L{i}.sld", SUB[0]), P(f"L{i}.roughness", SUB[1]),
           P("scale", 1.0), P("background", 0.0)]
    if top is not None:
        ps.append(P("repeat1.top_roughness", top))
    return ps, [{"first": first, "last": first + len(period) - 1, "count": count}]


def written_out(params: list[dict[str, Any]], repeats: list[dict[str, Any]]
                ) -> list[dict[str, Any]]:
    """The same model with the block written row by row, every copy TIED to the first
    (so a fit moves them together), the top roughness folded into the first copy's row."""
    rep = repeats[0]
    first, last, count = rep["first"], rep["last"], rep["count"]
    by = {p["name"]: p for p in params}
    n = max(int(p["name"].split(".")[0][1:]) for p in params if p["name"].startswith("L"))
    size = last - first + 1
    out: list[dict[str, Any]] = []

    def renum(i: int) -> int:
        if i < first:
            return i
        if i > last:
            return i + (count - 1) * size
        return i  # the first copy keeps its numbers

    for p in params:
        name = p["name"]
        if name.startswith("repeat"):
            continue
        if name.startswith("L"):
            i, field = name[1:].split(".")
            q = dict(p)
            q["name"] = f"L{renum(int(i))}.{field}"
            if int(i) > last and p.get("tie"):
                q["tie"] = p["tie"]
            out.append(q)
        else:
            out.append(p)
    for k in range(1, count):
        for i in range(first, last + 1):
            for field in ("thickness", "sld", "isld", "roughness"):
                src = by.get(f"L{i}.{field}")
                if src is None:
                    continue
                tgt = f"L{i + k * size}.{field}"
                if i == first and field == "roughness" and "repeat1.top_roughness" in by:
                    out.append({"name": tgt, "value": src["value"]})  # the inner value, untied
                else:
                    out.append({"name": tgt, "value": src["value"], "tie": f"L{i}.{field}"})
    top = by.get("repeat1.top_roughness")
    if top is not None:  # only the first copy's row takes the separate top value
        for q in out:
            if q["name"] == f"L{first}.roughness":
                q["value"] = top["value"]
    return out


def noisy_curve(model: np.ndarray, seed: int, rel: float = 0.05
                ) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    dr = rel * model
    return model + rng.normal(0.0, dr), dr
