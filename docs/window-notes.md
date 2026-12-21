# Window notes

Each analysis window keeps its status facts as short chips and its warnings as one sentence. The explanations that used to sit in the window live here, and in the in-app Help (the ? button in the window title bar), which carries the same text. `frontend/src/lib/windowHelp.ts` is the in-app copy; a test keeps the two in step.

## Reflectivity

### Residual plot

The residual is (R fit − R) / dR when the fit is weighted by dR, or log10 R fit − log10 R with log weighting. Zooming Q in either the data or the residual panel zooms both; the SLD profile has its own depth axis.

### Fit curves

The fitted curve of channel 1 is overlaid on its dataset; the fit curves added to the Library hold every channel and the SLD profile.

### Parameter correlation

Large |r| means the posterior lets two parameters trade off. It is a model-identifiability warning, not evidence that one parameter causes the other. A matrix too large for the inline grid is copied or exported whole instead.

### Saved fit: Apply and Restore fit setup

When Apply is unavailable, Restore fit setup loads the layer model this fit ran on.

### Mixture of two stacks

The second stack covers the share mix.fraction of the beam footprint and the first stack the rest. Parameters starting with B. belong to the second stack; its substrate and incident medium are tied to the first stack's until you change the tie. The second stack takes flat layers only: graded layers are not offered here, and a graded layer of the first stack is copied as a flat layer.

## Small-angle scattering

### Result conditions

The result shows the Q unit it was read in and how it was smeared. "Smeared: dQ": the model is averaged over the Gaussian resolution of each point (the dQ column). "Smeared: dQl": it is averaged over the slit length of USANS data, so the result is for the sample; the plot is the slit-smeared curve, not a desmeared one, and the slit width is not used. "Not smeared": no resolution column was picked, so the model is compared with the data as if the instrument were perfect. The power law and the model fit are smeared; Guinier and the derived plots use the data as measured. When no errors were given, the ± comes from the scatter of the points about the line (chip "± from scatter"). The same models in Curve fit (category SANS) are smeared by the X uncertainty bound to the data, or by a column named dQl.

### Q unit assumed

When the Q column gives no unit, Q is assumed to be in the unit shown in the window. Check it: the radius comes out in its inverse.

### Input conditions

Without an intensity unit none is stated in the results. Without an error column ("Unweighted") every point counts alike on the log scale, and the errors in the results come from the scatter of the points.

## Magnetometry

### Isotherms tab

Each worksheet selected in the Library (active one first) is one M(H) isotherm of the chosen response, read on its own declared field axis and converted to one unit. Use one monotonic branch from zero field. ΔS_M(T) is the Maxwell relation between adjacent isotherms (trapezoid integral from 0 to the chosen maximum field); the relative cooling power uses the half-maximum width and carries no ±. For the Arrott plot, isotherms are fitted as M^(1/β) against (H/M)^(1/γ) over the field window (mean-field β = 0.5, γ = 1 by default; exponents are inputs, never fitted), and Tc is where the intercept changes sign. A ± appears only when every worksheet has one committed symmetric M uncertainty column: it is a first-order (linear) propagation of the per-point uncertainty, with points independent and field and temperature exact. Otherwise no ± is shown. Settings are provisional.

### Derived quantities tab

Moment per formula unit: Bohr magnetons per formula unit from a per-mass (emu/g) or total (emu) moment, as a new worksheet. It needs the molar mass, and the sample mass for a total moment; a per-volume response needs a density and is refused. Susceptibility: χ = M / H from the selected response, as a new worksheet with its uncertainty propagated. A per-volume response cannot become per mass or per mole without a density, so that is refused rather than guessed. This is the DC (secant) susceptibility M / H, not dM/dH; the field column is read as the applied field (a tesla column as μ0H) with no demagnetization correction, and rows with |H| under 1 Oe are flagged (provisional) because M / H blows up near zero field.

### Transition tab

Finds the transition temperature of the chosen response against temperature, with an error. A warming and a cooling sweep in one file are analysed separately. A curve with no transition, one at the edge of the data, or two of similar size gets no number. Tc from M(H) isotherms (Arrott plot) is in the Isotherms tab.

### Curie-Weiss tab

Fits 1/χ against temperature and creates an editable inverse-susceptibility worksheet. The effective moment requires molar χ in cm³/mol. The fit window defaults to the upper 40 % of the temperature span (at least three rows); adjust it to the visibly linear paramagnetic region.

### Normalization tab

Apply never edits the imported data: it writes a new dataset whose provenance records every input with its entered unit and canonical value, the basis, the output unit and the formula.

### Saved sample profiles

A saved profile is only ever applied when you load it from the saved-profiles row.

### Demagnetization tab

The applied N is shown with its 4πN value, and the geometry factor is treated as exact. Magnetization must already be normalized by sample volume.

### Compare tab

Overlays the worksheets selected in the Library as one worksheet of X, Y pairs, matching each by the response name against its own X axis (a declared field or temperature, the same kind in every worksheet). Every series is converted to the units of the active worksheet; nothing is resampled, so a loop keeps its order. Only committed Y uncertainty is carried.

## Curve measurements

### Levels, crossings and comparison

