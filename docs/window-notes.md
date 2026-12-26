# Window notes

Each analysis window keeps its status facts as short chips and its warnings as one sentence. The explanations that used to sit in the window live here, and in the in-app Help (the ? button in the window title bar), which carries the same text. `frontend/src/lib/windowHelp.ts` is the in-app copy; a test keeps the two in step.

## Reflectivity

### Residual plot

The residual is (R fit − R) / dR when the fit is weighted by dR, or log10 R fit − log10 R with log weighting. Zooming Q in either the data or the residual panel zooms both; the SLD profile has its own depth axis.

### Fit curves

Overlay on data draws the fitted curve of channel 1 over its dataset; the fit curves added to the Library hold every channel and the SLD profile.

### Parameter correlation

Large |r| means the posterior lets two parameters trade off. It is a model-identifiability warning, not evidence that one parameter causes the other. A matrix too large for the inline grid is copied or exported whole instead.

### Saved fit: Apply and Restore setup

When Apply is unavailable, Restore setup loads the layer model this fit ran on.

### Mixture of two stacks

The second stack covers the share mix.fraction of the beam footprint and the first stack the rest. Parameters starting with B. belong to the second stack; its substrate and incident medium are tied to the first stack's until you delete the constraint that ties them. The second stack takes flat layers only: graded layers are not offered here, and a graded layer of the first stack is copied as a flat layer.

### Project

Switch data sets and cross sections on and off in Data, edit the layers in Sample, press Run fit, which writes the fitted values into the table at once, and read the graphs on the right; Undo goes back one step and Reset to before your first fit.

### Plots

Each data set sits one decade below the last; residuals are fit minus data over dR, one zero line per set, spaced by the offset on the chip.

### Layer model

Rows run from the incident medium at the top to the substrate at the bottom. Tick the box before a number to fit it; an unticked value stays fixed. Click a layer to see one line for each fitted value: the lower limit, a slider and the upper limit. Grey limits are the app's own, taken around the value; typed ones replace them, and both hold the fit. With several data sets each line also says how the value is shared: Same is one value for all of them, Per data set gives each its own, and Groups shares it among the sets with the same letter. Show values for picks the data set whose numbers are shown. An = instead of a box means a constraint sets the value.

### Is a layer needed

Do I need this layer? fits the model again without the layer and compares the two fits. Needed means the data support the layer. Not needed means the fit is as good without it; the layer may still be there, because one thinner than about 10 Å is often beyond what the data can show. Can't tell means the data do not decide. The quick answer weighs the better fit against the extra values. Check thoroughly computes the evidence of both models, which takes 10 to 30 seconds and depends on the limits you set. The limits between the answers come from simulated data, not from a table. A fit that does not describe the data cannot answer the question, so fit well first. Dead layers, a graded layer and a second domain can be asked about in the same way.

### Compare fits

Tick two or more saved fits of the same data to see which is the simplest one the data support. Each fit is fitted again from its own saved values; one that does not come back to its saved chi-squared is left out. As good, but N more fitted values means the extra values bring nothing. Fits of other data, another Q range or another weighting cannot be compared.

### Repeated layers

Layers in a repeat group are written out once per repeat but have one thickness, SLD and roughness each, shared by every repeat, and a fit moves them together. A layer's roughness is the interface above it, so the first layer's roughness is also the interface between one repeat and the next. The top interface of the group takes that same value unless you turn on its own roughness. The count is set by you and never fitted. Turn on Drift when the periods are not identical. The thickness drift is how much thicker the last period is than the first, as a share of the average period, so 2 % means the last is 2 % thicker. The roughness drift is the change in roughness, in Å, from the first period to the last. The first period is the top one (the surface side) and the last is the one nearest the substrate. The values in the table stay the average period. A drift that would make a thickness or roughness negative is refused. Turning Drift off keeps its values.

### Magnetisation angle

The angle is in degrees from the guide field: 0 is along it (the default), 180 against it and 90 across it, and refl1d's thetaM is 270 plus this angle. The data cannot tell an angle from its negative, so keep its bounds on one side of zero.

### Magnetic domains

A magnetic domain is the first stack with its magnetisation scaled and turned as a whole, for the part of the film that is magnetised another way: one size factor from -1 to 1 for every magnetic layer (a negative one reverses it) and one angle from the field (0 along it, 90 across it, -90 to 90), together with the share of the area it covers. Every layer value is tied to the first stack, so the copy follows when you add, remove, move or regroup its layers. The share is bounded to 0 to 0.5, so the two domains cannot trade places, and a freed angle is bounded to 0 to 90 because the mirror image of an angle fits as well. A graded layer cannot be copied.

### Own magnetic profile

A magnetic domain starts as a scaled copy: one factor and one angle for the whole domain. With Own magnetic profile each magnetic layer has its own magnetic SLD and angle in the second domain, with a Fit box, a slider and limits, and a constraint can set them. Thickness, roughness, nuclear SLD and dead layers stay those of the first domain. The values start as the copy had them and are held until you tick them, and values you have set come back if you switch to the copy and return. This form works with one data set. The more values are free, the less the data can fix: fit a few at a time.

