"""Synthetic XRDML scans for the Combine scans e2e specs.

Takes the known film in frontend/e2e/fixtures/xrr-film.refl (R against Q) and
writes it as three overlapping Poisson-counted XRDML scans (1, 5 and 20 s) plus
one background scan, into frontend/e2e/fixtures/combine-xrr/. Seeded, so the
files are reproducible. Run: uv run python tools/make_combine_xrr_fixtures.py
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "frontend" / "e2e" / "fixtures"
LAM, I0, BG = 1.540598, 2.0e6, 0.3


def xrdml(path: Path, tt: np.ndarray, t: float, counts: np.ndarray) -> None:
    pos = " ".join(f"{v:.6f}" for v in tt)
    cts = " ".join(str(int(c)) for c in counts)
    path.write_text(
        f"""<?xml version="1.0" encoding="UTF-8"?>
<xrdMeasurements xmlns="http://www.xrdml.com/XRDMeasurement/1.5" status="Completed">
  <xrdMeasurement measurementType="Scan" status="Completed" sampleMode="Reflection">
    <usedWavelength intended="K-Alpha 1"><kAlpha1 unit="Angstrom">{LAM}</kAlpha1></usedWavelength>
    <scan appendNumber="0" mode="Continuous" scanAxis="Gonio" status="Completed">
      <dataPoints>
        <positions axis="2Theta" unit="deg"><listPositions>{pos}</listPositions></positions>
        <commonCountingTime unit="seconds">{t}</commonCountingTime>
        <counts unit="counts">{cts}</counts>
      </dataPoints>
    </scan>
  </xrdMeasurement>
</xrdMeasurements>
""",
        encoding="utf-8",
    )


def main() -> None:
    d = np.loadtxt(ROOT / "xrr-film.refl", comments="#")
    q, r = d[:, 0], d[:, 1]
    tt = 2 * np.degrees(np.arcsin(q * LAM / (4 * np.pi)))
    out = ROOT / "combine-xrr"
    out.mkdir(exist_ok=True)
    rng = np.random.default_rng(11)
    n = q.size
    scans = (("xrr_low", (0, 50), 1.0), ("xrr_mid", (35, 90), 5.0), ("xrr_high", (75, n), 20.0))
    for name, (a, b), t in scans:
        xrdml(out / f"{name}.xrdml", tt[a:b], t, rng.poisson(t * (I0 * r[a:b] + BG)))
    bt = np.linspace(0.0, float(tt[-1]) + 0.2, 60)
    xrdml(out / "bg_all.xrdml", bt, 100.0, rng.poisson(np.full(bt.size, BG * 100.0)))
    print(f"wrote {len(list(out.glob('*.xrdml')))} files to {out}")


if __name__ == "__main__":
    main()