Both curves of a comparison are read as drawn (straight lines between points) and compared where their X ranges overlap. Left empty, the low (base) and high (top) levels are the IEEE Std 181-2011 histogram state levels: the fullest bin of the lower and of the upper half of a 100-bin histogram of Y (the median of that bin's samples), so noise, spikes and the edge itself do not move them. A trace with no clear two-level shape (a ramp, a pure exponential, an oscillation) is refused with a reason rather than guessed; type the level to measure it anyway. The two percentages (10 / 90 %, or 20 / 80 %) are fractions of the step height above the low level. Noise makes a step cross a level several times: each level's time is the median of those crossings inside the transition, so the rise time is not biased short. With a dead band the curve counts as above the level only once it is more than that far over it, and below only once it is that far under, so noise near the level gives one crossing, not a burst. A plateau result saved with the band estimate keeps its numbers as saved; re-measure it with state levels to update them.

## Curve fit

### Parameter table on the graph

Parameters ± errors go in a table on the current graph (move or resize it there). It is a snapshot of this fit: re-running the fit does not change it, so press Update table afterwards. It never sits on text; in an export with no clear room it leaves out the R² or χ² rows the fit label already prints.

### Weighting

With weighting "None" the fit uses equal weights and ignores a Y uncertainty column on the plot; choose "Y error column" to weight by it. When the column cannot weight the fit, the reason is shown and equal weights are used.

### Fit did not converge

When a fit does not converge its parameters and statistics may be unreliable. Adjust the model, starting values, bounds, or fit range and try again.

### AIC

AIC = 2k − 2 ln L, with the Gaussian likelihood taken on the fit's weighted χ²; it is the same value the fit reports.

## Statistical tests

### Control chart targets

The defaults are provisional. A blank target or sigma is estimated from this same data, which a real shift inflates; set both from an in-control baseline for a true monitoring chart. Blank spec limits take the limits recorded on the data column; type a value to override.

### Frozen control limits

A frozen limit set is applied to every point as Phase II and nothing is recomputed; switch the baseline to Phase II to apply it.

## SIMS depth profile

### Batch processing

The preview uses the Profile above. Every profile is checked first, and any warnings on the others are shown for review before anything is created. Each output is new; the originals stay unchanged.

### Align

Depths come from the Region tab's measures over each profile's whole depth range; a profile with no peak or junction, a missing species or a different depth unit refuses. The combined worksheet is provisional.

### Decade offsets

Each series is drawn at y × 10^k, k decades up on a log axis. The data are unchanged.

### Subtract background

Each other species' mean in the region is subtracted (the region in depth, after calibration, when calibration is on). The normalization reference is always left alone.

### Region measures

Integral: trapezoid over the samples inside the region, not extrapolated to its edges; an areal dose only when the values are a volume concentration and x is a depth. Mean: point average. Junction: first falling threshold crossing at or beyond the species' own peak depth (metallurgical-junction convention), interpolated between samples.

## XRD reductions

### Williamson-Hall batch

Each worksheet uses its published included peaks and recorded wavelength, with the K factor and instrument broadening shown in the chips. When a 2θ window is set, only peaks inside it are fitted, and a worksheet left with fewer than 2 peaks is refused.

### Built-in phase and match

The built-in phase, and this section's λ, tolerance and peaks, are not saved in presets. Match ranks the built-in phases and the reference patterns on the plot against the peaks (positions, and intensities where a pattern has them).

### Reference pattern import

Import only a trusted 2θ/intensity stick pattern (CSV, TSV, XY or text). Importing it does not change the raw data.

### Phase match figure of merit

FOM = peaks explained × strong lines observed × mean of position (and intensity) agreement; the definition is provisional. Built-in phases carry no intensities; a pattern without λ is assumed to share the scan's.

## Fit Model

### Save predicted columns

The new worksheet holds the predicted values (and the options below), one row per fitted row, keyed by the worksheet row number. The prediction formula is stored in its metadata as text.

### Pairwise comparison

With the Student method the p values are not adjusted for the number of pairs; the other methods adjust p values and intervals for all pairs.

## Baseline

### Batch rows

Excluded and filtered-out rows are left out of the batch table, the single Estimate and "Apply to N selected" alike; a baseline range, when set, narrows all three.

## Power and sample size

### Exact test

The exact test is discrete, so its power is not monotone in n: a larger n can have less power. Sample-size and detectable-effect answers are for the n they state.

## Hysteresis

### Several loops in one worksheet

Each loop is analysed on its own rows. A single Hc / Mr / Ms for the whole file would pair branches of different loops, so none is shown.

### Trend figures

The sweep variable for trend figures is always chosen explicitly; worksheet names are never interpreted as values.

## Surface fit

### Batch fit

The batch fits each worksheet's selected X, Y and Z columns with this model and these bounds; start values are estimated for each worksheet.

### Data for a surface fit

A surface fit needs a dataset with at least three columns: the X axis plus two channels, such as a map or a long-form X, Y, Z table.

## Optical gap

### Signal and fit range

The gap does not depend on the scale of α, so absorbance works as is; give a thickness to put α in 1/cm. For transmittance α = −ln(T) / d; use a reflection-corrected T when reflection is not negligible. Leave the fit range empty to detect the straight section of the edge; for the best gap, choose the window by eye on the plot.

### Batch

The batch applies this X unit, signal, transition and fit window to each worksheet's selected X and Y.

## Peak analyzer

### Model setup

Blank min/max means open: widths stay positive and η stays in [0, 1].

## Find peaks

### Editing peaks

While editing, click the plot to add a peak and click a peak marker to remove it. Press Esc to stop.

## Find in project

### What is searched

Search covers every dataset, including columns, notes and text cells inside datasets you do not have open.

## Reflectometry

### Layout

The data and model are on top and the SLD profile below. A refl1d -refl.dat file is paired with its -profile.dat file.
