# Curve Fitting

The **Curve fit** tool fits a model to a column of the active worksheet and
reports parameters with uncertainties, goodness of fit, residual
diagnostics and confidence/prediction bands. Open it from
**Analyze ▸ Fit ▸ Curve fit…** (single key **F**, or **Ctrl+K** and type
"curve fit"). It docks beside the plot and has three tabs:

| Tab | What lives there |
|---|---|
| **Setup** | input line, **Fit range**, preset bar, weighting, start values and bounds, an optional **By** column |
| **Results** | parameter table, residual plots, Find X / Y, bands, fit report, output to worksheet |
| **Advanced** | batch fit, compare models, ODR / York line, robust fit, piecewise / convolution / ODE fits, model scan, standard curve, bumps engine |

The model picker and a **Global fit** toggle sit in the header above the
tabs. Pressing **Fit** switches to Results.

See also [[Analysis-Tools]] for peaks and baselines (multi-peak fitting has
its own tool) and [[Workspaces-and-Reproducibility]] for how fits are saved
and recalculated.

## Models

Pick a model from the grouped list. Groups follow Origin's Fitting Function
Organizer (Peak, Exponential, Growth/Sigmoidal, Polynomial, Power, Waveform,
Hyperbola, Logarithm, Rational and others), followed by quantized's own
physics models.

| Family | Examples |
|---|---|
| Linear / polynomial | Linear, Quadratic, Cubic, Poly 4 to Poly 8, Proportional |
| Decay / growth | Exponential Decay, Stretched Exponential, Bi-exponential, VFT, Saturation Growth |
| Peaks | Gaussian, Lorentzian, Pseudo-Voigt, Voigt, Gauss, GaussAmp, Lorentz, PsdVoigt1/2, LogNormal |
| Sigmoid / dose-response | Logistic, Tanh, Boltzmann, Hill, DoseResp, SGompertz, Richards |
| Magnetic | Curie-Weiss, Bloch T^3/2, Langevin, Brillouin, Stoner-Wohlfarth |
| Thermal | Arrhenius, Debye, Einstein, Debye+Einstein, Langmuir |
| Hysteresis | Tanh Hysteresis, Two-Component (F+P), Approach to Saturation, Langevin + Background |

- The **MATLAB-parity** models are golden-tested against the original
  toolbox. The **Origin built-in** functions use Origin's names, parameter
  order, formulas and default bounds, so a parameter table reads the same as
  one fitted in Origin.
- Origin functions that clash with a parity name carry an "(Origin)" suffix,
  for example **Logistic (Origin)**.
