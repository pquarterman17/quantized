"""Emitters: turn calc result dicts into :class:`ReportSheet`s (#36).

Each analysis already returns a plain result dict; these functions map the
known fields into the report schema (:mod:`quantized.calc.report`) so a fit,
peak fit, or stats test lands as a structured report that the #37/#38
exporters and the frontend viewer render uniformly. No new math — pure
re-shaping. The two peak-table emitters live in
:mod:`quantized.calc.report_emit_peaks` (split out for the 500-line ceiling).
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.refl_fit_verdict import fit_verdict
from quantized.calc.report import (
    ReportSheet,
    params_block,
    section,
    table_block,
    text_block,
)
from quantized.calc.report_emit_fit import fit_report_blocks
from quantized.calc.report_emit_refl_figures import refl_fit_figure_blocks

__all__ = [
    "from_anova",
    "from_batch_integrate",
    "from_curve_fit",
    "from_integrate",
    "from_refl_fit",
    "from_stats_table",
    "from_table",
]


def _gof_table(result: Mapping[str, Any], keys: Sequence[tuple[str, str]]) -> dict[str, Any]:
    """A two-column goodness-of-fit table from selected result keys."""
    rows = [[label, result[key]] for label, key in keys if result.get(key) is not None]
    return table_block(["Metric", "Value"], rows, caption="Goodness of fit")


def from_curve_fit(
    result: Mapping[str, Any],
    *,
    param_names: Sequence[str],
    param_units: Sequence[str] | None = None,
    title: str = "Curve fit",
    model_name: str | None = None,
    source_refs: Sequence[Mapping[str, Any]] | None = None,
) -> ReportSheet:
    """Build a report from a ``calc.fitting`` result dict.

    ``result`` carries ``params`` / ``errors`` arrays (whose order matches
    ``param_names``) plus goodness-of-fit scalars (R2, chiSqRed, RMSE, AIC).
    With ``residuals`` + ``yFit`` (and optionally ``covar``, ``dy`` and
    ``ciLevel``) it also gets the NLFit report tables
    (``calc.report_emit_fit``).
    """
    params = list(result.get("params", []))
    errors = list(result.get("errors", []) or [None] * len(params))
    units = list(param_units) if param_units is not None else [""] * len(params)
    if len(param_names) != len(params):
        raise ValueError(
            f"param_names ({len(param_names)}) must match params ({len(params)})"
        )
    rows = [
        {"name": param_names[i], "value": params[i],
         "error": errors[i] if i < len(errors) else None,
         "unit": units[i] if i < len(units) else ""}
        for i in range(len(params))
    ]
    blocks: list[dict[str, Any]] = []
    if model_name:
        blocks.append(text_block(f"Model: {model_name}"))
    blocks.append(params_block(rows, caption="Fitted parameters"))
    blocks.append(
        _gof_table(result, [
            ("R²", "R2"), ("Reduced χ²", "chiSqRed"),
            ("RMSE (divided by N)", "RMSE"), ("AIC", "AIC"),
            ("Free params", "nFree"), ("Points", "nPoints"),
        ])
    )
    # NLFit-style inference/ANOVA/matrices when the result carries residuals.
    blocks.extend(fit_report_blocks(result, param_names))
    return ReportSheet(
        title=title,
        sections=(section("Fit results", blocks),),
        source_refs=tuple(dict(r) for r in (source_refs or ())),
    )


# The objective each reflectivity weighting minimises, labelled for what it is:
# only dR weighting is a chi-square (calc/refl_fit.py). Same labels as the
# frontend's reflFitModel.objectiveSummary.
_REFL_OBJECTIVE: dict[str, tuple[str, str]] = {
    "dr": ("Reduced χ²", "reduced_chi2"),
    "log": ("Reduced Σ(Δlog₁₀R)²", "reduced_sum_sq_log"),
}
_NONE = "—"


def _finite(v: Any) -> float | None:
    """``v`` as a float when it is a finite number, else None."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    return float(v) if math.isfinite(v) else None


