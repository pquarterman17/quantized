"""Does "the data would still allow a layer up to X Angstrom" cover the layer that is there?

Oxide scenario of ``tools/refl_layercheck_study.py``: for truth thicknesses where the verdict is not
"supported", how often is the stated ceiling below the true thickness (it should be near 5 %)."""

from __future__ import annotations

import re
import sys

import numpy as np
import refl_layercheck_study as S

from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.calc.refl_layercheck import check_part


def main() -> None:
    n_seeds = int(sys.argv[1]) if len(sys.argv) > 1 else 15
    for t in (5.0, 10.0, 15.0):
        builder = S.SCENARIOS["oxide"][0]
        full, ch, kw, part = builder(t)
        truth, tkw = S._truth_model(builder, t, False)
        ceil = []
        for seed in range(n_seeds):
            flat = [{**c, "r": [1.0] * len(c["q"]), "dr": [1.0] * len(c["q"])} for c in ch]
            ev = evaluate_reflectivity(truth, flat, **{k: v for k, v in tkw.items() if v})
            rng = np.random.default_rng(seed + 500)
            m = np.array(ev["curves"][0]["model"])
            sg = 0.03 * m + 1e-7
            data = [{**flat[0], "r": (m + rng.normal(0, sg)).tolist(), "dr": sg.tolist()}]
            out = check_part(full, data, part)
            if out["verdict"]["state"] == "supported":
                continue
            hit = re.search(r"up to about (\d+) A", out["verdict"]["message"])
            if hit:
                ceil.append(float(hit.group(1)))
        low = sum(1 for c in ceil if c < t)
        print(f"t={t:g} A: {len(ceil)} checks that were not 'supported'; ceiling below the truth "
              f"in {low} ({100 * low / max(len(ceil), 1):.0f} %); median ceiling "
              f"{np.median(ceil) if ceil else float('nan'):.0f} A", flush=True)


if __name__ == "__main__":
    main()
