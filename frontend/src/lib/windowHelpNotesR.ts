// Window help topics: the reflectometry workspace (model, constraints, status,
// results). Assembled with the other topic files in windowHelp.ts;
// docs/window-notes.md carries the same text. One sentence each.

import type { WindowNote } from "./windowHelpTypes";

export const WINDOW_NOTES_R: readonly WindowNote[] = [
  {
    id: "refl-workspace",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Workspace",
    detail: "Pick the data and the layer model, press Run fit, and read the curves, the SLD profile and the results side by side.",
  },
  {
    id: "refl-plots",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Plots",
    detail: "Each data set sits one decade below the last; residuals are fit minus data over dR, one zero line per set, spaced by the offset on the chip.",
  },
  {
    id: "refl-model",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Layer model",
    detail: "Rows run from the incident medium to the substrate; a value that differs per sample gets its own column. After each number a filled dot means the fit may move it, a hollow dot means it stays fixed, and a diamond means a constraint sets it. The absorption column appears by itself when any value uses it.",
  },
  {
    id: "refl-repeat",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Repeated layers",
    detail: "Layers in a repeat group are written out once per repeat but have one thickness, SLD and roughness each, shared by every repeat, and a fit moves them together. A layer's roughness is the interface above it, so the first layer's roughness is also the interface between one repeat and the next. The top interface of the group takes that same value unless you turn on its own roughness. The count is set by you and never fitted.",
  },
  {
    id: "refl-angle",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Magnetisation angle",
    detail: "The angle is in degrees from the guide field: 0 is along it (the default), 180 against it and 90 across it, and refl1d's thetaM is 270 plus this angle. The data cannot tell an angle from its negative, so keep its bounds on one side of zero.",
  },
  {
    id: "refl-spin",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Spin channels",
    detail: "Spin ++ and −− are the curves that keep the neutron's spin; in a spin-flip curve the incident spin is the first sign and the outgoing spin the second. The data must be polarisation-corrected: the fit does not model flipper or polariser efficiency.",
  },
  {
    id: "refl-constraints",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Constraints",
    detail: "A constraint sets one parameter from others with an expression, such as L2.thickness = 500 - L1.thickness.",
  },
  {
    id: "refl-status",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Fit status",
    detail: "Good or poor says whether the model matches the data; not converged means the optimiser gave up; click the chip for details.",
  },
  {
    id: "refl-dream",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "DREAM uncertainty",
    detail:
      "The intervals take the data's error bars (dR) at their word, where the least-squares errors are scaled by the misfit, so multiply an interval's half-width by the factor on the chip to compare them. R-hat above the threshold means the chains have not mixed and those intervals are not trustworthy: raise samples or burn-in and re-estimate. An interval limited by a bound ends at it or spans most of its range: widen the bound, or fix or tie the parameter. A stored estimate keeps intervals and R-hat, not the bands: re-estimate to plot them.",
  },
  {
    id: "refl-results",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Fit results",
    detail: "Each data set is drawn a decade below the last; derived parameters follow an expression and have no error bar.",
  },
];
