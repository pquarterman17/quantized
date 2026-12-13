# Analysis Tools

Everything under the **Analyze** menu except curve fitting (see
[[Curve Fitting|Curve-Fitting]]). The menu is grouped into flyouts:

| Flyout | Contents |
|---|---|
| **Fit** | Curve fit, Surface fit, Map stack fit, Ellipse fit |
| **Transform & signal** | Signal processing, Derivative / Integrate / Smooth / FFT / Filter quick entries, Average multiple curves, Map operations, Map gridding, Math extras, SIMS depth profile |
| **Spectroscopy & magnetometry** | Hysteresis analysis, Magnetometry tools, Optical gap (Tauc), SIMS |
| **Peaks & baseline** | Find peaks, Peak analyzer, Baseline / background, Curve measurements, Spectroscopy extras, Map analysis |
| **XRD & reflectivity** | Williamson-Hall, Pawley, XRD reference pattern, Film thickness (FFT), Reflectivity FFT, Reflectivity model, Reflectometry view, RSM analysis, ROI cuts |
| **Statistics** | Distribution, Multivariate, Variability chart, Test chooser, Statistical tests, Power analysis, Probability calculator, Outlier screening, Time series, Fit Y by X, Fit model, Profiler, Design of experiments |
| **Quality & reliability** | Control chart, Process capability, Life distribution |
| **Normalize** | peak = 1, 0 to 1, Z-score, area = 1, reference |

The menu also lists **Recent analyses** and **Open results (N)** for the
active worksheet, and **Analysis Center…** browses every tool and saved
result. In the window layout, the **Analysis window** lists the same tools
for the focused dataset and marks the ones that suit its technique.

Common behaviour across tools:

- Each tool states its **input line** ("sheet · X · Y · N of M rows · range")
  and leaves excluded or filtered rows out unless it says otherwise.
