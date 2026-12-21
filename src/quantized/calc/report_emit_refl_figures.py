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


def _suffix(spin: Any, i: int, many: bool) -> str:
    return f" ({spin if spin else f'channel {i + 1}'})" if many else ""


def refl_fit_figure_blocks(curves: Mapping[str, Any], weighting: str) -> list[dict[str, Any]]:
    """Figure blocks for a saved fit's curves; empty when it kept none."""
    channels = [c for c in curves.get("channels") or [] if isinstance(c, Mapping)]
    profiles = [p for p in curves.get("sld") or [] if isinstance(p, Mapping)]
    blocks: list[dict[str, Any]] = []
    many = len(channels) > 1
    mixed = any(p.get("stack") for p in profiles)
    for i, c in enumerate(channels):
        q, r, model = _clean(c.get("q")), _clean(c.get("r")), _clean(c.get("model"))
        if not q or len(r) != len(q) or len(model) != len(q):
            continue
        dr = _clean(c.get("dr"))
        spans: list[dict[str, Any] | None] = [None, None]
        if len(dr) == len(q):  # the measured points carry their uncertainty
            spans[0] = {"y": {"plus": dr, "minus": dr}}
        tag = _suffix(c.get("spin"), i, many)
        blocks.append(figure_block(
            f"Data and fit{tag}",
            spec=_spec(q, [r, model], ["data", "mixed fit" if mixed else "fit"],
                       y_scale="log", x_label="Q (Å⁻¹)",
                       y_label="R", error_spans=spans, series_styles=[{"marker": True,
                       "width": 0}, None], overrides={"legend": {"show": True}}),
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
    many_sld = len(profiles) > 1
    for j, p in enumerate(profiles):
        z, sld = _clean(p.get("z")), _clean(p.get("sld"))
        if z and len(sld) == len(z):
            stack = p.get("stack") if isinstance(p.get("stack"), str) else None
            names = [x for x in (p.get("spin"), stack) if x]
            tag = f" ({', '.join(names)})" if names else _suffix(None, j, many_sld)
            blocks.append(figure_block(
                f"SLD profile{tag}",
                spec=_spec(z, [sld], [stack or "SLD"], x_label="z (Å)", y_label="SLD (Å⁻²)",
                           **({"overrides": {"legend": {"show": True}}} if stack else {})),
                caption="Scattering length density against depth, as fitted."
                        + (" The two stacks do not interfere; each is named with the share of "
                           "the beam footprint it covers." if stack else ""),
            ))
    return blocks
