// Window help pages: the explanations that used to sit as paragraphs inside the
// analysis windows. The window keeps a status chip or one short sentence; the
// full text lives here (reached from the window's ? button, which searches Help)
// and in docs/window-notes.md, which feeds the GitHub docs. windowHelp.test.ts
// fails if the two drift apart, or if a window's ? finds none of its topics.
//
// `window` is the ToolWindow id, so the topic is found by the same query the
// window's ? button uses (workshopHelp.ts, else the window title).

import type { HelpItem } from "./helpContent";
import type { WindowNote } from "./windowHelpTypes";
import { WINDOW_NOTES_A } from "./windowHelpNotesA";
import { WINDOW_NOTES_B } from "./windowHelpNotesB";
import { WINDOW_NOTES_C } from "./windowHelpNotesC";
import { WINDOW_NOTES_R } from "./windowHelpNotesR";
import { WINDOW_NOTES_S } from "./windowHelpNotesS";
import { WORKSHOP_HELP } from "./workshopHelp";

export type { WindowNote };

const OWN_NOTES: readonly WindowNote[] = [
  {
    id: "refl-residuals",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Residual plot",
    detail:
      "The residual is (R fit − R) / dR when the fit is weighted by dR, or log10 R fit − log10 R with log weighting. Zooming Q in either the data or the residual panel zooms both; the SLD profile has its own depth axis.",
  },
  {
    id: "refl-fit-curves",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Fit curves",
    detail:
      "Overlay on data draws the fitted curve of channel 1 over its dataset; the fit curves added to the Library hold every channel and the SLD profile.",
  },
  {
    id: "refl-correlation",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Parameter correlation",
    detail:
      "Large |r| means the posterior lets two parameters trade off. It is a model-identifiability warning, not evidence that one parameter causes the other. A matrix too large for the inline grid is copied or exported whole instead.",
  },
  {
    id: "refl-saved-fit",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Saved fit: Apply and Restore setup",
    detail:
      "When Apply is unavailable, Restore setup loads the layer model this fit ran on.",
  },
  {
    id: "refl-mixture",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Mixture of two stacks",
    detail:
      "The second stack covers the share mix.fraction of the beam footprint and the first stack the rest. Parameters starting with B. belong to the second stack; its substrate and incident medium are tied to the first stack's until you delete the constraint that ties them. The second stack takes flat layers only: graded layers are not offered here, and a graded layer of the first stack is copied as a flat layer.",
  },
  {
    id: "sans-conditions",
    window: "sans",
    windowTitle: "Small-angle scattering",
    topic: "Result conditions",
    detail:
      "The result shows the Q unit it was read in and how it was smeared. \"Smeared: dQ\": the model is averaged over the Gaussian resolution of each point (the dQ column). \"Smeared: dQl\": it is averaged over the slit length of USANS data, so the result is for the sample; the graph is the slit-smeared curve, not a desmeared one, and the slit width is not used. \"Not smeared\": no resolution column was picked, so the model is compared with the data as if the instrument were perfect. The power law and the model fit are smeared; Guinier and the derived plots use the data as measured. When no errors were given, the ± comes from the scatter of the points about the line (chip \"± from scatter\"). The same models in Curve fit (category SANS) are smeared by the X uncertainty bound to the data, or by a column named dQl.",
  },
  {
    id: "sans-q-unit",
    window: "sans",
    windowTitle: "Small-angle scattering",
    topic: "Q unit assumed",
    detail:
      "When the Q column gives no unit, Q is assumed to be in the unit shown in the window. Check it: the radius comes out in its inverse.",
  },
  {
    id: "sans-input",
    window: "sans",
    windowTitle: "Small-angle scattering",
    topic: "Input conditions",
    detail:
      "Without an intensity unit none is stated in the results. Without an error column (\"Unweighted\") every point counts alike on the log scale, and the errors in the results come from the scatter of the points.",
  },
  {
    id: "mag-isotherms",
    window: "magtools",
    windowTitle: "Magnetometry",
    topic: "Isotherms tab",
    detail:
      "Each worksheet selected in the Library (active one first) is one M(H) isotherm of the chosen response, read on its own declared field axis and converted to one unit. Use one monotonic branch from zero field. ΔS_M(T) is the Maxwell relation between adjacent isotherms (trapezoid integral from 0 to the chosen maximum field); the relative cooling power uses the half-maximum width and carries no ±. For the Arrott plot, isotherms are fitted as M^(1/β) against (H/M)^(1/γ) over the field window (mean-field β = 0.5, γ = 1 by default; exponents are inputs, never fitted), and Tc is where the intercept changes sign. A ± appears only when every worksheet has one committed symmetric M uncertainty column: it is a first-order (linear) propagation of the per-point uncertainty, with points independent and field and temperature exact. Otherwise no ± is shown. Settings are provisional.",
  },
  {
    id: "mag-derived",
    window: "magtools",
    windowTitle: "Magnetometry",
    topic: "Derived quantities tab",
    detail:
      "Moment per formula unit: Bohr magnetons per formula unit from a per-mass (emu/g) or total (emu) moment, as a new worksheet. It needs the molar mass, and the sample mass for a total moment; a per-volume response needs a density and is refused. Susceptibility: χ = M / H from the selected response, as a new worksheet with its uncertainty propagated. A per-volume response cannot become per mass or per mole without a density, so that is refused rather than guessed. This is the DC (secant) susceptibility M / H, not dM/dH; the field column is read as the applied field (a tesla column as μ0H) with no demagnetization correction, and rows with |H| under 1 Oe are flagged (provisional) because M / H blows up near zero field.",
  },
  {
    id: "mag-transition",
    window: "magtools",
    windowTitle: "Magnetometry",
    topic: "Transition tab",
    detail:
      "Finds the transition temperature of the chosen response against temperature, with an error. A warming and a cooling sweep in one file are analysed separately. A curve with no transition, one at the edge of the data, or two of similar size gets no number. Tc from M(H) isotherms (Arrott plot) is in the Isotherms tab.",
  },
  {
    id: "mag-curie-weiss",
    window: "magtools",
    windowTitle: "Magnetometry",
    topic: "Curie-Weiss tab",
    detail:
      "Fits 1/χ against temperature and creates an editable inverse-susceptibility worksheet. The effective moment requires molar χ in cm³/mol. The fit window defaults to the upper 40 % of the temperature span (at least three rows); adjust it to the visibly linear paramagnetic region.",
  },
  {
    id: "mag-normalization",
    window: "magtools",
    windowTitle: "Magnetometry",
    topic: "Normalization tab",
    detail:
      "Apply never edits the imported data: it writes a new dataset whose provenance records every input with its entered unit and canonical value, the basis, the output unit and the formula.",
  },
  {
    id: "mag-profiles",
    window: "magtools",
    windowTitle: "Magnetometry",
    topic: "Saved sample profiles",
    detail:
      "A saved profile is only ever applied when you load it from the saved-profiles row.",
  },
  {
    id: "curve-measure-levels",
    window: "curve-measure",
    windowTitle: "Crossings and rise time",
    topic: "Levels, crossings and comparison",
    detail:
      "Both curves of a comparison are read as drawn (straight lines between points) and compared where their X ranges overlap. Left empty, the low (base) and high (top) levels are the IEEE Std 181-2011 histogram state levels: the fullest bin of the lower and of the upper half of a 100-bin histogram of Y (the median of that bin's samples), so noise, spikes and the edge itself do not move them. A trace with no clear two-level shape (a ramp, a pure exponential, an oscillation) is refused with a reason rather than guessed; type the level to measure it anyway. The two percentages (10 / 90 %, or 20 / 80 %) are fractions of the step height above the low level. Noise makes a step cross a level several times: each level's time is the median of those crossings inside the transition, so the rise time is not biased short. With a dead band the curve counts as above the level only once it is more than that far over it, and below only once it is that far under, so noise near the level gives one crossing, not a burst. A plateau result saved with the band estimate keeps its numbers as saved; re-measure it with state levels to update them.",
  },
  {
    id: "curvefit-table",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "Parameter table on the graph",
    detail:
      "Parameters ± errors go in a table on the current graph (move or resize it there). It is a snapshot of this fit: re-running the fit does not change it, so press Update table afterwards. It never sits on text; in an export with no clear room it leaves out the R² or χ² rows the fit label already prints.",
  },
  {
    id: "curvefit-weighting",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "Weighting",
    detail:
      "With weighting \"None\" the fit uses equal weights and ignores a Y uncertainty column on the graph; choose \"Y error column\" to weight by it. When the column cannot weight the fit, the reason is shown and equal weights are used.",
  },
  {
    id: "curvefit-convergence",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "Fit did not converge",
    detail:
      "When a fit does not converge its parameters and statistics may be unreliable. Adjust the model, starting values, bounds, or fit range and try again.",
  },
  {
    id: "curvefit-aic",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "AIC",
    detail:
      "AIC = 2k − 2 ln L, with the Gaussian likelihood taken on the fit's weighted χ²; it is the same value the fit reports.",
  },
  {
    id: "stats-spc",
    window: "stats-tests",
    windowTitle: "Statistical tests",
    topic: "Control chart targets",
    detail:
      "The defaults are provisional. A blank target or sigma is estimated from this same data, which a real shift inflates; set both from an in-control baseline for a true monitoring chart. Blank spec limits take the limits recorded on the data column; type a value to override.",
  },
  {
    id: "stats-spc-frozen",
    window: "stats-tests",
    windowTitle: "Statistical tests",
    topic: "Frozen control limits",
    detail:
      "A frozen limit set is applied to every point as Phase II and nothing is recomputed; switch the baseline to Phase II to apply it.",
  },
  {
    id: "sims-batch",
    window: "sims",
    windowTitle: "SIMS depth profile",
    topic: "Batch processing",
    detail:
      "The preview uses the Profile above. Every profile is checked first, and any warnings on the others are shown for review before anything is created. Each output is new; the originals stay unchanged.",
  },
  {
    id: "reductions-wh-batch",
    window: "reductions",
    windowTitle: "XRD reductions",
    topic: "Williamson-Hall batch",
    detail:
      "Each worksheet uses its published included peaks and recorded wavelength, with the K factor and instrument broadening shown in the chips. When a 2θ window is set, only peaks inside it are fitted, and a worksheet left with fewer than 2 peaks is refused.",
  },
  {
    id: "reductions-phase",
    window: "reductions",
    windowTitle: "XRD reductions",
    topic: "Built-in phase",
    detail:
      "The built-in phase, and this section's λ, tolerance and peaks, are not saved in presets. To find out which phase it is, use Identify phases.",
  },
  {
    id: "reductions-reference",
    window: "reductions",
    windowTitle: "XRD reductions",
    topic: "Reference pattern import",
    detail:
      "Import only a trusted 2θ/intensity stick pattern (CSV, TSV, XY or text). Importing it does not change the raw data.",
  },
  {
    id: "fitmodel-save",
    window: "fit-model",
    windowTitle: "Fit Model",
    topic: "Save predicted columns",
    detail:
      "The new worksheet holds the predicted values (and the options below), one row per fitted row, keyed by the worksheet row number. The prediction formula is stored in its metadata as text.",
  },
  {
    id: "fitmodel-compare",
    window: "fit-model",
    windowTitle: "Fit Model",
    topic: "Pairwise comparison",
    detail:
      "With the Student method the p values are not adjusted for the number of pairs; the other methods adjust p values and intervals for all pairs.",
  },
  {
    id: "baseline-batch",
    window: "baseline",
    windowTitle: "Baseline",
    topic: "Batch rows",
    detail:
      "Excluded and filtered-out rows are left out of the batch table, the single Estimate and \"Apply to N selected\" alike; a baseline range, when set, narrows all three.",
  },
  {
    id: "stats-power",
    window: "stats-power",
    windowTitle: "Power and sample size",
    topic: "Exact test",
    detail:
      "The exact test is discrete, so its power is not monotone in n: a larger n can have less power. Sample-size and detectable-effect answers are for the n they state.",
  },
  {
    id: "hyst-loops",
    window: "hysteresis",
    windowTitle: "Hysteresis",
    topic: "Several loops in one worksheet",
    detail:
      "Each loop is analysed on its own rows. A single Hc / Mr / Ms for the whole file would pair branches of different loops, so none is shown.",
  },
  {
    id: "hyst-trend",
    window: "hysteresis",
    windowTitle: "Hysteresis",
    topic: "Trend figures",
    detail:
      "The sweep variable for trend figures is always chosen explicitly; worksheet names are never interpreted as values.",
  },
  {
    id: "surface-batch",
    window: "surface-fit",
    windowTitle: "Surface fit",
    topic: "Batch fit",
    detail:
      "The batch fits each worksheet's selected X, Y and Z columns with this model and these bounds; start values are estimated for each worksheet.",
  },
  {
    id: "surface-data",
    window: "surface-fit",
    windowTitle: "Surface fit",
    topic: "Data for a surface fit",
    detail:
      "A surface fit needs a dataset with at least three columns: the X axis plus two channels, such as a map or a long-form X, Y, Z table.",
  },
  {
    id: "optgap-inputs",
    window: "optical-gap",
    windowTitle: "Optical gap",
    topic: "Signal and fit range",
    detail:
      "The gap does not depend on the scale of α, so absorbance works as is; give a thickness to put α in 1/cm. For transmittance α = −ln(T) / d; use a reflection-corrected T when reflection is not negligible. Leave the fit range empty to detect the straight section of the edge; for the best gap, choose the window by eye on the graph.",
  },
  {
    id: "optgap-batch",
    window: "optical-gap",
    windowTitle: "Optical gap",
    topic: "Batch",
    detail:
      "The batch applies this X unit, signal, transition and fit window to each worksheet's selected X and Y.",
  },
  {
    id: "peakwizard-model",
    window: "peakwizard",
    windowTitle: "Peak analyzer",
    topic: "Model setup",
    detail:
      "Blank min/max means open: widths stay positive and η stays in [0, 1].",
  },
  {
    id: "peaks-edit",
    window: "peaks",
    windowTitle: "Find peaks",
    topic: "Editing peaks",
    detail:
      "While editing, click the graph to add a peak and click a peak marker to remove it. Press Esc to stop.",
  },
  {
    id: "search-scope",
    window: "search",
    windowTitle: "Find in project",
    topic: "What is searched",
    detail:
      "Search covers every dataset, including columns, notes and text cells inside datasets you do not have open.",
  },
  {
    id: "sims-align",
    window: "sims",
    windowTitle: "SIMS depth profile",
    topic: "Align",
    detail:
      "Depths come from the Region tab's measures over each profile's whole depth range; a profile with no peak or junction, a missing species or a different depth unit refuses. The combined worksheet is provisional.",
  },
  {
    id: "sims-offsets",
    window: "sims",
    windowTitle: "SIMS depth profile",
    topic: "Decade offsets",
    detail:
      "Each series is drawn at y × 10^k, k decades up on a log axis. The data are unchanged.",
  },
  {
    id: "sims-subtract",
    window: "sims",
    windowTitle: "SIMS depth profile",
    topic: "Subtract background",
    detail:
      "Each other species' mean in the region is subtracted (the region in depth, after calibration, when calibration is on). The normalization reference is always left alone.",
  },
  {
    id: "sims-region",
    window: "sims",
    windowTitle: "SIMS depth profile",
    topic: "Region measures",
    detail:
      "Integral: trapezoid over the samples inside the region, not extrapolated to its edges; an areal dose only when the values are a volume concentration and x is a depth. Mean: point average. Junction: first falling threshold crossing at or beyond the species' own peak depth (metallurgical-junction convention), interpolated between samples.",
  },
  {
    id: "mag-demag",
    window: "magtools",
    windowTitle: "Magnetometry",
    topic: "Demagnetization tab",
    detail:
      "The applied N is shown with its 4πN value, and the geometry factor is treated as exact. Magnetization must already be normalized by sample volume.",
  },
  {
    id: "mag-compare",
    window: "magtools",
    windowTitle: "Magnetometry",
    topic: "Compare tab",
    detail:
      "Overlays the worksheets selected in the Library as one worksheet of X, Y pairs, matching each by the response name against its own X axis (a declared field or temperature, the same kind in every worksheet). Every series is converted to the units of the active worksheet; nothing is resampled, so a loop keeps its order. Only committed Y uncertainty is carried.",
  },
  {
    id: "reflview-layout",
    window: "reflview",
    windowTitle: "Reflectometry",
    topic: "Layout",
    detail:
      "The data and model are on top and the SLD profile below. A refl1d -refl.dat file is paired with its -profile.dat file.",
  },
  {
    id: "reductions-identify",
    window: "reductions",
    windowTitle: "XRD reductions",
    topic: "Identify phases: films, substrates and shifts",
    detail:
      "Textured film matches each phase on one family of planes at a time, so missing lines of other planes are not held against it; such a match measures one lattice spacing and is never more than tentative; a phase with two orientations is listed once for each. The peaks of the chosen substrate and their Kα2, Kβ and tungsten copies are set aside. Tolerance is widened for a peak with a large fitted position error. A shift is refined only when at least three lines match, and is the same for every phase.",
  },
  {
    id: "reductions-fom",
    window: "reductions",
    windowTitle: "XRD reductions",
    topic: "Identify phases: figure of merit and confidence",
    detail:
      "FOM (0 to 1) = peaks explained × strong reference lines seen × position agreement; intensities can lower it by at most 15 %, because texture makes them unreliable. The definition is provisional. Supported means at least three lines, no rival and no likely coincidence; Ambiguous means other candidates also account for the same peaks within the tolerance. A phase that is not among the candidates cannot be found, and the FOM is not an amount.",
  },
];

export const WINDOW_NOTES: readonly WindowNote[] = [...OWN_NOTES, ...WINDOW_NOTES_A, ...WINDOW_NOTES_B, ...WINDOW_NOTES_C, ...WINDOW_NOTES_R, ...WINDOW_NOTES_S];

/** Help topics for the shared Help search (merged in by HelpDialog). */
export const WINDOW_HELP_ITEMS: readonly HelpItem[] = WINDOW_NOTES.map((n) => ({
  key: `window-note.${n.id}`,
  title: `${n.windowTitle}: ${n.topic}`,
  detail: n.detail,
  meta: "Window notes",
  keywords: `${n.windowTitle} ${WORKSHOP_HELP[n.window] ?? ""} ${n.topic}`.trim(),
}));
