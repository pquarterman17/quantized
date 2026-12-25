// Each zoom inside a multi-panel plot becomes one step Ctrl+Z can take back (lib/panelZoom.ts, store/undoRoute.ts).

import { useEffect, type RefObject } from "react";
import type uPlot from "uplot";

import { watchPanelZooms } from "../../lib/panelZoom";
import { stampStep } from "../../store/historyNav";
import { useApp } from "../../store/useApp";

export function usePanelZoomSteps(host: RefObject<HTMLElement | null>, plots: RefObject<uPlot[]>): void {
  useEffect(() => {
    if (!host.current) return;
    return watchPanelZooms(host.current, () => plots.current, (z) => {
      stampStep(z);
      useApp.setState({ status: "Plot view changed" }); // and with it the name of the next Undo
    });
  }, [host, plots]);
}
