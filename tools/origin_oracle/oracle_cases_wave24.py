"""Wave-24 oracle cases: the wtdenoise sqtwolog sigma probe.

Same registry contract as ``oracle_cases``. ``{book}`` becomes the input
book's short name; every step is one ``Execute``.
"""

from __future__ import annotations

import math
from dataclasses import replace

import oracle_inputs_cluster as gc
import oracle_inputs_wave24 as g
from oracle_model import Case, Read

B = "[{book}]1!"
YCOLS = (2, 3, 4, 5, 6)  # unit, small, big, offset, tone


def _denoise(n: int, seed: int, level: int = 3) -> Case:
    return Case(
        id=f"wtdenoise_sigma_n{n}",
        description=f"wtdenoise db4 periodic sqtwolog level {level}: five signals of {n} samples "
        "built to separate noise-sigma estimators (unit, 0.1x, 10x, +5 offset, big tone)",
        seed=seed,
        generate=g.denoise_probe(n),
        steps=tuple(
            f"wtdenoise iy:={B}(1,{c}) type:=db4 ext:=periodic thrt:=sqtwolog level:={level} "
            "oy:=<new>;"
            for c in YCOLS
        ),
        conventions={
            "layout": "oy outputs are (x, y) column pairs in step order: unit, small, big, "
            "offset, tone.",
        },
    )




def _ramp(n: int, wavelet: str, level: int, seed: int, lo: float = 1.0, hi: float = 4.0) -> Case:
    return Case(
        id=f"wtdenoise_ramp_{wavelet}_n{n}_l{level}",
        description=f"wtdenoise {wavelet} periodic sqtwolog level {level}: {n} samples whose "
        f"detail coefficients are a ramp of magnitudes {lo} to {hi} (reads the threshold)",
        seed=seed,
        generate=g.denoise_ramp(n, wavelet, level, lo, hi),
        steps=tuple(
            f"wtdenoise iy:={B}(1,{c}) type:={wavelet} ext:=periodic thrt:=sqtwolog "
            f"level:={level} oy:=<new>;"
            for c in (2, 3, 4)
        ),
        conventions={"layout": "oy outputs are (x, y) pairs: ramp, outlier, offset."},
    )


def _fine(n: int, wavelet: str, level: int, seed: int) -> Case:
    """The ramp narrowed to +-0.01 around sqrt(2 log10 M), M = detail coefficients."""
    m = n - (n >> level)
    pred = math.sqrt(2.0 * math.log10(m))
    case = _ramp(n, wavelet, level, seed, round(pred - 0.01, 6), round(pred + 0.01, 6))
    return replace(case, id=f"wtdenoise_fine_{wavelet}_n{n}_l{level}")


WAVE24_CASES: tuple[Case, ...] = (
    *(_denoise(n, 240 + i) for i, n in enumerate((64, 128, 256, 512, 1024))),
    *(_ramp(n, "db4", 3, 250 + i) for i, n in enumerate((128, 256, 512, 1024, 2048, 4096))),
    _ramp(1024, "haar", 3, 260),
    _ramp(1024, "db2", 3, 261),
    _ramp(1024, "db4", 1, 262),
    _ramp(1024, "db4", 5, 263),
    _fine(256, "db4", 3, 270),
    _fine(1024, "db4", 1, 271),
    _fine(1024, "db4", 3, 272),
    _fine(1024, "db4", 5, 273),
    _fine(4096, "db4", 3, 274),
    _fine(4096, "haar", 6, 275),
)


def _fdf_steps() -> tuple[str, ...]:
    """One ``Execute`` per function: set the parameters as LabTalk doubles, then evaluate the
    function's shipped formula text on its x column into a new column (Origin's own
    expression evaluator, no fit)."""
    import re

    from oracle_fit_planted import PLANTED
    from oracle_inputs_wave24 import FDF_FORMULAS

    from quantized.calc.fit_models import FIT_MODELS

    names = list(FDF_FORMULAS)
    steps = [f"wks.ncols = {2 * len(names) + 1};"]
    for i, name in enumerate(names, start=1):
        pnames = list(FIT_MODELS[name]["paramNames"])
        values = PLANTED[name][2]
        steps.append("".join(f"qz_{p} = {v!r};" for p, v in zip(pnames, values, strict=True)))
        expr = re.sub(
            r"\b(" + "|".join(map(re.escape, [*pnames, "x"])) + r")\b",
            lambda m, i=i: f"col({i})" if m.group(1) == "x" else f"qz_{m.group(1)}",
            FDF_FORMULAS[name],
        )
        steps.append(f"col({len(names) + 1 + i}) = {expr};")
    return tuple(steps)