def _refl_unit(name: str) -> str:
    """The unit of a reflectivity-fit parameter, from its name (plain text for every export)."""
    field = name.rsplit(".", 1)[-1]
    if field in ("thickness", "roughness"):
        return "Å"
    if field in ("sld", "isld", "msld"):
        return "1/Å²"
    return ""  # scale and background have no unit


def _refl_verdict(
    result: Mapping[str, Any], params: Sequence[Mapping[str, Any]]
) -> Mapping[str, Any]:
    """The fit's verdict: the one the fit carried, else judged here from its chi-squared."""
    stored = result.get("verdict")
    if isinstance(stored, Mapping) and stored.get("message"):
        return stored
    chi2 = _finite(result.get("chi2")) if result.get("weighting") == "dr" else None
    n_thick = sum(1 for p in params if p.get("vary") and not p.get("tie")
                  and str(p.get("name", "")).endswith(".thickness"))
    return fit_verdict(chi2=chi2, n_points=int(result.get("n_points") or 0),
                       n_free=int(result.get("n_free") or 0), thickness_free=n_thick)


def _refl_status(p: Mapping[str, Any]) -> str:
    if p.get("tie"):
        return f"tied to {p['tie']}"
    if not p.get("vary"):
        return "fixed"
    if p.get("not_determined"):
        return "not determined"
    return "at bound" if p.get("at_bound") else "free"


def from_refl_fit(
    result: Mapping[str, Any],
    *,
    title: str = "Reflectivity fit",
    source_refs: Sequence[Mapping[str, Any]] | None = None,
) -> ReportSheet:
    """Build a report from a ``calc.refl_fit.fit_reflectivity`` result dict.

    A parameter table (value and standard error, "—" where the fit reports
    none: a fixed or tied parameter, one that ended on a bound, or one the
    data do not determine), a stats line (the objective under its honest
    label, points, free parameters, convergence) and one line per warning.
    Saved curves (``result["curves"]``: channels with q, r, model, residual, dr and the
    SLD profiles) become the picture: data with error bars and fit, residual, SLD profile.

    With a DREAM posterior summary in ``result["posterior"]`` (the shape of
    ``calc.refl_dream.sample_reflectivity``'s parameters and convergence, as a
    saved fit record keeps it), the table gains 68% and 95% credible-interval
    columns ("—" for a parameter the posterior does not cover) and two notes
    give the draws, chains, burn-in and thinning, and the R-hat verdict,
    naming any parameter above the threshold (its interval is not trustworthy).
    """
    weighting = result.get("weighting")
    if weighting not in _REFL_OBJECTIVE:
        raise ValueError("from_refl_fit needs weighting 'dr' or 'log'")
    params = list(result.get("parameters") or [])
    if not params:
        raise ValueError("from_refl_fit needs a result with parameters")
    posterior = result.get("posterior")
    post = posterior if isinstance(posterior, Mapping) else None
    by_name = {str(q.get("name")): q for q in (post or {}).get("parameters") or []
               if isinstance(q, Mapping)}
    # Which standard errors the table holds: scaled by the reduced chi-squared ("stderr"),
    # or as refl1d reports them ("stderr_unscaled"). A result that names none keeps the old heading.
    convention = result.get("error_convention")
    err_key = "stderr_unscaled" if convention == "refl1d" else "stderr"
    headings = {"scaled": "± stderr (scaled by the reduced χ²)",
                "refl1d": "± stderr (as refl1d, not scaled)"}
    heading = headings.get(str(convention), "± stderr")
    columns = ["Parameter", "Value", "Unit", heading]
    if post is not None:
        columns += ["68% interval", "95% interval"]
    rows = []
    for p in params:
        err = _finite(p.get(err_key))
        row = [p.get("name", ""), _finite(p.get("value")), _refl_unit(str(p.get("name", ""))),
               _NONE if err is None else err]
        if post is not None:
            q = by_name.get(str(p.get("name")), {})
            row += [_interval_text(q.get("interval68")), _interval_text(q.get("interval95"))]
        rows.append([*row, _refl_status(p)])
    label, key = _REFL_OBJECTIVE[weighting]
    value = _finite(result.get(key))
    shown = _NONE if value is None else format(value, ".6g")
    stopped = "yes" if result.get("success") else "no"
    # "converged" read as "good": the optimiser stopping says nothing about whether the model
    # describes the data, which is the verdict (calc.refl_fit_verdict), said first and in full.
    stats = (
        f"{label} = {shown} · points = {result.get('n_points')} · "
        f"free parameters = {result.get('n_free')} · optimizer stopped normally: {stopped}"
    )
    verdict = _refl_verdict(result, params)
    blocks: list[dict[str, Any]] = [text_block(f"Verdict: {verdict['message']}")]
    if verdict.get("advice"):
        blocks.append(text_block(f"Advice: {verdict['advice']}"))
    blocks += [
        table_block([*columns, "Status"], rows, caption="Fitted parameters"),
        text_block(stats),
    ]
    # Repeated layers (a superlattice): each listed layer's values are shared by every repeat, so
    # the report says how many there were. The caller words it (it knows the layer names).
    note = result.get("repeats_note")
    if isinstance(note, str) and note.strip():
        blocks.append(text_block(f"Repeated layers: {note.strip()[:400]}"))
    if result.get("message"):
        blocks.append(text_block(f"Optimizer: {result['message']}"))
    blocks.extend(text_block(f"Warning: {w}") for w in result.get("warnings") or [])
    if post is not None:
        blocks.extend(_posterior_notes(post))
    curves = result.get("curves")
    if isinstance(curves, Mapping):  # the fit's picture: data and fit, residual, SLD profile
        blocks.extend(refl_fit_figure_blocks(curves, str(weighting)))
    return ReportSheet(
        title=title,
        sections=(section("Fit results", blocks),),
        source_refs=tuple(dict(r) for r in (source_refs or ())),
    )


