"""Thin routes for statistical-plot primitives (ORIGIN_GAP_PLAN #16).

All math lives in ``quantized.calc.statplots``; these adapters only validate,
call, and serialize. The same payloads feed the interactive stage and the
matplotlib export path.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

import numpy as np
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from quantized.calc.statplots import (
    grouped_box_stats,
    histogram,
    histogram_multi,
    qq_plot,
    violin_kde,
)
from quantized.calc.statplots_cdf import cdf_series
from quantized.calc.statplots_hist_opts import has_options, histogram_options
from quantized.calc.statplots_marginal import marginal_series
from quantized.calc.statplots_ridgeline import (
    RIDGE_CUT,
    RIDGE_CUT_MAX,
    RIDGE_POINTS,
    ridgeline_series,
)
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._payload import to_jsonable
from quantized.routes.export_statplots_dist2 import BinWidth
from quantized.routes.export_statplots_marks import BoxRuleFields
from quantized.routes.statplots_hist_models import HistOptionFields

router = APIRouter(prefix="/api/statplots", tags=["statplots"])


def _wrap(result: dict[str, Any]) -> dict[str, Any]:
    return to_jsonable(result)  # type: ignore[no-any-return]


class BoxRequest(BaseModel):
    groups: list[list[float]]
    labels: list[str] | None = None
    whis: float | str = 1.5
    rule: BoxRuleFields | None = None  # quartile and whisker rule (calc.box_rule); None: default


@router.post("/box")
def box_route(req: BoxRequest) -> dict[str, Any]:
    """Box/whisker stats for one or more groups (matplotlib-compatible)."""
    try:
        rule = req.rule.rule() if req.rule else None
        return _wrap(grouped_box_stats(req.groups, labels=req.labels, whis=req.whis, rule=rule))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class ViolinRequest(BaseModel):
    data: list[float]
    bw_method: str | float = "scott"
    # calc.statplots.violin_kde evaluates scipy's gaussian_kde at n_points grid
    # locations (O(n_points * len(data))); n_points=1e9 never returns
    # (measured: 1e7 -> ~9.8s already). 100_000 is >780x the default.
    n_points: int = Field(128, ge=1, le=100_000)
    cut: float = 2.0
    log: bool = False  # a log value axis: estimated on ln(value) (calc.statplots_log)


@router.post("/violin")
def violin_route(req: ViolinRequest) -> dict[str, Any]:
    """Gaussian-KDE density for a violin plot."""
    try:
        return _wrap(
            violin_kde(
                np.asarray(req.data, dtype=float),
                bw_method=req.bw_method, n_points=req.n_points, cut=req.cut, log=req.log,
            )
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class QQRequest(BaseModel):
    data: list[float]
    dist: str = "norm"
    # Opt-in (calc.statplots_qq): the reference line and a confidence band; the defaults
    # are the least-squares line and no band. A bad combination is a 422 from the calc.
    line: Literal["ls", "quartile", "moment"] = "ls"
    band: Literal["order", "wald"] | None = None
    level: float = Field(default=0.95, allow_inf_nan=False)
    log: bool = False  # a log value axis: the log-normal plot (calc.statplots_log)


@router.post("/qq")
def qq_route(req: QQRequest) -> dict[str, Any]:
    """Quantile-quantile / probability-plot coordinates against a distribution."""
    try:
        return _wrap(qq_plot(
            np.asarray(req.data, dtype=float), dist=req.dist, line=req.line, band=req.band,
            level=req.level, log=req.log,
        ))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class HistogramRequest(HistOptionFields):
    data: list[float]
    # calc.statplots.histogram passes an int `bins` straight to
    # np.histogram, which allocates `bins + 1` edges; bins=1e9 never returns
    # (measured: 1e7 -> ~12.5s already). 100_000 is a generous ceiling for a
    # data-driven bin count (the str rules above rarely exceed a few hundred).
    # A named rule ("fd", "sturges", ...) is unaffected -- only the int
    # branch of the union carries the bound.
    bins: str | Annotated[int, Field(ge=1, le=100_000)] = "fd"
    density: bool = False
    fit: str | None = None
    log: bool = False  # a log X axis: log-spaced bins (calc.statplots_log)


@router.post("/histogram")
def histogram_route(req: HistogramRequest) -> dict[str, Any]:
    """Histogram with a data-driven bin rule and an optional fit overlay."""
    try:
        if has_options(req.fixed, req.height, req.cumulative):
            opts = req.hist_kwargs()
            return _wrap(histogram_options(
                [req.data], bins=req.bins, fit=req.fit, log=req.log, **opts))
        return _wrap(
            histogram(
                np.asarray(req.data, dtype=float),
                bins=req.bins, density=req.density, fit=req.fit, log=req.log,
            )
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class HistogramMultiRequest(HistOptionFields):
    columns: list[list[float]] = Field(min_length=1, max_length=64)
    bins: str | Annotated[int, Field(ge=1, le=100_000)] = "fd"
    log: bool = False  # a log X axis: log-spaced bins (calc.statplots_log)


@router.post("/histogram-multi")
def histogram_multi_route(req: HistogramMultiRequest) -> dict[str, Any]:
    """Several columns binned on shared edges (one graph, one bin rule)."""
    try:
        if has_options(req.fixed, req.height, req.cumulative):
            return _wrap(histogram_options(
                req.columns, bins=req.bins, log=req.log, **req.hist_kwargs()))
        columns = [np.asarray(c, dtype=float) for c in req.columns]
        return _wrap(histogram_multi(columns, bins=req.bins, log=req.log))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class CdfRequest(BaseModel):
    columns: list[list[float]] = Field(min_length=1, max_length=64)
    y: str = "proportion"
    band: bool = False
    fit: str | None = None
    log: bool = False  # a log X axis (calc.statplots_log)


@router.post("/cdf")
def cdf_route(req: CdfRequest) -> dict[str, Any]:
    """ECDF steps per column, with an optional DKW band and fitted CDF."""
    try:
        return _wrap(cdf_series(req.columns, y=req.y, band=req.band, fit=req.fit, log=req.log))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class MarginalRequest(BaseModel):
    x: list[float]
    y: list[float]
    kind: str = "histogram"
    # Opt-in: the right strip's own kind (`kind` is the top strip's); absent = both follow `kind`.
    kind_right: str | None = None
    bins: str | Annotated[int, Field(ge=1, le=100_000)] = "fd"
    # Opt-in encodings (calc.statplots_marginal): one value per (x, y) row.
    group: list[int] | None = None
    group_labels: list[str] | None = Field(default=None, max_length=64)
    color: list[float] | None = None
    color_label: str = ""
    size: list[float] | None = None
    size_label: str = ""
    # A text-coded colour / size column: its values are level ids into these names.
    color_levels: list[str] | None = Field(default=None, max_length=64)
    size_levels: list[str] | None = Field(default=None, max_length=64)
    # Opt-in explicit bin width per axis (histogram strips); absent = the named rule `bins`.
    bin_x: BinWidth | None = None
    bin_y: BinWidth | None = None
    # Opt-in quartile / whisker rule of a box strip (calc.box_rule); absent = linear quartiles.
    box_rule: BoxRuleFields | None = None


@router.post("/marginal")
def marginal_route(req: MarginalRequest) -> dict[str, Any]:
    """The complete (x, y) pairs, their domains and the marginal distribution
    (histogram / box / rug) of each axis."""
    try:
        return _wrap(
            marginal_series(
                req.x, req.y, kind=req.kind, bins=req.bins, group=req.group,
                group_labels=req.group_labels, color=req.color, color_label=req.color_label,
                size=req.size, size_label=req.size_label, color_levels=req.color_levels,
                size_levels=req.size_levels,
                bin_x=req.bin_x.model_dump() if req.bin_x else None,
                bin_y=req.bin_y.model_dump() if req.bin_y else None,
                box_rule=req.box_rule.rule() if req.box_rule else None,
                kind_right=req.kind_right,
            )
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class RidgelineRequest(BaseModel):
    groups: list[list[float]] = Field(min_length=1, max_length=64)
    bw: str | float = "scott"
    # Same cost bound as the violin: O(n_points * len(group)) per group.
    n_points: int = Field(RIDGE_POINTS, ge=16, le=4096)
    # Opt-in: bandwidths each density extends past its data (absent: ``RIDGE_CUT``, today's 2).
    cut: float = Field(RIDGE_CUT, ge=0.0, le=RIDGE_CUT_MAX, allow_inf_nan=False)


@router.post("/ridgeline")
def ridgeline_route(req: RidgelineRequest) -> dict[str, Any]:
    """One Gaussian-KDE curve per group (the violin's density), plus the
    shared X domain and tallest peak."""
    try:
        return _wrap(ridgeline_series(req.groups, bw=req.bw, n_points=req.n_points, cut=req.cut))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
