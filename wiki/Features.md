# Features

The v0.49 surface at a glance. Each section links to its full page.
In-app discovery: **Ctrl/⌘+K** lists every command; **Help ▸ Keyboard
shortcuts** lists every key.

## Import → [[Importing Data|Importing-Data]]
Quantum Design VSM/PPMS/MPMS · Lake Shore VSM · PANalytical XRDML incl.
2-D RSM + Q-space · Rigaku · NCNR reflectometry/PNR · refl1d · SIMS ·
CSV · Excel (`.xlsx` and legacy `.xls`) · OriginPro `.opj`/`.opju` ·
content sniffers for ambiguous extensions · Import wizard with saved
filters · paste from clipboard · re-import from source · lazy loading
for big books · first-run examples and a demo dataset.

## Worksheets → [[Worksheets]]
Spreadsheet grid with sort/filter/mask · column types (number, text,
date, time, month, weekday, complex) · label rows (Long name, Units,
F(x), Comments, Sparkline) · column formulas that recalculate and
`=`-formulas typed into cells (cross-sheet) · one saved filter with
per-column conditions · cell fills, fonts, alignment, merged cells ·
named ranges · copy to Word/Excel as a real table · graph placed in a
sheet · linked row state shared by every plot and analysis.

## Plotting → [[Plotting]]
Fast interactive canvas · window layout with dockable plot, Data, Style
and tool windows · linked zoom/cursor groups · pointer tool and in-place
text editing · panel builder with automatic dual-Y · line, scatter,
area, bar, waterfall, polar, radar, Smith, vector, pie, contour/colour
maps, 3-D, ternary, insets, facets · linear / log / reciprocal / probit
/ logit / category / date-time axes, axis breaks, top X and further Y
axes · Axis, Curve and Legend popups with Origin-level options ·
per-curve row windows, colour/size by column · notes, shapes, reference
lines and shaded regions · app-wide undo/redo.

## Statistics plots → [[Statistics Plots|Statistics-Plots]]
Box, violin, half violin, strip, paired, histogram, CDF, Q-Q, Pareto,
marginal, ridgeline, lollipop · facet grids · log value axes · right-hand
Y axis · hand-placed significance brackets and letters · group tables.

## Fitting → [[Curve Fitting|Curve-Fitting]]
70+ models (the MATLAB set plus Origin's built-ins) · no-eval custom
equation builder · auto-guess, bounds, weights, constraints, shared
parameters · global, batch and ODR fits · subset ranges · AICc model
scan · confidence/prediction bands, residual diagnostics · report sheets
· optional bumps engine with DREAM posteriors.

## Analysis → [[Analysis Tools|Analysis-Tools]]
Peaks (Peak Analyzer, multi-peak with linked widths) · baselines (ALS,
modpoly, SNIP, rolling ball, Shirley, anchors…) · XRD (Williamson-Hall,
FFT film thickness, RSM strain, phase indexing) · reflectivity (Parratt,
SLD, reflectivity FFT) · magnetometry corrections, hysteresis,
relaxation · signal processing (filters, FFT, wavelets) · clustering,
power analysis · statistics suite (tests, post-hoc, normality, PCA,
GLM/survival, distribution fitting).

## Figures & publication → [[Figures & Publication|Figures-and-Publication]]
Every plot window is a durable figure document · Publication Preview
edits the same document at output size · Figure Page / multi-panel
composer with auto panel labels · server-rendered vector PDF/SVG that
matches the screen (PNG/TIFF on request) · journal size presets ·
rich-text labels (µ₀H, Å⁻¹, χ″) · bundled fonts (Inter for the UI, Arimo
for figures).

## OriginPro → [[Origin Interop|Origin-Interop]]
Clean-room `.opj`/`.opju` reader (workbooks, graphs incl. box/violin/
histogram/map pages, fit sessions, notes, folders) · `.opj` writer ·
Origin-ASCII + `.ogs` · `.otp` templates · `qz convert` batch conversion
· optional Windows COM bridge.

## Reproducibility → [[Workspaces & Reproducibility|Workspaces-and-Reproducibility]]
Single-file `.dwk` workspaces with autosave · corrections as replayable
pipeline steps with a recalculation DAG · macro recorder · pipeline →
runnable Python script · analysis templates and batch processing.

## Automation → [[Scripting & API|Scripting-and-API]] · [[Plugins]]
Public Python API (`import quantized.api as qz`) · `qz` CLI · HTTP API
with a background job queue · network client · plugin system for custom
parsers and steps.

## Calculators → [[DiraCulator]]
Units, X-ray/neutron, crystallography, SLD, semiconductors,
superconductors, magnetism, optics, vacuum and more — in-app or
standalone.
