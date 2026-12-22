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
    detail: "Layers in a repeat group are written out once per repeat but have one thickness, SLD and roughness each, shared by every repeat, and a fit moves them together. A layer's roughness is the interface above it, so the first layer's roughness is also the interface between one repeat and the next. The top interface of the group takes that same value unless you turn on its own roughness. The count is set by you and never fitted. Turn on Drift when the periods are not identical. The thickness drift is how much thicker the last period is than the first, as a share of the average period, so 2 % means the last is 2 % thicker. The roughness drift is the change in roughness, in Å, from the first period to the last. The first period is the top one (the surface side) and the last is the one nearest the substrate. The values in the table stay the average period. A drift that would make a thickness or roughness negative is refused. Turning Drift off keeps its values.",
  },
  {
    id: "refl-angle",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Magnetisation angle",
    detail: "The angle is in degrees from the guide field: 0 is along it (the default), 180 against it and 90 across it, and refl1d's thetaM is 270 plus this angle. The data cannot tell an angle from its negative, so keep its bounds on one side of zero.",
  },
  {
    id: "refl-domain",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Magnetic domains",
    detail:
      "A magnetic domain is a second stack with the same layers, where only the angle of the magnetisation and the share of the area differ: use it when parts of the film are magnetised in two directions, as spin-flip curves show. Every other value is tied to the first stack, so the copy follows when you add, remove, move or regroup its layers, and each layer keeps its own domain angle. The share is bounded to 0 to 0.5, so the two domains cannot trade places. Usually one angle has to be fixed, for example a domain along the field (0), and only the other fitted: with the same layers, two free angles and the share fit equally well in a whole family of values, because the intensities depend on the angles only through two averages. A graded layer cannot be copied.",
  },
  {
    id: "refl-degeneracy",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Domain degeneracies",
    detail:
      "After a fit with two domains the chip lists what the data cannot say. The two stacks can trade places: bound the share to one side of 50 % or fix a value of one stack. The sign of the angles is not determined, because a stack and its mirror image give the same intensities: bound the angles to one side of zero. Two angles and the share cannot all be fitted over the same layers: fix one angle or give the stacks different layers. The share and an angle move together when the spin-flip intensity, share times sin(angle) squared, fixes mostly one combination of them. No error bar is shown for what is not determined, and the other errors were computed with it held at its fitted value; hover a message for the full sentence.",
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