### Domain degeneracies

After a fit with two domains the chip lists what the data cannot say. The sign of the angles is not determined, because a stack and its mirror image give the same intensities: bound the angles to one side of zero. At 90 degrees the sign of the moment is not determined either, because a moment and its reverse look the same. A factor of 0 leaves the angle with no effect. With the same size of moment in both domains (a factor of 1 or -1), the share and the two angles cannot all be fitted, because the intensities then depend on the angles only through two averages of cos(angle): fix one angle or let the factor differ from 1; and if the two domains are the same, the share has no effect. With an own magnetic profile the same holds when every layer has the same size of moment in both domains; a layer with no moment leaves its angle with no effect, and a share of 0 leaves the second domain with none. The two stacks can trade places only when the factor is 1 or -1: bound the share to one side of 50 %. The share and an angle move together when the spin-flip intensity, share times sin(angle) squared, fixes mostly one combination of them. No error bar is shown for what is not determined, and the other errors were computed with it held at its fitted value; hover a message for the full sentence.

### Spin channels

Spin ++ and −− are the curves that keep the neutron's spin; in a spin-flip curve the incident spin is the first sign and the outgoing spin the second. The data must be polarisation-corrected: the fit does not model flipper or polariser efficiency.

### Constraints

A constraint sets one parameter from others with an expression, such as L2.thickness = 500 - L1.thickness.

### Fit status

Good or poor says whether the model matches the data; not converged means the optimiser gave up. Starting values or not fitted: the table does not hold the saved fit's values. Click the chip for details.

### DREAM uncertainty

The intervals take the data's error bars (dR) at their word, where the least-squares errors are scaled by the misfit, so multiply an interval's half-width by the factor on the chip to compare them. R-hat above the threshold means the chains have not mixed and those intervals are not trustworthy: raise samples or burn-in and re-estimate. An interval limited by a bound ends at it or spans most of its range: widen the bound, or fix or tie the parameter. A stored estimate keeps intervals and R-hat, not the bands: re-estimate to plot them.

### Fit results

Each data set is drawn a decade below the last; derived parameters follow an expression and have no error bar.

## Small-angle scattering

### Result conditions

The result shows the Q unit it was read in and how it was smeared. "Smeared: dQ": the model is averaged over the Gaussian resolution of each point (the dQ column). "Smeared: dQl": it is averaged over the slit length of USANS data, so the result is for the sample; the graph is the slit-smeared curve, not a desmeared one, and the slit width is not used. "Not smeared": no resolution column was picked, so the model is compared with the data as if the instrument were perfect. The power law and the model fit are smeared; Guinier and the derived plots use the data as measured. When no errors were given, the ± comes from the scatter of the points about the line (chip "± from scatter"). The same models in Curve fit (category SANS) are smeared by the X uncertainty bound to the data, or by a column named dQl.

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

## Crossings and rise time

### Levels, crossings and comparison

