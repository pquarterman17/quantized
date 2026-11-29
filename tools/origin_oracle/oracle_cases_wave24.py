"""Wave-24 oracle cases: the wtdenoise sqtwolog sigma probe.

Same registry contract as ``oracle_cases``. ``{book}`` becomes the input
book's short name; every step is one ``Execute``.
"""

from __future__ import annotations

import math
from dataclasses import replace

import oracle_inputs_wave24 as g
from oracle_model import Case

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