def _interval_text(v: Any) -> str:
    """``[lo, hi]`` as plain ASCII text (6 significant digits), or the dash."""
    if not isinstance(v, Sequence) or isinstance(v, str) or len(v) != 2:
        return _NONE
    lo, hi = _finite(v[0]), _finite(v[1])
    return _NONE if lo is None or hi is None else f"[{lo:.6g}, {hi:.6g}]"


def _posterior_notes(post: Mapping[str, Any]) -> list[dict[str, Any]]:
    """The DREAM run in one line, and the R-hat verdict in another."""
    c = post.get("convergence")
    conv: Mapping[str, Any] = c if isinstance(c, Mapping) else {}
    thr = _finite(conv.get("rhat_threshold")) or 1.2
    rmax = _finite(conv.get("rhat_max"))
    run = (
        f"Posterior (DREAM): {conv.get('n_draws', _NONE)} draws from "
        f"{conv.get('n_chains', _NONE)} chains after {conv.get('burn', _NONE)} burn-in "
        f"generations, thinned by {conv.get('thin', _NONE)}; the intervals are central "
        "credible intervals of the draws."
    )
    flagged = [str(n) for n in conv.get("flagged") or []]
    unmeasured = [str(n) for n in conv.get("unmeasured") or []]
    if flagged:
        verdict = (f"R-hat above {thr:g} for {', '.join(flagged)}: those chains have not "
                   "mixed, so their intervals are not trustworthy.")
    elif unmeasured:
        verdict = (f"R-hat could not be computed for {', '.join(unmeasured)} (too few "
                   "draws): those intervals are not trustworthy.")
    elif rmax is None:
        verdict = "R-hat: not available (too few draws); the intervals are not trustworthy."
    else:
        verdict = f"R-hat max = {rmax:.3g} (all at or below {thr:g}): the chains have mixed."
    if conv.get("stopped") in ("deadline", "cancelled"):
        verdict += f" Sampling stopped early ({conv['stopped']}): the intervals are provisional."
    notes = [text_block(run), text_block(verdict)]
    off = post.get("misfit")  # absent from results saved before it was reported
    if isinstance(off, Mapping) and isinstance(off.get("message"), str):
        notes.insert(0, text_block(f"The model does not fit: {off['message']}"))
    return notes