Both curves of a comparison are read as drawn (straight lines between points) and compared where their X ranges overlap. Left empty, the low (base) and high (top) levels are the IEEE Std 181-2011 histogram state levels: the fullest bin of the lower and of the upper half of a 100-bin histogram of Y (the median of that bin's samples), so noise, spikes and the edge itself do not move them. A trace with no clear two-level shape (a ramp, a pure exponential, an oscillation) is refused with a reason rather than guessed; type the level to measure it anyway. The two percentages (10 / 90 %, or 20 / 80 %) are fractions of the step height above the low level. Noise makes a step cross a level several times: each level's time is the median of those crossings inside the transition, so the rise time is not biased short. With a dead band the curve counts as above the level only once it is more than that far over it, and below only once it is that far under, so noise near the level gives one crossing, not a burst. A plateau result saved with the band estimate keeps its numbers as saved; re-measure it with state levels to update them.

## Curve fit

### Parameter table on the graph

Parameters ± errors go in a table on the current graph (move or resize it there). It is a snapshot of this fit: re-running the fit does not change it, so press Update table afterwards. It never sits on text; in an export with no clear room it leaves out the R² or χ² rows the fit label already prints.

### Weighting

With weighting "None" the fit uses equal weights and ignores a Y uncertainty column on the graph; choose "Y error column" to weight by it. When the column cannot weight the fit, the reason is shown and equal weights are used.

### Fit did not converge

When a fit does not converge its parameters and statistics may be unreliable. Adjust the model, starting values, bounds, or fit range and try again.

### AIC

AIC = 2k − 2 ln L, with the Gaussian likelihood taken on the fit's weighted χ²; it is the same value the fit reports.

### Fit annotation

The fit annotation is a text box placed over the emptiest corner of the data. Drag, resize or edit it like any annotation; it follows re-fits while this panel is open.

### Initial guess preview

The dotted initial guess curve is a preview of the model at the start values, not a fit. The nudge buttons move a start value by a fine step (‹ ›) or a coarse step (« »), given as a percentage of the value.

### York line fit

York et al. (2004): every point is weighted by its own X and Y error. An MSWD near 1 means the errors explain the scatter.

### Standard curve

The plotted X and Y values are the standards. Type the responses of your unknowns to read their concentrations.

### DREAM convergence

When DREAM does not converge (R-hat of 1.1 or more), the posterior medians and intervals may be unreliable. Increase the sample and burn budget, widen the parameter bounds, or reconsider the model.

## Statistical tests

### Control chart targets

The defaults are provisional. A blank target or sigma is estimated from this same data, which a real shift inflates; set both from an in-control baseline for a true monitoring chart. Blank spec limits take the limits recorded on the data column; type a value to override.

### Frozen control limits

A frozen limit set is applied to every point as Phase II and nothing is recomputed; switch the baseline to Phase II to apply it.

### Seasonal trend

Each season needs at least 2 years; thinner seasons are left out and listed. The seasons are treated as independent: there is no covariance correction for serial correlation between seasons.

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

### Built-in phase

The built-in phase, and this section's λ, tolerance and peaks, are not saved in presets. To find out which phase it is, use Identify phases.

### Reference pattern import

Import only a trusted 2θ/intensity stick pattern (CSV, TSV, XY or text). Importing it does not change the raw data.

### Identify phases: films, substrates and shifts

Textured film matches each phase on one family of planes at a time, so missing lines of other planes are not held against it; such a match measures one lattice spacing and is never more than tentative; a phase with two orientations is listed once for each. The peaks of the chosen substrate and their Kα2, Kβ and tungsten copies are set aside. Tolerance is widened for a peak with a large fitted position error. A shift is refined only when at least three lines match, and is the same for every phase.

### Identify phases: figure of merit and confidence

FOM (0 to 1) = peaks explained × strong reference lines seen × position agreement; intensities can lower it by at most 15 %, because texture makes them unreliable. The definition is provisional. Supported means at least three lines, no rival and no likely coincidence; Ambiguous means other candidates also account for the same peaks within the tolerance. A phase that is not among the candidates cannot be found, and the FOM is not an amount.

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

The gap does not depend on the scale of α, so absorbance works as is; give a thickness to put α in 1/cm. For transmittance α = −ln(T) / d; use a reflection-corrected T when reflection is not negligible. Leave the fit range empty to detect the straight section of the edge; for the best gap, choose the window by eye on the graph.

### Batch

The batch applies this X unit, signal, transition and fit window to each worksheet's selected X and Y.

## Peak analyzer

### Model setup

Blank min/max means open: widths stay positive and η stays in [0, 1].

## Find peaks

### Editing peaks

While editing, click the graph to add a peak and click a peak marker to remove it. Press Esc to stop.

## Find in project

### What is searched

Search covers every dataset, including columns, notes and text cells inside datasets you do not have open.

## Reflectometry

### Layout

The data and model are on top and the SLD profile below. A refl1d -refl.dat file is paired with its -profile.dat file.

## Analysis result

### Result figures

Figures from statistical and result tables are frozen from the saved tables. They remain reproducible if the source changes, and open as ordinary editable Quantized figures. For a fit result, Open plot and Add to report regenerate the fitted curve from the saved model and parameters. Build source figure starts an editable draft from the recorded source curve, and the saved figure keeps the fitted curve on pages and in exports. For a peak-table result, the actions plot the recorded source curve only: the peak table and CSV preserve the fitted values, but a reusable fitted curve is not stored in the result. For other results, figures use the result's recorded output (or source) and channels; Build figure opens an editable draft, and Add to report captures the configured plot.

### Fit statistics and recalculation

A fit saved before the 2026-11 statistics change keeps its original definitions when you Recalculate. Update statistics recomputes it with the current definitions: the fitted values stay the same, but the errors (and, for a weighted fit, RMSE and AIC) change meaning. Values are read live from the source worksheet's saved fit. Recalculate updates this result in place; Edit / Re-fit opens the recorded model and channels.

### Linked results

A fitted peak table result reads its values live from the source worksheet's fitted peak table. Editing or re-fitting updates this result, and deleting the Library item keeps the scientific table. Other results stay linked to their source: Recalculate updates the output in place, while Rerun as new preserves it and creates another result.

### Long tables

Result tables show only the first rows on screen (100 for a snapshot table). Export and Export CSV always include every row, and the full result can be opened to inspect every table.

## Export animation

### Animation formats

Step a saved figure through its By levels, or through several datasets, and export the steps as an animated GIF or APNG, or as a ZIP of PNG frames. No ffmpeg is needed. The number of frames is limited to a fixed maximum shown in the window.

## Batch figure builder

### Mapping checks and names

Repeat one Plot Recipe across several datasets. Quantized checks every mapping first, and incompatible datasets are never silently dropped. Figure names use {dataset} and {recipe}; existing names are numbered and never overwritten.

## Calculators

### Bond angle inputs

Enter fractional coordinates as x y z, as decimals or simple fractions like 1/3. Nearest-image mode applies lattice translations; the result reports those image shifts and flags a genuinely ambiguous (equidistant) image.

### Composition flux ratios

Molar flux ratios are scaled so the smallest is 1. Each source is matched to its first non-oxygen element found in the target.

### Critical thickness models

A blank Burgers vector b uses a_film/√2, which is the assumption of the parity card; enter the Burgers vector of your slip system instead. This is an extension to the parity model above, which is unchanged.

### Oriented mismatch

Compare uses the two reduced in-plane lattices, centering included, with their axes aligned. A rotated or supercell match (for example GaN on c-plane sapphire, √3×√3 R30°) needs the supercell search below. When |mismatch| is above the coherent-growth limit, coherent (fully strained) growth is not physical at that mismatch: the film is likely domain-matched or relaxed, and the strain numbers do not describe it. Try Search supercells for a rotated or multiple-cell match.

### Plane spacing table

The table uses the lattice above. Max hkl is 1 to 10. The 2θ column shows a dash when λ/2d is greater than 1, because that reflection is out of reach at the chosen wavelength.

### Film stack assumptions

The first row sits on the substrate. A blank c means c = a. Each layer matches the in-plane lattice of the one below as grown (cube-on-cube, scalar a); a layer thicker than its Matthews–Blakeslee h_c is shown fully relaxed, a simple limit. h_c uses 60° dislocations with b = a/√2 (FCC-type slip), so for perovskites read it as an order of magnitude. Elasticity is isotropic (ν). CTE is in 10⁻⁶/K; the thermal strain is the clamped film's on cooling to 300 K (a higher-CTE layer ends up tensile). The Reflectivity button opens a new Parratt model (substrate last, nm to Å): an SLD is computed only from a layer's formula and density (X-ray at λ); with either blank it is left unset and flagged there. Interface roughness is not planned here, so it starts at the reflectivity workshop's 3 Å and is marked to fit.

### Stack reciprocal-space positions

Q = 2π/d, as in the RSM workshop. A coherent layer shares the substrate's Qx; a relaxed one sits at its own. A dash means out of reach at this λ or not reachable in that geometry.

### Non-cubic film phases

For a non-cubic film phase, the listed a is its conventional cell's a, which may not be the in-plane repeat the film matches on (orthorhombic and rhombohedral perovskites, for example, match on a pseudocubic ≈ a/√2). The scalar mismatch assumes a cube-on-cube match; check the epitaxial relationship before trusting it.

### Bauer growth-mode criterion

Enter all energies in one unit (for example J/m²); nothing is looked up. Δ = γ_film + γ_int − γ_sub. The ± value is the combined uncertainty on Δ: points within it of a boundary are reported indeterminate. A strain term greater than 0 (a rise of Δ at large thickness) is needed for Stranski-Krastanov growth; a strain term of 0 never shows it.

### History and Favorites

Every calculator result is saved to History, and you can pin the ones you reuse to Favorites.

## SQLite query

### Connection limits

The connection is read-only and accepts SELECT and CTE statements only. There is a 5-second hard timeout, and the path is confined to allowed roots. The database's contents are never modified (a WAL-mode database may gain -wal and -shm sidecar files, which SQLite needs even to read it).

## Design of experiments

### Effects in a fractional design

In a fractional design an effect is the sum of its aliases.

### Blocked designs

The generators (and their products) are confounded with blocks and cannot be estimated. The worksheet gets a Block column, and Analyze design fits Block as a fixed effect.

### Optimal designs

An optimal design picks the runs that maximize det(X'X) for the model, from random starts with a fixed seed (also used to shuffle the run order), and reports the D-efficiency. Give a factor a comma-separated list of levels (for example air, N2, Ar) to make it categorical.

### Center points and run order

Response-surface designs start with the published number of center points (NIST e-Handbook Table 3.28) and two-level designs with none. The run order is randomized, with the seed recorded so a design can be regenerated.

## Figure builder

### Axis overrides

An axis with its own line, tick or opposite-side look (axis popup, Line & ticks) keeps it over the tick direction, tick length and spines set in this panel.

### Apply and Cancel

When editing a saved figure, Apply updates it (or creates and saves a new editable figure for a detached draft). Cancel closes the window; with unpublished changes it first asks whether to keep them (Apply, then close) or discard them. Exporting does not apply them.

### Grouped reference lines

A grouped stick pattern is edited in the graph's Format panel, not in this panel.

## Multi-panel figure

### Saving a page

Export works now. To save this page, first save its unsaved plots as editable figures (the title-bar Save button; hover for which). A page that was never saved is kept in the project file as a draft while this window is open; closing the window asks first, then discards it.

### Filling the page

Click sources in order to fill the page. Library › Panel: side by side only arranges windows on screen; this dialog builds the labelled (a)/(b) export page.

## Fit model

### Leverage plots

A leverage plot shows one effect of the model. The solid line is the fitted effect and the dashed line is no effect. The tighter the points hug the solid line rather than the dashed one, the stronger the effect. The caption gives the effect's Prob > F.

## Fit Y by X

### Sub-test not run: small group

A sub-test such as Tukey HSD or Levene does not run when a group has fewer observations than it needs. Every group needs at least the stated number of observations, and one group has fewer (see n in the group table). Exclude or merge that level to run the test.

### Powers of x cannot rebuild this curve

When X is far from zero (years, timestamps), a polynomial written in powers of x needs coefficients so large that they cancel almost exactly, and rounding makes the equation useless even though the fitted curve is right. The fit is solved in a centred, scaled variable u = (x - x0) / s instead, and the window gives the equation in u with full-precision coefficients. Use that form to reproduce the curve elsewhere.

## Graph browser

### Stepping columns and sheets

Alt+Up and Alt+Down step the plotted column; Alt+Shift steps the sheet. The first step makes the graph a live graph.

### Scrolling the zoomed window

The scroller moves the zoomed window across the data, in the axis' own coordinates: a log axis moves in decades, a reciprocal axis in 1/x, and a probability axis in quantiles. One drag is one Back-view step.

### Picking points

A click picks the nearest point of any plotted curve, and the list names the curve each point came from. Values come from the source rows, with the source row recorded. Masked points cannot be picked.

## Ellipse fit

### Geometric and algebraic fits

The geometric fit minimises the distance from each point to the curve and gives standard errors. The algebraic fit is the quick starting estimate and is biased on short arcs.

### Short arcs and convergence

If the refinement stops before converging, treat the result with care. When the points cover only part of the ellipse, a short arc fits many ellipses almost equally well, so trust the standard errors, not just the fitted values.

## Import with options

### Repeated metadata keys

When the file preamble repeats a metadata key, the last value in the file is used.

### Not a text file

This window reads delimited text saved as UTF-8. A file that holds binary data, such as an instrument's own format, a spreadsheet or an image, has nothing to preview here. Use File > Import data for instrument formats, or export the data as text first.

## Reorder levels

### Display order

Move levels up or down to set the display order used everywhere this column is grouped, faceted, or axis-labeled. The underlying codes never change. For a categorical channel, double-click a name to rename it.

## Map analysis

### Peak finding

The tool finds the brightest local maxima, then fits each with a 2-D peak model. Volume is the model's integral above its background. The threshold is a fraction of the smoothed map's range. An unreadable peak stays in the table, marked failed.

### Worksheets without a map grid

A worksheet of plain X, Y, Z columns has no map grid. Open map in window can draw it, but a map analysis needs a gridded map. Grid it first with Map gridding, then select the new map.

## Map gridding

### Kriging

Ordinary kriging uses the 32 nearest points, and the model is fitted to the empirical variogram. The surface passes through every data point (variance 0 there).

### Shepard options

The radius is a fraction of the data extent; leave it empty to adapt to the local point spacing. With quadratic nodal functions off, the result is the classic modified Shepard value blend.

### Renka-Cline

Renka-Cline is a C1 cubic over a Delaunay triangulation (the Clough-Tocher interpolant). It is not the same as natural neighbour.

### Blank cells and refused input

Cells outside the convex hull of the points stay blank unless you fill them. Fewer than three points, or points on one line, are refused. A log-spaced map is not uniform, so crop and FFT map operations will refuse it.

### Map formula

In a map formula, x and y are each cell's coordinates and z is its value. Operators: + - * / // % ^ **. Constants: pi, e, nan. Functions: sin, cos, exp, log, log10, sqrt, abs, atan2, hypot, min, max. Comparisons, conditionals and column names are refused. The result is a new map; the original is untouched.

### Sampling maps at a location

Bilinear interpolation is used between the four surrounding cells, in the order listed. A location outside a map, or next to a blank cell, gives a blank value for that map, never a guess.

## Map operations

### FFT

The FFT gives a centered spectrum on frequency axes in cycles per axis unit (1/nm for nm axes). It needs evenly spaced axes and no blank cells. Phase is measured from the first cell.

### FFT filter

Radial cutoffs are in reciprocal axis units (the 2-D FFT axes). Edge softness is a Gaussian transition width in the same units; 0 is a hard edge. The map is treated as periodic, so edges can ring. X and Y units must match.

### Image filters

Filter sizes are in pixels (scipy.ndimage). Blank cells are refused. Sobel and Laplacian results are per pixel and unnormalized.

### Wavelet denoise and smooth

Denoise shrinks every detail band (horizontal, vertical, diagonal) of every level, never the approximation. The automatic threshold is sigma x sqrt(2 ln N), with sigma = median |finest diagonal band| / 0.6745 and N the number of cells; a typed threshold is in the map's value unit, and 0 changes nothing. Smooth zeroes the chosen detail levels (1 is the finest). Wavelets need PyWavelets (pip install quantized-lab[wavelets]) and no blank cells.

### Plane subtraction

A least-squares plane is fitted over the finite cells and subtracted. The fitted tilt is recorded on the result.

### Map arithmetic grids

Without interpolation the two maps must be on the same grid; otherwise nothing is created. Cells of A outside B come out blank.

## Map stack fit

### Choosing the stack

A stack needs at least 3 maps on the same grid, for example a series at different temperatures, times or fields. Load them, then open this tool again. Tick the maps of the stack, one per value of the variable.

### Equation and start values

In the equation, x is the variable of each map and every other name is a fitted parameter. The equation is parsed safely and never executed. Leave Start blank to start each pixel from its own auto-guess; blank bounds use the model's own.

### Error and weight maps

Pick, for each ticked map, the map holding its errors or weights (on the same grid). A map named like the layer plus _err, _sigma or d is picked for you when it is the only one; change any pick. A pixel whose error is missing, zero or negative fails and is counted.

## Area, interpolation and solver

### Polygon area

The curve is joined from its last point back to its first by a straight edge. The area is the polygon through the points in order.

### Resampling along a path

The curve is a path in the (X, Y) plane, so X may double back. Points are equal steps of arc length from the first point to the last.

### Smoothing spline

Smoothing 0 passes through every point; above 0 it is the largest allowed sum of squared residuals. Repeated X values are averaged.

### Scattered points to a map

Every row with numbers in all of the chosen columns is one point. The worksheet is recorded as a source of the result. Duplicate points are averaged. Linear leaves points outside the data blank; thin-plate spline extrapolates smoothly (up to 5,000 points).

### Map cross-correlation

Subtracting each map's mean is on by default; off matches Origin's corr2 (plain correlation over the whole-map norms). Blank cells are left out, never an error, and offsets overlapping fewer cells than the smallest overlap are blank in the result. Both maps need the same cell size. The result is a new map of the correlation against the offset, with the peak and its offset in the card.

### Root in a bracket

The expression language is the same as the custom fit: x is the unknown and any other name needs a value above. Every root in the bracket is listed; a jump across a pole is not a root.

### Minimum over a box

Every name in the expression, x included, is a variable and needs bounds. Several starting points are tried from a fixed seed, so a rerun gives the same answer.

### System of equations

Write one equation per line, as lhs = rhs (or an expression meaning = 0). There must be as many equations as unknown names, and each unknown needs a starting value. The tool reports the residual norm and says when it did not converge. Another start can reach another solution.

### Constrained minimisation

A constraint is lhs <= rhs, lhs >= rhs or lhs = rhs. A name with bounds and no starting value starts mid-bounds. The result lists which constraints are active (binding) at the solution.

## Multivariate

### Dendrogram

Leaves are the variables; links inside a group are coloured, links above the dashed cut are grey. A correlation does not depend on scaling.

### Spectra on one X grid

Each selected column is one spectrum on this worksheet's X grid, so the grids match by construction. The server refuses spectra on different grids unless resampling is requested explicitly.

### PLS component count

The bold row is the component count with the smallest cross-validated PRESS. Q² = 1 − PRESS/SST.

### LDA summary

The summary lists the number of classes, the number of variables and the number of rows, then the resubstitution accuracy (the accuracy on the same rows the model was trained on), the cross-validated accuracy when cross-validation was requested, and the class priors used.

## Named ranges

### Using a named range

Select cells in a worksheet and type a name in the Name box. Then use the name in a formula, for example mean(rng("Name")), or plot or analyze it from this manager.

## Pipeline studio

### Transform steps

A transform step derives a new dataset from the current one, and later steps continue on it. A second input is the recorded dataset, matched by id: the step fails if that dataset is no longer in this project.

## Convert files

### Output file names

The output keeps the input's full name plus the new extension (for example data.dat gives data.dat.csv), so an input and a same-named file of another type never share an output. This naming is provisional and awaits the owner's confirmation.

## Quick Figure Builder

### Column roles

Drag columns into X, Y, Group by, Point labels or Ignore, or use each column’s role menu. Error roles always name their target.

### Per-series X

Each series plots against its own X in acquisition order. An X error column pairs with the shared X, or with the one series it belongs to.

## Relink sources

### Sources claimed twice

A source that would relink onto a file another dataset also claims is excluded from Relink until you choose which dataset keeps each file. The other datasets stay as recorded.

### Sources changed since import

A source whose content changed since import is excluded from Relink. Import it as a new version instead; the original is left untouched.

### Sources not checksum-verified

A source that could not be checksum-verified since the app started is excluded from Relink. Use "Use anyway" on a row to include it, or reopen with content-read consent granted.

### Typed new folder

When the new folder was typed rather than chosen with Browse…, the matches shown are unverified: they compare size and date only, with no content check. Use Browse… and Preview again to verify content.

## Band deconvolution and 2-D correlation

### Self-deconvolution

Fourier self-deconvolution needs an evenly spaced X and no blanks. Narrower lines keep their position and area; apodization limits the noise gain.

### 2-D correlation

Each ticked column is one spectrum, in perturbation order (left to right). The spectra are mean-centred (dynamic spectra), and equally spaced perturbation is assumed. The result is a pair of maps (synchronous and asynchronous); "Add as worksheet" writes both as map datasets, which you plot with the map plot. In Φ·Ψ terms, the same sign means the change at X1 comes before X2 (Noda's rule).

## Time series

### Stationarity tests

ADF: the null hypothesis is a unit root. KPSS: the null hypothesis is stationarity. A p-value beyond the printed table range is shown as a bound.

### Seasonal decomposition

Seasonal strength is the share of the detrended variation that the cycle explains. The first and last half-period of trend values are undefined because the trend is a centered average; they are not extrapolated.

## Signal processing

### Two-input operations

Correlation and other two-input operations use the finite rows in the shared X range of both worksheets. A worksheet with a row window reads its analysis view (excluded and filtered rows left out); the other follows the Use excluded/filtered rows choice. Both sources remain linked for recalculation.

### IIR filter cutoffs

Cutoffs must lie below the Nyquist frequency. For Chebyshev II and elliptic filters the cutoffs are the stop-band and pass-band edges respectively. Zero-phase filtering is non-causal and uses future samples; causal filtering delays the signal (see the phase plot).

### Bound uncertainty

The uncertainty bound to a signal is propagated through a linear operation with squared weights, assuming the input points are independent. The result is the diagonal only: neighbouring output points are correlated, so a further smoothing, derivative or integral of this output cannot reuse it. Drop the uncertainty for the output to continue when it cannot be propagated.

### Unwrap, envelope, coherence, decimate, zoom FFT

Unwrap removes jumps of 2π (or 360°) between neighbouring rows, in row order; blank rows stay blank. Envelope draws a curve through the local maxima and minima and needs an increasing X; raise the minimum distance to skip noise ripples. Coherence is the magnitude-squared coherence by Welch averaging, from 0 to 1 against frequency; it needs exactly two signal columns and a uniform X, and many segments are needed for a trustworthy value near 0. Anti-aliased decimation low-passes below the new Nyquist rate and then keeps every Nth row, so fast content cannot alias; it differs from Keep every Nth row, which does not filter. Zoom FFT is an amplitude spectrum sampled finely on a band (chirp-z): it shows peaks a plain FFT samples too coarsely, but the resolution is still set by the record length.

### Inverse FFT

Run Spectrum · FFT with Output = Magnitude + phase and Window = none, optionally edit the Magnitude column (zero a band, notch a line), then invert it. Spectra from other sources are refused: the scale and length come from the FFT's own record.

### Wavelet operations

Continuous wavelet transform: pick one signal column; it needs an increasing, uniform X. The scalogram is a map dataset; blank limits mean automatic. Broad real wavelets (Mexican hat, Gaussian) smear the ridge; Morlet is the accurate one. Coefficients are L2-normalised (each scale is divided by √scale, scales in samples), as PyWavelets and OriginPro do. Discrete decomposition: one column per level, the approximation cA and the details cD, coarse to fine; shorter levels are padded blank and the sheet records how to rebuild the signal. It needs a uniform X and no blank values. Reconstruct: rebuilds the signal from the ticked components only (the rest are set to zero); all ticked gives the input back. Smooth: tick the detail levels to remove (D1 is the finest); the approximation and the other levels are kept. Or fill the cutoff (OriginPro's wtsmooth): that share of the detail coefficients is zeroed, finest level first and from the last index back, and the ticks are ignored; pair it with the origin-periodic edge extension to match Origin. Denoise: the noise σ = median |finest detail| / 0.6745, and the estimated σ and thresholds are listed under the preview. The percent rule is OriginPro's custom threshold: one hard threshold for every level, no noise estimate. The sqtwolog rule is OriginPro's too: one hard threshold, sqrt(2 log10 M) for M detail coefficients, that does not depend on the data; it needs the origin-periodic edge extension, as Origin's own transform uses.

### Spectral analysis and spectrogram

Resampling is never automatic. X that is only jittered or rounded (every row within a fifth of a step of an even grid) is read as even. For correlation, different worksheet grids need the explicit opt-in and the coarser spacing is used over their overlap. Closed or repeated sweeps must be split before spectral analysis. Frequency is in cycles per X unit, and the X axis must be evenly spaced unless resampling is on. The spectrogram reads the included rows in their original order, never overwrites the source, and Add creates a map worksheet you can open in the Map tab.

## Technique workspace

### Where the workflow comes from

The workflow follows the technique recorded when the worksheet was imported. A worksheet with no recorded technique shows general-purpose tools instead of a guess. Every action stays optional and editable, and Browse analysis tools lists everything else.

## Combine scans

Data > Combine > Combine scans (also in the palette, and in the Library row menu for a selection; the Library's "Combine into workbook" button is a different thing: it puts worksheets in one workbook). Joins scans taken at different count times into one curve with error bars, and subtracts background scans. It works for any data; the footprint line shows only for angle or Q data. The graph takes the room: scans in their own colours (the dot in the table), the joined curve on top, error bars on request, and under it the ratio of each seam, with a line at 1.

**What it does, in order**

Each scan becomes a rate (counts over count time), then its own background scans are subtracted, then the footprint is corrected, then each scan is scaled to the one before it over their overlap, then the scans are joined. The result is a new worksheet (x, rate, error, source scan, points pooled), recorded as a step that names every source.

- **Time or monitor** is read from the file (XRDML, Rigaku, Bruker raw, BRML) and shown in grey; type one when the file has none. Nothing is assumed. Reduced data with an error column (an NCNR .refl, for instance) needs no count time.
- **Columns.** When the scans share more than one measured column (++ and --, detectors), each column ticked is joined on its own and they are never mixed; the worksheet holds every curve with its error. A column with neither error bars nor a count time (an angle or a model curve beside R) starts unticked. An x resolution bound to the scans (dQ) is joined with them and saved as the last column; it is left out, and said so, unless every point has one.
- **Errors.** A counted point has sigma = sqrt(N) / count time; N = 0 gets the error of one count, never zero. An attenuator factor the importer already multiplied in (XRDML, BRML) is used to recover the counts really detected. A measured error column wins.
- **Background.** Each scan names its own background scans. Several in one list (an offset scan on each side) are averaged. Points outside a background's range are left out (and said so) unless you hold its end value. Negative points are kept and counted, because a log plot hides them. Use a background scan where one makes sense: counting experiments (XRD, reflectivity, SANS, Raman), not magnetometry sweeps.
- **Footprint** is off until you choose what x is and type the beam width and the sample length; nothing is filled in. Flat beam: fraction = min(1, L sin(theta) / w). Gaussian beam (w is the FWHM): fraction = erf(L sin(theta) / (2 sqrt(2) sigma)). The background is subtracted first. A second footprint on data already corrected is refused.
- **Scale** is fitted from points both scans see well above background, picked from their pooled signal. The scale with its error is in the table; untick Fit to type one. The error belongs to a whole scan; it is not added to each point. A seam more than 3 errors off is flagged.
- **Join.** Shared points are pooled: sum of counts over sum of effective exposure (count time over attenuation, scale and footprint factor). That is not biased at few counts. Reduced points combine by inverse variance; a mix pools the counted points first, then takes the inverse-variance mean with the measured ones.
- **Divide by** a direct-beam rate turns counts per second into R.
- **Send to Reflectometry** saves the result and opens Reflectometry on it (x in 2theta or Q, wavelength from the file). Save and Send stay off while the curve on show is older than the inputs.

Grids that differ in step on a steep slope are not matched: a pair is left out when slope times its x difference would bias the ratio by more than 1%.

### One scale for all cross sections

Beam, slits, attenuator and monitor of a scan are the same for all its cross sections (++ and --), so one factor per scan is fitted on all of them together: separate factors differ only by noise and put a false step into the spin asymmetry. It is on for cross sections of one measurement; untick it to fit each column on its own.

## Detector map to reflectivity

### Detector map to reflectivity

Turns a low-angle 2θ-ω map from a strip detector into one reflectivity curve with dR and dQ. At each sample angle the channels in the band are summed and the background, read from a window on each side of the same strip, is taken off. The map is drawn against 2θ − 2ω, so the specular beam is a vertical line: it should sit inside the solid lines, and the dashed windows should hold only background. Drag any line, or click an angle to see its strip.

### Map settings

A blank field means the automatic value, shown faintly in it. The angle offset is half the shift of the beam from 2θ = 2ω; it is shown, and applied only if you tick Apply. Without a direct beam R stays in counts per second. Footprint matters for a fit: where the beam spills over the sample at low angles, give the beam width and sample length. Without a direct beam the saved curve states its plateau level, so Reflectometry starts its scale there; tick Fit scale to refine it. The map cannot show how many counts the detector missed, so give its dead time when the count rate is high. With very high counts the counting errors become smaller than real effects and fits complain: Smallest error sets a floor on dR as a share of R, and is recorded with the curve.

### Map checks

Looks right, Check things or Do not use. Open the list and hover a line for the number behind it. A curve marked Do not use can still be saved, and its name, tag and notes say so. Before trusting any curve, look that the beam sits in the band at every angle, that the background windows avoid streaks and peaks, and that for a film you know, the thickness and density come out right.

### Saving the curve

The saved curve records its map and settings. Right-click its result and choose Open in Detector map to reflectivity to change them and replace it, or add a new one. Saving is one Undo step. If the map changes, the curve is marked out of date.
