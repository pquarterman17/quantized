"""Turn a case of ``golden/refl_flip_mix_refl1d.json`` into a quantized model (fit parameters,
graded layers, repeat blocks): the public path a request takes."""

from __future__ import annotations

from typing import Any

FIELDS = ("thickness", "sld", "isld", "roughness", "msld", "mangle")


def stack_params(layers: dict[str, list[float]], prefix: str, graded: list[int]
                 ) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for i in range(len(layers["thickness"])):
        for f in FIELDS:
            if f == "sld" and i in graded:
                continue
            if f in ("msld", "mangle") and not layers["msld"][i]:
                continue
            if f == "thickness" and i in (0, len(layers["thickness"]) - 1):
                continue
            out.append({"name": f"{prefix}L{i}.{f}", "value": layers[f][i]})
    return out


def model(case: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]],
                                          list[dict[str, Any]]]:
    """``(parameters, graded, repeats)`` of one frozen case."""
    gl = [g["layer"] for g in case["graded"]]
    params = stack_params(case["a"], "", gl)
    graded = []
    for g in case["graded"]:
        for j, k in enumerate(g["knots"]):
            params.append({"name": f"L{g['layer']}.knot{j}.sld", "value": k})
        graded.append({"layer": g["layer"], "method": "linear", "slices": g["slices"]})
    if case["b"] is not None:
        params += stack_params(case["b"], "B.", [])
        params.append({"name": "mix.fraction", "value": case["share"]})
    repeats = [{"first": a, "last": b, "count": c, "stack": "A"} for a, b, c in case["repeats_a"]]
    repeats += [{"first": a, "last": b, "count": c, "stack": "B"} for a, b, c in case["repeats_b"]]
    return params, graded, repeats
