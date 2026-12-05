// "Legend: none / first cell / every cell" of a panel window: one setting on the window's record (`PlotWindow.panel.legend`), one undo step.
// Imported by the window's lazy legend control only.

import { useApp } from "./useApp";

export type PanelLegendMode = "none" | "first" | "all";

export function setPanelWindowLegend(winId: string, mode: PanelLegendMode): void {
  const s = useApp.getState();
  const win = s.plotWindows.find((w) => w.id === winId && w.kind === "panel" && w.panel);
  if (!win?.panel || (win.panel.legend ?? "none") === mode) return;
  s.recordHistory("panel window legend");
  useApp.setState((st) => ({
    plotWindows: st.plotWindows.map((w) => {
      if (w.id !== winId || !w.panel) return w;
      const { legend: _old, ...panel } = w.panel;
      void _old;
      return { ...w, panel: mode === "none" ? panel : { ...panel, legend: mode } };
    }),
  }));
}
