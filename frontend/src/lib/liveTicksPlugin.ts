// The focused stage canvas' publisher for `lib/liveTickSteps.ts`: after each
// draw, uPlot's axes (the ticks drawn on x, y and y2), keyed by the focused
// plot window (the focused stage always draws it). Cleared when the plot is
// destroyed, so a closed or rebuilt plot leaves no stale ticks.

import type uPlot from "uplot";

import { publishLiveTickSteps } from "./liveTickSteps";
import { useApp } from "../store/useApp";

export function liveTicksPlugin(): uPlot.Plugin {
  return {
    hooks: {
      draw: (u: uPlot) => publishLiveTickSteps({ windowId: useApp.getState().focusedWindowId, axes: u.axes as uPlot.Axis[] }),
      destroy: () => publishLiveTickSteps(null),
    },
  };
}