# Human labels + display order for the common ANOVA-style row-dict keys.
_STATS_COLUMNS: dict[str, str] = {
    "source": "Source", "SS": "SS", "df": "df", "MS": "MS", "F": "F", "p": "p",
    "group": "Group", "diff": "Difference", "statistic": "Statistic",
    "ciLow": "CI low", "ciHigh": "CI high", "significant": "Significant",
    "i": "i", "j": "j",
}


def from_stats_table(
    records: Sequence[Mapping[str, Any]],
    *,
    title: str,
    section_title: str = "Results",
    columns: Sequence[str] | None = None,
    caption: str | None = None,
    source_refs: Sequence[Mapping[str, Any]] | None = None,
) -> ReportSheet:
    """Build a report from a list of uniform row-dicts (ANOVA, post-hoc, ...).

    ``columns`` orders the dict keys to show; by default it uses every key of
    every record in first-seen order (rows of different shapes, such as an
    ANOVA row and its post-hoc rows, share one table), relabeled via a small
    known-key map. A record key that is not a column is refused: its cell would
    be dropped from the report without a word.
    """
    if not records:
        raise ValueError("from_stats_table needs at least one record")
    if columns is None:
        keys = list(dict.fromkeys(k for rec in records for k in rec))
    else:
        keys = list(columns)
        lost = list(dict.fromkeys(k for rec in records for k in rec if k not in keys))
        if lost:
            raise ValueError(
                f"report rows carry keys that are not columns and would be dropped: {lost}"
            )
    headers = [_STATS_COLUMNS.get(k, k) for k in keys]
    rows = [[rec.get(k) for k in keys] for rec in records]
    return ReportSheet(
        title=title,
        sections=(section(section_title, [table_block(headers, rows, caption=caption)]),),
        source_refs=tuple(dict(r) for r in (source_refs or ())),
    )


def from_table(
    columns: Sequence[str],
    rows: Sequence[Sequence[Any]],
    *,
    title: str,
    section_title: str = "Results",
    caption: str | None = None,
    source_refs: Sequence[Mapping[str, Any]] | None = None,
) -> ReportSheet:
    """Build a report from a header row and rows of cells, exactly as given.

    The records path (:func:`from_stats_table`) keys every cell by its column
    name, so two columns with the same heading (or two blank ones) collapse
    into one and the second repeats the first's value. A saved result table
    can have such headings; this path keeps every cell where it was.
    """
    if not columns:
        raise ValueError("from_table needs at least one column")
    if not rows:
        raise ValueError("from_table needs at least one row")
    headers = [_STATS_COLUMNS.get(str(c), str(c)) if str(c) else "row" for c in columns]
    return ReportSheet(
        title=title,
        sections=(section(section_title, [table_block(headers, rows, caption=caption)]),),
        source_refs=tuple(dict(r) for r in (source_refs or ())),
    )


def from_anova(
    result: Mapping[str, Any],
    *,
    title: str = "ANOVA",
    source_refs: Sequence[Mapping[str, Any]] | None = None,
) -> ReportSheet:
    """Build a report from any ANOVA result dict carrying a ``table`` key."""
    table = result.get("table")
    if not table:
        raise ValueError("from_anova needs a result with a non-empty 'table'")
    return from_stats_table(
        table, title=title, section_title="ANOVA table",
        columns=["source", "SS", "df", "MS", "F", "p"],
        source_refs=source_refs,
    )


