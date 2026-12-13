"""Judge ``note_arrow_specimens.py`` and the curved arrows of ``Figure_19`` (wave 53).

Three subcommands, all offline (Origin's answers were read back and saved by the specimen run):

``bytes``  unpack the control note and each variant (``opju_shape_records.object_blocks``) and print
           the header and body bytes that differ: the fields of F-1003 (fill at body 26, frame
           width at 40, frame colour at 42, transparency at header 111) and the rotation (body 2).
``turn``   for every ``turn/*`` and ``anchor/*`` variant, the anchor's point of the rotated
           bounding box Origin reports (``left`` / ``top`` / ``width`` / ``height``) against the
           control's point: 0 in y and one constant in x for every anchor and angle (F-1002).
``curve``  overlay the Bezier of a curved arrow's four stored points and a natural cubic spline
           through them on Origin's own 3216 px export of the page (F-1006): the arrow lies on the
           Bezier. Needs ``<out>/fig19/{copy.opju,Graph1.png}``.

    uv run python tools/plot_corpus/note_arrow_judge.py bytes anchor/a7 rotate/r90 frame/f1
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "src"))

from quantized.io.origin_project.opju_shape_records import (  # noqa: E402
    object_blocks,
    shape_objects,
)

OUT = Path("C:/Users/patri/origin_specimens_w53")
_FRAC = {
    1: (0, 0),
    3: (0, 1),
    0: (0, 0),
    7: (1, 0),
    9: (1, 1),
    4: (0.5, 0),
    5: (0.5, 0.5),
    6: (0.5, 1),
}


def note(path: Path) -> tuple[bytes, bytes]:
    b = path.read_bytes()
    for _pos, head, body, _after in object_blocks(b, 0, len(b), (0,), (103, 111)):
        z = head.find(b"\x00", 70)
        if head[70:z] == b"N1":
            return head, body
    raise SystemExit(f"no N1 in {path}")


def diff_bytes(variants: list[str]) -> None:
    bh, bb = note(OUT / "control/base/specimen.opju")
    skip = {3, 4, 5, 6, 7, 8, 9, 10, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34}
    for v in variants:
        h, b = note(OUT / v / "specimen.opju")
        dh = [(i, bh[i], h[i]) for i in range(len(h)) if h[i] != bh[i] and i not in skip]
        db = [(i, bb[i], b[i]) for i in range(len(b)) if b[i] != bb[i]]
        print(
            v,
            "header",
            [(i, hex(a), hex(c)) for i, a, c in dh],
            "body",
            [(i, hex(a), hex(c)) for i, a, c in db],
        )


def turn() -> None:
    rb = json.loads((OUT / "readback.json").read_text(encoding="utf-8"))
    for key, row in rb.items():
        fam = key.split("/")[0]
        if fam not in ("turn", "anchor", "control"):
            continue
        r = row["read"]
        fx, fy = _FRAC[int(r["anchor"])]
        corner = (r["left"] + fx * r["width"], r["top"] + fy * r["height"])
        print(f"{key:18} rot {int(r['rotate']):3} corner ({corner[0]:.0f}, {corner[1]:.0f})")


def curve() -> None:
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy.interpolate import CubicSpline

    src = OUT / "fig19"
    b = (src / "copy.opju").read_bytes()
    im = Image.open(src / "Graph1.png").convert("RGB")
    w, h = im.size

    # the layer of Graph1 as read back: x 0.5..3.5, y 0..350, left 13.99 %, top 11.62 %,
    # width 80.01 %, height 71.79 % of the page
    def px(x: float, y: float) -> tuple[float, float]:
        return (0.1399 + 0.8001 * (x - 0.5) / 3) * w, (0.1162 + 0.7179 * (1 - y / 350)) * h

    for k, o in enumerate(o for o in shape_objects(b, 0, len(b)) if o.name.startswith("Arrow")):
        xs = struct.unpack_from("<4d", o.body, 32)
        ys = struct.unpack_from("<4d", o.body, 64)
        p = np.array([px(x, y) for x, y in zip(xs, ys, strict=True)])
        t = np.linspace(0, 1, 100)[:, None]
        bez = (
            (1 - t) ** 3 * p[0]
            + 3 * (1 - t) ** 2 * t * p[1]
            + 3 * (1 - t) * t**2 * p[2]
            + t**3 * p[3]
        )
        spl = CubicSpline(np.arange(4), p, bc_type="natural")(np.linspace(0, 3, 100))
        lo, hi = p.min(0) - 40, p.max(0) + 40
        box = tuple(int(v) for v in (lo[0], lo[1], hi[0], hi[1]))
        s = 6
        c = im.crop(box).resize(((box[2] - box[0]) * s, (box[3] - box[1]) * s), Image.LANCZOS)
        d = ImageDraw.Draw(c)

        def tr(q: object, box: tuple[int, ...] = box, s: int = s) -> tuple[float, float]:
            return (q[0] - box[0]) * s, (q[1] - box[1]) * s  # type: ignore[index]

        d.line([tr(q) for q in bez], fill=(255, 0, 0), width=2)
        d.line([tr(q) for q in spl], fill=(0, 120, 255), width=2)
        c.save(src / f"overlay{k}.png")
        print(f"{o.name}: overlay{k}.png (red Bezier, blue spline)")


def main() -> None:
    cmd, *rest = sys.argv[1:] or ["turn"]
    {"bytes": lambda: diff_bytes(rest), "turn": turn, "curve": curve}[cmd]()


if __name__ == "__main__":
    main()
