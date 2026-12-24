"""Side-by-side sheets (screen left, export right) of a ``fidelity_audit`` run.

``python tools/visual/fidelity_sheet.py OUTDIR case [case ...]`` writes ``OUTDIR/sheet.png``.
"""

from __future__ import annotations

import sys
from pathlib import Path

from matplotlib.figure import Figure
from matplotlib.image import imread


def main(outdir: Path, names: list[str]) -> None:
    fig = Figure(figsize=(12, 3.6 * len(names)), dpi=100)
    axes = fig.subplots(len(names), 2, squeeze=False)
    for row, name in zip(axes, names, strict=True):
        for ax, side in zip(row, ("screen", "export"), strict=True):
            ax.set_axis_off()
            ax.set_title(f"{name}: {side}", fontsize=9)
            path = outdir / f"{name}.{side}.png"
            if path.exists():
                ax.imshow(imread(path))
    fig.tight_layout()
    fig.savefig(outdir / "sheet.png")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