def from_integrate(
    result: Mapping[str, Any],
    *,
    title: str = "Peak integration",
    source_refs: Sequence[Mapping[str, Any]] | None = None,
) -> ReportSheet:
    """Build a report from a ``calc.peak_integrate.integrate_peaks`` result.

    Optional ``xUnit`` / ``yUnit`` in ``result`` head the columns with the
    integrated axes' units (area is x times y), as the peak-fit tables do.
    """
    peaks = list(result.get("peaks", []))
    if not peaks:
        raise ValueError("from_integrate needs a result with peaks")
    xu = str(result.get("xUnit") or "").strip()
    yu = str(result.get("yUnit") or "").strip()
    unit = {"Region": xu, "Centroid": xu, "Position": xu, "FWHM": xu, "Height": yu,
            "Area": f"{xu}·{yu}" if xu and yu else ""}
    base = ["Region", "Area", "% area", "Centroid", "Height", "Position", "FWHM"]
    cols = [f"{c} ({unit[c]})" if unit.get(c) else c for c in base]
    rows = []
    for i, pk in enumerate(peaks, start=1):
        region = pk.get("region")
        region_str = f"{region[0]:g}–{region[1]:g}" if isinstance(region, list) else i
        rows.append([
            region_str, pk.get("area"), pk.get("area_pct"), pk.get("centroid"),
            pk.get("height"), pk.get("position"), pk.get("fwhm"),
        ])
    caption = f"{len(peaks)} region(s), {result.get('baseline')} baseline"
    total = _finite(result.get("total_area"))
    total_text = _NONE if total is None else format(total, ".6g")
    if unit["Area"]:
        total_text += f" {unit['Area']}"
    blocks = [
        table_block(cols, rows, caption=caption),
        text_block(f"Total net area: {total_text}"),
    ]
    return ReportSheet(
        title=title,
        sections=(section("Integration", blocks),),
        source_refs=tuple(dict(r) for r in (source_refs or ())),
    )


def from_batch_integrate(
    result: Mapping[str, Any],
    *,
    title: str = "Batch peak integration",
    source_refs: Sequence[Mapping[str, Any]] | None = None,
) -> ReportSheet:
    """Build a report from a ``calc.peak_batch.batch_integrate_peaks`` result.

    The area matrix (spectrum x region) becomes a trend table — one row per
    spectrum, one column per region — plus per-spectrum alignment shift.
    """
    results = list(result.get("results", []))
    regions = list(result.get("regions", []))
    if not results or not regions:
        raise ValueError("from_batch_integrate needs results and regions")
    area_m = result.get("area_matrix", [])
    region_cols = [f"{r[0]:g}–{r[1]:g}" for r in regions]
    header = ["Spectrum", *(["Shift (samples)"] if result.get("aligned") else []), *region_cols]
    rows = []
    for i, row in enumerate(results):
        cells: list[Any] = [row.get("label", i)]
        if result.get("aligned"):
            unaligned = row.get("aligned") is False
            cells.append("not aligned" if unaligned else row.get("shift_samples"))
        cells.extend(area_m[i] if i < len(area_m) else [None] * len(regions))
        rows.append(cells)
    n_failed = result.get("n_failed", 0)
    caption = f"{len(results)} spectra × {len(regions)} region(s)"
    if n_failed:
        caption += f" ({n_failed} failed)"
    # A spectrum that failed shows blank areas; say why, or the blanks read as zero-width peaks.
    blocks = [table_block(header, rows, caption=caption)]
    blocks.extend(
        text_block(f"Spectrum {row.get('label', i)}: {row['error']}")
        for i, row in enumerate(results) if row.get("error")
    )
    return ReportSheet(
        title=title,
        sections=(section("Area trends", blocks),),
        source_refs=tuple(dict(r) for r in (source_refs or ())),
    )
