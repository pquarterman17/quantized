// The main stage's live uPlot, for the few actions that must read the plot as drawn (Label peaks places notes by where the curve
// and the legend really are). Weak: a destroyed plot is simply gone.

import type uPlot from "uplot";

let main: WeakRef<uPlot> | null = null;

/** Called where the stage creates its plot; returns it. */
export const noteLivePlot = (u: uPlot): uPlot => {
  main = new WeakRef(u);
  return u;
};

/** The stage's plot while it is on screen, else null. */
export const livePlot = (): uPlot | null => {
  const u = main?.deref();
  return u?.root?.isConnected ? u : null;
};