- Each tool has its own **subset range** and a **preset bar**
  ([contract](https://github.com/pquarterman17/quantized/blob/main/docs/analysis_range_contract.md)).
- Results are saved to the Library, say **Out of date** when their source
  changes, and can be reopened. See
  [[Workspaces & Reproducibility|Workspaces-and-Reproducibility]].
- Theory notes (formulas, sign conventions, worked examples) are in
  [docs/theory](https://github.com/pquarterman17/quantized/tree/main/docs/theory):
  [XRD](https://github.com/pquarterman17/quantized/blob/main/docs/theory/xrd.md),
  [transport](https://github.com/pquarterman17/quantized/blob/main/docs/theory/transport.md),
  [thin films](https://github.com/pquarterman17/quantized/blob/main/docs/theory/thin_films.md),
  [constants](https://github.com/pquarterman17/quantized/blob/main/docs/theory/constants.md),
  [averaging, error bars, signal operations](https://github.com/pquarterman17/quantized/blob/main/docs/theory/analysis.md).

## Peaks

- **Find peaks…** (**P**): robust detection with SNR threshold, minimum
  prominence, maximum peaks, minimum separation and width limits. Finders:
  *Residual* (default), *1st derivative zero crossings*, *2nd derivative
  minima*. Fit the candidates with **Fit all together** (shared background,
  optional **Constrain centers**) or **Fit each**; shapes are Lorentzian,
  Gaussian, Pseudo-Voigt, Split Pearson VII and TCH-pV, with independent,
  shared-FWHM or shared-FWHM+η widths. The table has a d (Å) column on 2θ
  axes and exports to CSV.
- **Peak analyzer…**: a five-step wizard (**Range & baseline**, **Find
  peaks**, **Model**, **Fit & review**, **Report**) with a batch mode, saved
  recipes and a peak table that publishes to the Library. Peak shapes and
  ties (equal, offset, ratio, area ratio, for doublets) are described in
  [fit_models.md](https://github.com/pquarterman17/quantized/blob/main/docs/fit_models.md).
- **Batch integrate…** and **Align to peak…** (buttons in the Peaks panel)
  integrate windows across many datasets and align spectra on a peak.
- XRD indexing: match peaks to built-in phases (Si, Au, MgO, SrTiO₃ and
  others) or an imported reference pattern, and label peaks with
  `{phase}` / `{hkl}`. Tutorial:
  [XRD peaks to publication](https://github.com/pquarterman17/quantized/blob/main/docs/tutorials/xrd-peaks-to-publication.md).
- **Curve measurements…**: curve intersections, level crossings with a dead
  band, rise and fall time. **Spectroscopy extras…**: Fourier
  self-deconvolution, 2-D (Noda) correlation, peak or edge onset.
  **Map analysis…**: 2-D peak finding and ROI volume.

## Baselines

**Analyze ▸ Peaks & baseline ▸ Baseline / background…** estimates and
subtracts a background; **Apply to N selected** runs one baseline over many
spectra as one undo step.

| Method | Notes |
|---|---|
| Asymmetric least squares (ALS) | smoothness and asymmetry knobs |
| Modified polynomial | polynomial order |
| SNIP | clipping window in x units |
| Rolling ball | radius |
| Shirley (XPS/XAS) | step backgrounds |
| XRD low-angle (1/x) | small-angle rise |
| Anchor points | click anchors; pchip, linear or spline interpolation |
| Fit from region | box on the plot |
| Linear, Quadratic, Polynomial (n) | simple trends |

Rows outside a chosen range, and excluded rows, are left blank in the
output column.

## XRD

- **Williamson-Hall…**: crystallite size and microstrain from peak widths;
  saves a durable result with the exact peak inputs.
- **Pawley refinement…**: powder unit cell from the whole pattern.
- **XRD reference pattern…**: import a stick pattern, overlay it, and
  **Match phases**.
- **Film thickness (FFT)…**: Kiessig-fringe frequency to thickness.
- **RSM analysis (strain · relaxation)…** and **ROI cuts (box / sector)…**:
  locate substrate and film peaks in a reciprocal-space map (Q-space or
  angle space), cut radial and transverse profiles, and compute strain and
  relaxation. Walk-through:
  [RSM tutorial](https://github.com/pquarterman17/quantized/blob/main/docs/tutorials/rsm-analysis-workflow.md).

## Reflectivity

- **Reflectivity model…** has two modes sharing one layer stack: **Model**
  simulates R(Q) and the SLD depth profile (Parratt recursion, SLD presets);
  **Fit** fits X-ray or polarised-neutron data, keeps durable fit records,
  and estimates posterior uncertainty with **DREAM** (needs the `bumps`
  extra; see [[Curve Fitting|Curve-Fitting]]). Posterior diagnostics include
  correlation heatmaps and ranked parameter trade-offs.
- **Reflectometry view…**: measured vs modelled reflectivity beside the SLD
  profile.
- **Reflectivity FFT…**: Kiessig thicknesses and superlattice harmonics.
- Tutorial:
  [reflectivity fit workbench](https://github.com/pquarterman17/quantized/blob/main/docs/tutorials/reflectivity-fit-workbench.md).

## Magnetometry and hysteresis

**Analyze ▸ Spectroscopy & magnetometry ▸ Magnetometry tools…** has tabs:

| Tab | Does |
|---|---|
| **Background** | subtract a background: M(T) high-temperature tail or M(H) loop (auto-detected) |
| **Units** | emu, A·m², per mass, per volume, per mole, with explicit sample context |
| **Internal field** | demagnetization correction (applied-field error propagated) |
| **Curie–Weiss** | fit χ(T) or M(T) in the Curie-Weiss regime |
| **Compare** | overlay several M(T) or M(H) sheets in common units |
| **Derived** | susceptibility χ = M/H and μB per formula unit, with propagated uncertainty |
| **Isotherms** | ΔS_M(T) (Maxwell relation) and Arrott plots from several M(H) sheets |

**Hysteresis analysis…** (**Y**) extracts coercivity, remanence, saturation,
squareness, loop area and the switching-field distribution, can subtract the
high-field background and centre the loop, and has a **By** column mode and a
comparison across sheets. **Optical gap (Tauc plot)…** finds a band gap from
absorption spectra.

## Relaxation and transport

- **Relaxation**: fit the **Arrhenius** and **VFT** models in
  [[Curve Fitting|Curve-Fitting]]; a batch fit followed by **parameter vs X**
  plots τ against temperature, and the reciprocal (1/T) axis gives an
  Arrhenius plot.
- **Transport**: sheet resistance, resistivity, mobility and Hall-effect
  calculators live in **Tools ▸ Calculators…** (Electrical tab); see
  [[DiraCulator]] and the
  [transport theory note](https://github.com/pquarterman17/quantized/blob/main/docs/theory/transport.md).

## Signal processing

**Analyze ▸ Transform & signal ▸ Signal processing…** previews, saves and
creates linked outputs (they recalculate when the source changes). Operations:

- Smooth (moving average, Gaussian, Savitzky-Golay), LOWESS, median,
  percentile and binomial smoothing, despike, detrend
- Derivative (first, second, log-log), cumulative integral, normalization
- FFT magnitude / PSD / phase (Hann, Hamming, Blackman, flat-top windows),
  Zoom FFT, inverse FFT, Hilbert envelope, **Spectrogram** (short-time FFT)
- Frequency-domain and IIR filters (Butterworth, Chebyshev I/II, elliptic,
  Bessel), cross-correlation, coherence
- Convolve, Wiener deconvolve, phase unwrap, anti-alias decimation, bin /
  nth-row reduction
- **Wavelets** (CWT scalogram, DWT, smoothing, denoise, reconstruction);
  needs the `wavelets` extra (included in the desktop installer)

**Average multiple curves…** gives mean, SD, SEM and N on a common grid.

## Statistics

- **Distribution…**: histogram, quantiles, descriptive statistics, ranked
  distribution fits and a normality verdict. Descriptive **kurtosis is the
  bias-corrected excess kurtosis (G2)**, matching Excel `KURT`, Origin and
  `scipy.stats.kurtosis(bias=False)`.
- **Test chooser…**: describe your data and get a recommended test with its
  assumptions explained.
- **Statistical tests…**: one workshop with a one-sentence reading next to
  each result table. Groups include Normality, Comparisons (t-tests, ANOVA
  incl. Welch, repeated-measures and two-way, Friedman, post hoc pairwise
  comparisons, Dunnett, Kolmogorov-Smirnov, sign test), Variance,
  Equivalence (TOST) and intervals, Regression and classification
  (multiple, stepwise, logistic, Poisson, partial correlation, ROC / AUC),
  Proportions and counts, Survival (Kaplan-Meier, log-rank, Cox), Quality
  control and Life data.
- **Power analysis…** (power, sample size, detectable effect) and
  **Probability calculator…**.
- **Multivariate…**: correlation heatmap, SPLOM, **PCA** (scree, scores,
  loadings, biplot), **PLS / LDA**, and **Clustering** (k-means and
  hierarchical, dendrogram).
- **Outlier screening…**, **Time series…** (autocorrelation, stationarity,
  decomposition, ARIMA), **Fit Y by X…**, **Fit model…**, **Profiler…**,
  **Variability chart…**, **Design of experiments…**.
- Some methods need the `stats` extra (GLM, survival, ARIMA).
- The default significance level is set in **Preferences ▸ Numbers**.

Plot the results with the [[Statistics Plots|Statistics-Plots]].