FDF_VALUE_CASE = Case(
    id="fit_fdf_values",
    description="Origin's expression evaluator on the shipped FDF formula text of the 23 "
    "functions an nlbegin fit cannot start, at the planted parameters (a value comparison, "
    "no fit)",
    seed=280,
    generate=g.fit_values_grid,
    steps=_fdf_steps(),
    conventions={
        "layout": "the 23 value columns follow the 23 x columns and one filler column, in "
        "the order of truth.planted.functions; each is the formula text evaluated at the planted "
        "parameters on the matching x column.",
        "caveat": "this is LabTalk evaluating the formula TEXT, not the NLFit engine: "
        "SchulzFlory shows the engine can read a formula differently from its text.",
        "notes": g.FDF_NOTES,
    },
)
WAVE24_CASES = (*WAVE24_CASES, FDF_VALUE_CASE)


def _prop(kind: int, pnull: float, palt: float, tail: int, tag: str) -> str:
    args = f'"{{book}}", {kind}, {pnull}, {palt}, 0.05, {tail}, "{tag}"'
    return f"double qz{tag} = qz_pss_prop({args});"


_PROPORTION_STEPS: tuple[tuple[int, float, float, int, str], ...] = (
    (1, 0.5, 0.65, 0, "a"), (1, 0.5, 0.3, 1, "b"), (1, 0.5, 0.7, 2, "c"),
    (2, 0.4, 0.6, 0, "d"), (2, 0.4, 0.6, 1, "e"), (2, 0.6, 0.4, 2, "f"),
    (2, 0.6, 0.4, 1, "g"),  # less with group 1 above group 2: Origin refuses the sample size
)
PSS_PROPORTION_ENGINE = Case(
    id="pss_proportion_engine",
    description="One- and two-sample proportion power and sample size from Origin's own "
    "report_utils routines (pss_*_proportion_test_power, pss_proportion_test_samplesize), "
    "all three tails, alpha 0.05",
    seed=281,
    generate=gc.power_grid,
    steps=tuple(_prop(*s) for s in _PROPORTION_STEPS),
    load_oc=("qz_pssprop.c",),
    reads=tuple(Read(f"{t}_r{i}") for *_, t in _PROPORTION_STEPS for i in (1, 2, 3)),
    conventions={
        "layout": "each step appends 'power at size', 'size for power' and 'actual power' "
        "columns, in step order a..f; steps (kind, null, alt, tail): "
        + "; ".join(f"{t}: {k}, {p0}, {p1}, {tl}" for k, p0, p1, tl, t in _PROPORTION_STEPS)
        + ". kind 1 one-sample, 2 two-sample (null = group 1, alt = group 2); tail 0 two-sided, "
        "1 less, 2 greater.",
        "engine": "normal approximation with the UNPOOLED variance under the alternative "
        "(OriginLab\report_utils.c, pss_one_sample_proportion_test_power and "
        "pss_two_sample_proportion_test_power); the sample size is found by iterating that power.",
    },
)
WAVE24_CASES = (*WAVE24_CASES, PSS_PROPORTION_ENGINE)


def _interp3(kind: str, seed: int) -> Case:
    rng = f"irng:=({B}1,{B}2,{B}3,{B}4)"
    return Case(
        id=f"interp3_{kind}",
        description=f"interp3 of 150 scattered points ({kind} f) onto a regular 3-D grid: "
        "default bounds with 5 points a side, then explicit bounds 0.3 to 0.7 with 4 points",
        seed=seed,
        generate=g.interp3_cloud(kind),
        steps=(
            f"interp3 {rng} pts:=5 rd:=<new>;",
            f"interp3 {rng} pts:=4 xmin:=0.3 xmax:=0.7 ymin:=0.3 ymax:=0.7 zmin:=0.3 zmax:=0.7 "
            "rd:=<new>;",
        ),
        conventions={
            "layout": "step 1 default bounds (the data range), step 2 the explicit cube 0.3 "
            "to 0.7; each output sheet lists the grid points and the interpolated f.",
        },
    )


WAVE24_CASES = (
    *WAVE24_CASES,
    _interp3("linear", 282),
    _interp3("smooth", 283),
    _interp3("quadratic", 284),
)
