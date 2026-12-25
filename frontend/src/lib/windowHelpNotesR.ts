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
    detail: "Switch data sets and cross sections on and off in Data, edit the layers in Sample, press Run fit, which writes the fitted values into the table at once, and read the plots on the right; Undo goes back one step and Reset to before your first fit.",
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
    detail: "Rows run from the incident medium at the top to the substrate at the bottom. Tick the box before a number to fit it; an unticked value stays fixed. Click a layer to see one line for each fitted value: the lower limit, a slider and the upper limit. Grey limits are the app's own, taken around the value; typed ones replace them, and both hold the fit. With several data sets each line also says how the value is shared: Same is one value for all of them, Per data set gives each its own, and Groups shares it among the sets with the same letter. Show values for picks the data set whose numbers are shown. An = instead of a box means a constraint sets the value.",
  },
  {
    id: "refl-layercheck",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Is a layer needed",
    detail:
      "Do I need this layer? fits the model again without the layer and compares the two fits. Needed means the data support the layer. Not needed means the fit is as good without it; the layer may still be there, because one thinner than about 10 Å is often beyond what the data can show. Can't tell means the data do not decide. The quick answer weighs the better fit against the extra values. Check thoroughly computes the evidence of both models, which takes 10 to 30 seconds and depends on the limits you set. The limits between the answers come from simulated data, not from a table. A fit that does not describe the data cannot answer the question, so fit well first. Dead layers, a graded layer and a second domain can be asked about in the same way.",
  },
  {
    id: "refl-compare",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Compare fits",
    detail:
      "Tick two or more saved fits of the same data to see which is the simplest one the data support. Each fit is fitted again from its own saved values; one that does not come back to its saved chi-squared is left out. As good, but N more fitted values means the extra values bring nothing. Fits of other data, another Q range or another weighting cannot be compared.",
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
      "A magnetic domain is the first stack with its magnetisation scaled and turned as a whole, for the part of the film that is magnetised another way: one size factor from -1 to 1 for every magnetic layer (a negative one reverses it) and one angle from the field (0 along it, 90 across it, -90 to 90), together with the share of the area it covers. Every layer value is tied to the first stack, so the copy follows when you add, remove, move or regroup its layers. The share is bounded to 0 to 0.5, so the two domains cannot trade places, and a freed angle is bounded to 0 to 90 because the mirror image of an angle fits as well. A graded layer cannot be copied.",
  },
  {
    id: "refl-domain-own",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Own magnetic profile",
    detail:
      "A magnetic domain starts as a scaled copy: one factor and one angle for the whole domain. With Own magnetic profile each magnetic layer has its own magnetic SLD and angle in the second domain, with a Fit box, a slider and limits, and a constraint can set them. Thickness, roughness, nuclear SLD and dead layers stay those of the first domain. The values start as the copy had them and are held until you tick them, and values you have set come back if you switch to the copy and return. This form works with one data set. The more values are free, the less the data can fix: fit a few at a time.",
  },
  {
    id: "refl-degeneracy",
    window: "reflectivity",
    windowTitle: "Reflectivity",
    topic: "Domain degeneracies",
    detail:
      "After a fit with two domains the chip lists what the data cannot say. The sign of the angles is not determined, because a stack and its mirror image give the same intensities: bound the angles to one side of zero. At 90 degrees the sign of the moment is not determined either, because a moment and its reverse look the same. A factor of 0 leaves the angle with no effect. With the same size of moment in both domains (a factor of 1 or -1), the share and the two angles cannot all be fitted, because the intensities then depend on the angles only through two averages of cos(angle): fix one angle or let the factor differ from 1; and if the two domains are the same, the share has no effect. With an own magnetic profile the same holds when every layer has the same size of moment in both domains; a layer with no moment leaves its angle with no effect, and a share of 0 leaves the second domain with none. The two stacks can trade places only when the factor is 1 or -1: bound the share to one side of 50 %. The share and an angle move together when the spin-flip intensity, share times sin(angle) squared, fixes mostly one combination of them. No error bar is shown for what is not determined, and the other errors were computed with it held at its fitted value; hover a message for the full sentence.",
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
    detail: "Good or poor says whether the model matches the data; not converged means the optimiser gave up. Starting values or not fitted: the table does not hold the saved fit's values. Click the chip for details.",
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
  {
    id: "reflmap-what",
    window: "reflmap",
    windowTitle: "Detector map to reflectivity",
    topic: "Detector map to reflectivity",
    detail: "Turns a low-angle 2θ-ω map from a strip detector into one reflectivity curve with dR and dQ. At each sample angle the channels in the band are summed and the background, read from a window on each side of the same strip, is taken off. The map is drawn against 2θ − 2ω, so the specular beam is a vertical line: it should sit inside the solid lines, and the dashed windows should hold only background. Drag any line, or click an angle to see its strip.",
  },
  {
    id: "reflmap-settings",
    window: "reflmap",
    windowTitle: "Detector map to reflectivity",
    topic: "Map settings",
    detail: "A blank field means the automatic value, shown faintly in it. The angle offset is half the shift of the beam from 2θ = 2ω; it is shown, and applied only if you tick Apply. Without a direct beam R stays in counts per second. Footprint matters for a fit: where the beam spills over the sample at low angles, give the beam width and sample length. Without a direct beam the saved curve states its plateau level, so Reflectometry starts its scale there; tick Fit scale to refine it. The map cannot show how many counts the detector missed, so give its dead time when the count rate is high. With very high counts the counting errors become smaller than real effects and fits complain: Smallest error sets a floor on dR as a share of R, and is recorded with the curve.",
  },
  {
    id: "reflmap-checks",
    window: "reflmap",
    windowTitle: "Detector map to reflectivity",
    topic: "Map checks",
    detail: "Looks right, Check things or Do not use. Open the list and hover a line for the number behind it. A curve marked Do not use can still be saved, and its name, tag and notes say so. Before trusting any curve, look that the beam sits in the band at every angle, that the background windows avoid streaks and peaks, and that for a film you know, the thickness and density come out right.",
  },
  {
    id: "reflmap-save",
    window: "reflmap",
    windowTitle: "Detector map to reflectivity",
    topic: "Saving the curve",
    detail: "The saved curve records its map and settings. Right-click its result and choose Open in Detector map to reflectivity to change them and replace it, or add a new one. Saving is one Undo step. If the map changes, the curve is marked out of date.",
  },
];
