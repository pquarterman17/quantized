// The plots built by lib/mountUPlot, kept apart from it so the pop-out host can walk them without loading uPlot itself.
import type uPlot from "uplot";

export const foreignPlots = new Set<uPlot>();
