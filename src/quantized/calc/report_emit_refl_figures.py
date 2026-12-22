"""The pictures of a reflectivity-fit report: data and fit, residual, SLD profile.

A fit report that is only a parameter table cannot show a bad fit: the reader sees
numbers, not the fringes that do not line up. The saved fit keeps its curves
(``SavedCurves`` in the frontend), so the report can carry the same three panels the
figure page has, as spec-carrying figure blocks (each spec is the body of
``POST /api/export/figure``, rendered by the exporter). Pure: no matplotlib here.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.report import figure_block

__all__ = ["refl_fit_figure_blocks"]

_RESIDUAL_UNIT = {"dr": "σ", "log": "dex"}


def _clean(seq: Any) -> list[float | None]:
    """A list of floats with NaN / inf / non-numbers as None (a gap, not a spike)."""
    out: list[float | None] = []
    for v in seq if isinstance(seq, Sequence) and not isinstance(seq, str) else []:
        ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
        out.append(float(v) if ok else None)
    return out


#: The depth axis of every SLD figure: the app's one convention (calc.sld_substrate).
DEPTH_LABEL = "Distance from substrate (Å)"


def _spec(x: list[float | None], cols: list[list[float | None]], labels: list[str],
          **extra: Any) -> dict[str, Any]:
    return {
        "dataset": {
            "time": x,
            "values": [list(row) for row in zip(*cols, strict=True)],
            "labels": labels,
            "units": [""] * len(labels),
            "metadata": {"source": "reflectivity-fit"},
        },
        "y_keys": list(range(len(labels))),
        "fmt": "svg",
        **extra,
    }


_SHAPES = {"circle", "triangle", "downtriangle"}


def _looks(look: Any) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """The data points' style and the fit line's style of one curve, from the ``look`` the app
    sends (its data set's colour, its cross section's mark and line: the plots' own, see
    ``lib/reflDataSets.ts``). Without one: plain markers and the default line."""
    points: dict[str, Any] = {"marker": True, "width": 0}
    if not isinstance(look, Mapping):
        return points, None
    color = look.get("color")
    shape = look.get("shape")
    line: dict[str, Any] = {}
    if isinstance(color, str) and color.startswith("#"):
        points["color"] = line["color"] = color
    if shape in _SHAPES:
        points["marker_shape"] = shape
    if look.get("hollow") is True:
        points["marker_fill"] = "hollow"
    width = look.get("width")
    if isinstance(width, (int, float)) and not isinstance(width, bool) and width > 0:
        line["width"] = float(width)
    dash = look.get("dash")
    if isinstance(dash, list) and dash and all(isinstance(d, (int, float)) for d in dash):
        line["line"] = "dashed" if dash[0] > 4 else "dotted"
    return points, (line or None)


def _suffix(spin: Any, i: int, many: bool, flip: bool = False) -> str:
    """" (++)" for a channel; a fit with a spin-flip channel names every channel by both signs."""
    name = spin * 2 if flip and spin in ("+", "-") else spin
    return f" ({name if name else f'channel {i + 1}'})" if many else ""


def _magnetic_blocks(profiles: Sequence[Any]) -> list[dict[str, Any]]:
    """Nuclear and magnetic SLD in one figure, the magnetisation angle in another (refl1d's
    presentation of a tilted magnetisation; the two spin profiles would hide the part across
    the guide field)."""
    blocks: list[dict[str, Any]] = []
    many = len(profiles) > 1
    # A mixture of two stacks (two magnetic domains) has one profile per stack, named with it.
    several_sets = len({m.get("set") for m in profiles if isinstance(m, Mapping)}) > 1
    for i, m in enumerate(p for p in profiles if isinstance(p, Mapping)):
        z = _clean(m.get("z"))
        cols = [_clean(m.get(k)) for k in ("nuclear", "magnetic", "angle")]
        if not z or any(len(c) != len(z) for c in cols):
            continue
        stack = m.get("stack")
        if stack:
            who = (m.get("set") or i + 1) if several_sets else None
            tag = f" ({', '.join(str(x) for x in (who, stack) if x)})"
        else:
            tag = f" ({m.get('set') or i + 1})" if many else ""
        blocks.append(figure_block(
            f"SLD profile{tag}",
            spec=_spec(z, cols[:2], ["nuclear", "magnetic"], x_label=DEPTH_LABEL,
                       y_label="SLD (Å⁻²)",
                       overrides={"legend": {"show": True}}),
            caption="Nuclear and magnetic scattering length density against depth, as fitted.",
        ))
        blocks.append(figure_block(
            f"Magnetisation angle{tag}",
            spec=_spec(z, cols[2:], ["angle"], x_label=DEPTH_LABEL,
                       y_label="angle from the guide field (°)"),
            caption="Direction of the in-plane magnetisation: 0 is along the guide field, "
                    "180 against it. Blank where a layer is not magnetic.",
        ))
    return blocks


def refl_fit_figure_blocks(curves: Mapping[str, Any], weighting: str) -> list[dict[str, Any]]:
    """Figure blocks for a saved fit's curves; empty when it kept none."""
    channels = [c for c in curves.get("channels") or [] if isinstance(c, Mapping)]
    profiles = [p for p in curves.get("sld") or [] if isinstance(p, Mapping)]
    blocks: list[dict[str, Any]] = []
    many = len(channels) > 1
    flip = any(c.get("spin") in ("+-", "-+") for c in channels)
    magnetic = _magnetic_blocks(curves.get("magnetic") or [])
    mixed = any(p.get("stack") for p in profiles)
    for i, c in enumerate(channels):
        q, r, model = _clean(c.get("q")), _clean(c.get("r")), _clean(c.get("model"))
        if not q or len(r) != len(q) or len(model) != len(q):
            continue
        dr = _clean(c.get("dr"))
        spans: list[dict[str, Any] | None] = [None, None]
        if len(dr) == len(q):  # the measured points carry their uncertainty
            spans[0] = {"y": {"plus": dr, "minus": dr}}
        tag = _suffix(c.get("spin"), i, many, flip)
        points, line = _looks(c.get("look"))
        blocks.append(figure_block(
            f"Data and fit{tag}",
            spec=_spec(q, [r, model], ["data", "mixed fit" if mixed else "fit"],
                       y_scale="log", x_label="Q (Å⁻¹)",
                       y_label="R", error_spans=spans, series_styles=[points, line],
                       overrides={"legend": {"show": True}}),
            caption=f"Measured reflectivity{' with its uncertainty' if len(dr) == len(q) else ''}"
                    " and the fitted model.",
        ))
        res = _clean(c.get("residual"))
        if len(res) == len(q):
            unit = _RESIDUAL_UNIT.get(weighting, "")
            blocks.append(figure_block(
                f"Residual{tag}",
                spec=_spec(q, [res], ["residual"], x_label="Q (Å⁻¹)",
                           y_label=f"residual ({unit})" if unit else "residual",
                           series_styles=[{"marker": True, "width": 0}]),
                caption="What the model misses, point by point. A good fit scatters around zero.",
            ))
    if magnetic:
        return blocks + magnetic
    for tag, z, cols, names in _sld_groups(profiles):
        blocks.append(figure_block(
            f"SLD profile{tag}",
            spec=_spec(z, cols, names, x_label=DEPTH_LABEL, y_label="SLD (Å⁻²)",
                       **({"overrides": {"legend": {"show": True}}} if len(cols) > 1 or
                          names[0] != "SLD" else {})),
            caption="Scattering length density against depth, as fitted."
                    + (" The two stacks do not interfere; each is named with the share of "
                       "the beam footprint it covers." if names[0] != "SLD" else ""),
        ))
    return blocks


def _sld_groups(profiles: list[Mapping[str, Any]]
                ) -> list[tuple[str, list[float | None], list[list[float | None]], list[str]]]:
    """One figure per spin state; the stacks of a mixture share it (same depth axis)."""
    many = len(profiles) > 1
    groups: list[tuple[Any, list[float | None], list[list[float | None]], list[str]]] = []
    for j, p in enumerate(profiles):
        z, sld = _clean(p.get("z")), _clean(p.get("sld"))
        if not z or len(sld) != len(z):
            continue
        stack = p.get("stack") if isinstance(p.get("stack"), str) else None
        for g in groups:
            if stack and g[0] == ("spin", p.get("spin")) and g[1] == z and g[3][0] != "SLD":
                g[2].append(sld)
                g[3].append(stack)
                break
        else:
            key = ("spin", p.get("spin")) if stack else ("solo", j)
            groups.append((key, z, [sld], [stack or "SLD"]))
    out = []
    for key, z, cols, names in groups:
        spin = key[1] if key[0] == "spin" else profiles[key[1]].get("spin")
        if key[0] == "spin":
            tag = f" ({spin})" if spin else ""
        else:
            tag = _suffix(spin, key[1], many)
        out.append((tag, z, cols, names))
    return out