- Plugins can register more models ([[Plugins]]).
- The full list, formulas, bounds, and per-model notes live in
  [docs/fit_models.md](https://github.com/pquarterman17/quantized/blob/main/docs/fit_models.md).

## Custom equations

Choose **Custom equation…** at the end of the model list and type
`y = a*exp(-x/t) + c`. Parameters are every free identifier in the
equation, in order of first appearance.

- **No `eval`.** The text is tokenized and evaluated by a small safe parser;
  a syntax error is underlined in the field with its column, and a rendered
  equation preview sits underneath.
- Functions include `exp`, `ln`, `sqrt`, `gamma`, `min`, `max`, `heaviside`,
  `step`, `if(cond, a, b)`, `voigt` and the Bessel family (`besselj`,
  `bessely`, `besseli`, `besselk`). `**` is accepted for `^`.
- Leave a starting value blank and it is derived from your data.
- Saved equations appear under **Custom equations** in the picker.

## Starting values, bounds and holds

- **Auto-guess** computes data-driven starts for every registry model (peak
  and sigmoid shapes, decays, Origin functions by variable projection).
- Under **Start values & bounds** each parameter has a start, a lower and
  upper bound (blank means unbounded or automatic), and a **hold** checkbox
  that fixes it at its start value.
- Tick **Preview initial guess on the plot** to see the model at the
  current starts as a dotted line before fitting; the arrows nudge a start
  by 1 % or 10 %.
- **Weighting**: None, Y error column, Poisson (√N), Manual error column, or
  **Direct (weight column)**. "Scale errors with √(reduced χ²)" is on by
  default, as in Origin; turn it off to treat error bars as absolute.
- **Constraints.** Linking parameters is done through **Global fit** (below)
  and held parameters.

## Subset range

Every analysis can run on a subset. Curve fit's **Fit range** section (header
always states it: "all data", "X 2.5 – 7", "rows 20 – 85") accepts X values
or worksheet rows, a drag on the plot, or buttons for the visible range.
Nothing is applied until you choose it, a reopened tool starts on all data,
and a saved result records the range it used. The rules are shared by Peaks,
Baseline, signal tools, hysteresis and the statistics tools; the full
contract is
[docs/analysis_range_contract.md](https://github.com/pquarterman17/quantized/blob/main/docs/analysis_range_contract.md).

## Fit variants

| Variant | Where | Notes |
|---|---|---|
| **Global fit** | header toggle | one model (or a model per series) across several series; tick **shared** to fit one value for all, **hold** to fix. **Compare datasets** runs an extra-sum-of-squares F-test: do shared parameters fit every series? |
| **Batch fit** | Advanced | same model on many worksheets; optionally start each fit from the previous result; plot a fitted parameter against temperature, field or the number in each sheet's name; summary worksheet |
| **By** | Setup | one fit per level of a categorical column |
| **ODR / York** | Advanced (needs an X-error column) | straight-line fit with errors in X and Y, orthogonal distance or York's per-point weighting, reports MSWD |
| **Robust / quantile** | Advanced | soft-L1, Huber, Cauchy, Tukey bisquare losses; quantile regression |
| **Piecewise, convolution, ODE** | Advanced | breakpoints by least squares; model convolved with an instrument function; built-in ODE models |
| **Compare models** | Advanced | fit several models to one selection and compare |
| **Model scan** | Advanced | fit many models and **rank by AICc**; the default scan skips slow families, name any model to include it |
| **Standard curve** | Advanced | fit plotted standards and read unknowns off the curve |

## Reading the result

- **Parameter table** with ± errors; **Copy**, **Copy MD**, **→ Report**.
- **Residual plots**: residual vs X, residual vs fitted, histogram and normal
  Q-Q of the residuals.
- **Diagnostics**: n / k, R², adjusted R², reduced χ², RMSE, AIC, AICc, BIC,
  Durbin–Watson, a runs test, skewness and excess kurtosis (G2).
- **Bands**: tick the confidence band and optionally the wider prediction
  band at a chosen level.
- **Find X / Y**: evaluate the fit at an X or invert it for a Y.
- **Result on graph** adds the equation and parameters as a text annotation
  (plain text or LaTeX).
- **Output to worksheet** writes fitted Y, residuals, and (to a result
  worksheet) confidence and prediction limits.
- **Corner plot…** bootstraps the fit and exports pairwise parameter
  uncertainties.

### What the statistics mean

Definitions and every departure from the MATLAB toolbox are in
[docs/fitting_statistics.md](https://github.com/pquarterman17/quantized/blob/main/docs/fitting_statistics.md).
In short:

- **Parameter errors** default to `(JᵀWJ)⁻¹·s²` from the model Jacobian,
  matching Origin and scipy. A Hessian-based estimate (MATLAB's) is also
  returned.
- **Weights** are `1/dy²`, or the weight column as given. With error scaling
  on, `s²` is the reduced χ²; off, error bars are absolute.
- **RMSE** and **SSR** are unweighted and in y units. **χ²** is the
  minimised weighted objective.
- **AIC/AICc/BIC** use the Gaussian log-likelihood, including the
  `½Σ ln w` term for weighted fits, so the Diagnostics panel and the fit
  summary agree. **Adjusted R²** uses `n − p`, as Origin and statsmodels do.
- **Bands** are `ŷ ± t·√var` with the t quantile at `n − k` degrees of
  freedom; a weighted fit's prediction band follows the error bars.
- Fits saved before the statistics rework keep their old numbers; the result
  overview names the set in use and **Update statistics** recomputes it.

## Reports, sessions and recalculation

- **Fit report** (Results tab): choose the confidence level, copy the
  parameter table or whole report, save a CSV, or press **Report sheet** to
  write it as a worksheet. Pressing it again updates the same sheet in
  place; an edited sheet is never overwritten.
- **Presets**: the preset bar over Setup stores and restores whole fit
  setups.
- **Sessions**: closing the window only hides it; the fit, its curve and its
  recipe stay with the worksheet and the project, so auto re-fit keeps
  working. **Remove fit** is the explicit, undoable delete. An imported
  `.opju` can list its saved fits and reopen one in Curve fit with its start
  values ([[Origin-Interop]]).
- **Recalculation**: when the data, weighting or settings change, results are
  marked **Out of date** and "→ Report", bands and output wait for a new fit.
  **Data ▸ Recalculation ▸ Recalc mode** cycles Auto, Manual and None;
  **Recalculate now** reruns on demand.
- **Line of fit, LOWESS and density ellipse** overlays for any plot are in
  the Inspector's **Fit overlays** card.

## Optional engine: bumps and DREAM

Install the extra (the desktop installer already includes it):

```bash
pip install "quantized-lab[bumps]"
```

In **Advanced ▸ Engine**, pick `bumps — amoeba`, `Levenberg-Marquardt`,
`differential evolution`, or `DREAM (posterior)`. The default
**Parity** engine is the golden-tested fitter. DREAM sampling runs as a
**background job** with progress and **Cancel** (samples, burn and
population are editable) and reports posterior 68 % intervals instead of
Hessian estimates. The same engine backs the reflectivity uncertainty
workflow ([[Analysis-Tools]]).
