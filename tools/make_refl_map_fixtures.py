"""Simulated detector maps for frontend/e2e/specs/refl-map.spec.ts (small, synthetic only).

Run: ``uv run python tools/make_refl_map_fixtures.py``. The generator is tests/_refl_map_sim.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))

from _refl_map_sim import simulate  # noqa: E402

OUT = ROOT / "frontend" / "e2e" / "fixtures" / "refl-map"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    om = np.arange(0.1, 1.6, 0.025)
    simulate(OUT / "map_good.xrdml", 3, omega=om)
    # The same film over higher angles, overlapping map_good: the two curves are joined.
    simulate(OUT / "map_high.xrdml", 4, omega=np.arange(1.2, 2.4, 0.025))
    # A dead channel on the beam: the window must say "Do not use".
    simulate(OUT / "map_dead.xrdml", 3, omega=om, dead=(129,))
    # A wide-angle map: the window must not be offered.
    simulate(OUT / "map_wide.xrdml", 3, n_ch=31, omega=np.arange(30.0, 30.3, 0.02))


if __name__ == "__main__":
    main()
